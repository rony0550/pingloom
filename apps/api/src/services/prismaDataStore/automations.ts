import type {
  Automation,
  AutomationExecution,
  AutomationNodeExecution,
  AutomationSchedule,
  AutomationTrigger,
  AutomationVersion,
  Prisma,
} from '@prisma/client';
import type {
  AutomationExecutionRecord,
  AutomationExecutionStatus,
  AutomationNodeExecutionRecord,
  AutomationNodeExecutionStatus,
  AutomationNodeType,
  AutomationRecord,
  AutomationScheduleRecord,
  AutomationScheduleStatus,
  AutomationStatus,
  AutomationTriggerRecord,
  AutomationTriggerType,
  AutomationVersionRecord,
  PaginatedResult,
  WorkflowDefinition,
} from '../../../../../packages/shared/src/index.ts';
import { NotFoundError } from '../../utils/errors.ts';
import { KnowledgeModule } from './knowledge.ts';

/** Coerce a stored JSON column into a plain object map, defaulting to `{}`. */
function toObjectRecord(value: Prisma.JsonValue | null | undefined): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

/** Coerce a nullable JSON column into a plain object map or `null`. */
function toNullableObjectRecord(
  value: Prisma.JsonValue | null | undefined,
): Record<string, unknown> | null {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

/** Coerce a stored JSON column into a workflow definition. */
function toWorkflowDefinition(value: Prisma.JsonValue | null | undefined): WorkflowDefinition {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as unknown as WorkflowDefinition;
  }
  return { nodes: [], edges: [] };
}

function mapAutomation(row: Automation): AutomationRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    name: row.name,
    description: row.description,
    status: row.status,
    triggerType: row.triggerType,
    whatsappPhoneNumberId: row.whatsappPhoneNumberId,
    priority: row.priority,
    activeVersionId: row.activeVersionId,
    latestVersionNumber: row.latestVersionNumber,
    draftDefinition: toWorkflowDefinition(row.draftDefinition),
    executionCount: row.executionCount,
    lastExecutedAt: row.lastExecutedAt ? row.lastExecutedAt.toISOString() : null,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapAutomationVersion(row: AutomationVersion): AutomationVersionRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    automationId: row.automationId,
    versionNumber: row.versionNumber,
    definition: toWorkflowDefinition(row.definition),
    checksum: row.checksum,
    isPublished: row.isPublished,
    publishedBy: row.publishedBy,
    publishedAt: row.publishedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

function mapAutomationTrigger(row: AutomationTrigger): AutomationTriggerRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    automationId: row.automationId,
    versionId: row.versionId,
    triggerType: row.triggerType,
    whatsappPhoneNumberId: row.whatsappPhoneNumberId,
    keywords: row.keywords,
    matchType: row.matchType,
    caseSensitive: row.caseSensitive,
    buttonIds: row.buttonIds,
    isActive: row.isActive,
    priority: row.priority,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapAutomationExecution(row: AutomationExecution): AutomationExecutionRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    automationId: row.automationId,
    versionId: row.versionId,
    triggerEventId: row.triggerEventId,
    triggerType: row.triggerType,
    conversationId: row.conversationId,
    contactId: row.contactId,
    whatsappPhoneNumberId: row.whatsappPhoneNumberId,
    isTestRun: row.isTestRun,
    status: row.status,
    currentNodeId: row.currentNodeId,
    stepCount: row.stepCount,
    contextSnapshot: toObjectRecord(row.contextSnapshot),
    errorCode: row.errorCode,
    errorMessage: row.errorMessage,
    startedAt: row.startedAt.toISOString(),
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapAutomationNodeExecution(row: AutomationNodeExecution): AutomationNodeExecutionRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    executionId: row.executionId,
    automationId: row.automationId,
    nodeId: row.nodeId,
    nodeType: row.nodeType as AutomationNodeType,
    nodeLabel: row.nodeLabel,
    stepOrder: row.stepOrder,
    status: row.status,
    selectedBranch: row.selectedBranch,
    inputSnapshot: toNullableObjectRecord(row.inputSnapshot),
    outputSnapshot: toNullableObjectRecord(row.outputSnapshot),
    durationMs: row.durationMs,
    errorMessage: row.errorMessage,
    startedAt: row.startedAt.toISOString(),
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
  };
}

function mapAutomationSchedule(row: AutomationSchedule): AutomationScheduleRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    automationId: row.automationId,
    executionId: row.executionId,
    nodeId: row.nodeId,
    nextRunAt: row.nextRunAt.toISOString(),
    status: row.status,
    jobId: row.jobId,
    deferredReason: row.deferredReason,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Visual WhatsApp automation workflow persistence (Phase 7).
 *
 * Ported from the Firestore REST implementation. Authentication and tenant
 * isolation now happen in Express middleware, so the legacy `token` parameter
 * is kept only for interface compatibility and is intentionally unused.
 */
export class AutomationsModule extends KnowledgeModule {
  async listAutomations(
    tenantId: string,
    query: { status?: string; search?: string } = {},
    token?: string,
  ): Promise<AutomationRecord[]> {
    void token;
    const rows = await this.prisma.automation.findMany({ where: { tenantId } });
    const searchLower = (query.search || '').trim().toLowerCase();

    return rows
      .map((row) => mapAutomation(row))
      .filter((automation) => {
        if (query.status && query.status !== 'all') {
          if (automation.status !== query.status) return false;
        } else if (automation.status === 'archived') {
          return false;
        }
        if (searchLower) {
          const hay =
            `${automation.name} ${automation.description} ${automation.triggerType}`.toLowerCase();
          if (!hay.includes(searchLower)) return false;
        }
        return true;
      })
      .sort(
        (a, b) => a.priority - b.priority || b.updatedAt.localeCompare(a.updatedAt),
      );
  }

  async getAutomationById(
    tenantId: string,
    automationId: string,
    token?: string,
  ): Promise<AutomationRecord | null> {
    void token;
    const row = await this.prisma.automation.findFirst({
      where: { id: automationId, tenantId },
    });
    return row ? mapAutomation(row) : null;
  }

  async createAutomation(
    input: {
      tenantId: string;
      name: string;
      description: string;
      whatsappPhoneNumberId: string | null;
      priority: number;
      triggerType: AutomationTriggerType;
      draftDefinition: WorkflowDefinition;
      createdBy: string;
    },
    token?: string,
  ): Promise<AutomationRecord> {
    void token;
    const created = await this.prisma.automation.create({
      data: {
        id: this.randomId('aut'),
        tenantId: input.tenantId,
        name: input.name.trim(),
        description: input.description.trim(),
        status: 'draft',
        triggerType: input.triggerType,
        whatsappPhoneNumberId: input.whatsappPhoneNumberId,
        priority: Math.max(1, Math.min(1000, Math.trunc(input.priority))),
        activeVersionId: null,
        latestVersionNumber: 0,
        draftDefinition: input.draftDefinition as unknown as Prisma.InputJsonValue,
        executionCount: 0,
        lastExecutedAt: null,
        createdBy: input.createdBy,
      },
    });
    return mapAutomation(created);
  }

  async updateAutomation(
    tenantId: string,
    automationId: string,
    input: {
      name?: string;
      description?: string;
      status?: AutomationStatus;
      triggerType?: AutomationTriggerType;
      whatsappPhoneNumberId?: string | null;
      priority?: number;
      activeVersionId?: string | null;
      latestVersionNumber?: number;
      draftDefinition?: WorkflowDefinition;
      executionCountIncrement?: number;
      lastExecutedAt?: string | null;
    },
    token?: string,
  ): Promise<AutomationRecord> {
    void token;
    const existing = await this.getAutomationById(tenantId, automationId, token);
    if (!existing) {
      throw new NotFoundError('Automation workflow not found in this workspace');
    }

    const data: Prisma.AutomationUncheckedUpdateInput = {};
    if (input.name !== undefined) data.name = input.name.trim();
    if (input.description !== undefined) data.description = input.description.trim();
    if (input.status !== undefined) data.status = input.status;
    if (input.triggerType !== undefined) data.triggerType = input.triggerType;
    if (input.whatsappPhoneNumberId !== undefined)
      data.whatsappPhoneNumberId = input.whatsappPhoneNumberId;
    if (input.priority !== undefined)
      data.priority = Math.max(1, Math.min(1000, Math.trunc(input.priority)));
    if (input.activeVersionId !== undefined) data.activeVersionId = input.activeVersionId;
    if (input.latestVersionNumber !== undefined)
      data.latestVersionNumber = input.latestVersionNumber;
    if (input.draftDefinition !== undefined)
      data.draftDefinition = input.draftDefinition as unknown as Prisma.InputJsonValue;
    if (input.executionCountIncrement !== undefined)
      data.executionCount = { increment: Math.trunc(input.executionCountIncrement) };
    if (input.lastExecutedAt !== undefined)
      data.lastExecutedAt = this.parseDate(input.lastExecutedAt);

    const updated = await this.prisma.automation.update({
      where: { id: automationId },
      data,
    });
    return mapAutomation(updated);
  }

  async deleteAutomation(
    tenantId: string,
    automationId: string,
    token?: string,
  ): Promise<AutomationRecord> {
    await this.deactivateAutomationTriggers(tenantId, automationId, token);
    return this.updateAutomation(tenantId, automationId, { status: 'archived' }, token);
  }

  async createAutomationVersion(
    input: {
      tenantId: string;
      automationId: string;
      versionNumber: number;
      definition: WorkflowDefinition;
      checksum: string;
      publishedBy: string;
    },
    token?: string,
  ): Promise<AutomationVersionRecord> {
    void token;
    const created = await this.prisma.automationVersion.create({
      data: {
        id: this.randomId('av'),
        tenantId: input.tenantId,
        automationId: input.automationId,
        versionNumber: input.versionNumber,
        definition: input.definition as unknown as Prisma.InputJsonValue,
        checksum: input.checksum,
        isPublished: true,
        publishedBy: input.publishedBy,
      },
    });
    return mapAutomationVersion(created);
  }

  async listAutomationVersions(
    tenantId: string,
    automationId: string,
    token?: string,
  ): Promise<AutomationVersionRecord[]> {
    void token;
    const rows = await this.prisma.automationVersion.findMany({
      where: { tenantId, automationId },
      orderBy: { versionNumber: 'desc' },
    });
    return rows.map((row) => mapAutomationVersion(row));
  }

  async getAutomationVersionById(
    tenantId: string,
    versionId: string,
    token?: string,
  ): Promise<AutomationVersionRecord | null> {
    void token;
    const row = await this.prisma.automationVersion.findFirst({
      where: { id: versionId, tenantId },
    });
    return row ? mapAutomationVersion(row) : null;
  }

  async syncAutomationTriggers(
    input: {
      tenantId: string;
      automationId: string;
      versionId: string;
      triggers: Array<{
        triggerType: AutomationTriggerType;
        whatsappPhoneNumberId: string | null;
        keywords: string[];
        matchType: string | null;
        caseSensitive: boolean;
        buttonIds: string[];
        isActive: boolean;
        priority: number;
      }>;
    },
    token?: string,
  ): Promise<AutomationTriggerRecord[]> {
    void token;
    const createData: Prisma.AutomationTriggerUncheckedCreateInput[] = input.triggers.map(
      (trigger, idx) => ({
        id: this.deterministicId(
          'trg',
          input.tenantId,
          input.automationId,
          input.versionId,
          String(idx),
        ),
        tenantId: input.tenantId,
        automationId: input.automationId,
        versionId: input.versionId,
        triggerType: trigger.triggerType,
        whatsappPhoneNumberId: trigger.whatsappPhoneNumberId,
        keywords: trigger.keywords.slice(0, 50),
        matchType: trigger.matchType,
        caseSensitive: trigger.caseSensitive,
        buttonIds: trigger.buttonIds.slice(0, 50),
        isActive: trigger.isActive,
        priority: trigger.priority,
      }),
    );

    const results = await this.prisma.$transaction([
      this.prisma.automationTrigger.deleteMany({
        where: {
          tenantId: input.tenantId,
          automationId: input.automationId,
          versionId: input.versionId,
        },
      }),
      ...createData.map((data) => this.prisma.automationTrigger.create({ data })),
    ]);

    return results
      .slice(1)
      .map((row) => mapAutomationTrigger(row as AutomationTrigger));
  }

  async deactivateAutomationTriggers(
    tenantId: string,
    automationId: string,
    token?: string,
  ): Promise<void> {
    void token;
    await this.prisma.automationTrigger.updateMany({
      where: { tenantId, automationId, isActive: true },
      data: { isActive: false },
    });
  }

  async listActiveAutomationTriggers(
    tenantId: string,
    token?: string,
  ): Promise<AutomationTriggerRecord[]> {
    void token;
    const rows = await this.prisma.automationTrigger.findMany({
      where: { tenantId, isActive: true },
      orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map((row) => mapAutomationTrigger(row));
  }

  async createAutomationExecution(
    input: {
      tenantId: string;
      automationId: string;
      versionId: string;
      triggerEventId: string;
      triggerType: AutomationTriggerType;
      conversationId: string | null;
      contactId: string | null;
      whatsappPhoneNumberId: string | null;
      isTestRun: boolean;
      status: AutomationExecutionStatus;
      currentNodeId: string | null;
      contextSnapshot: Record<string, unknown>;
    },
    token?: string,
  ): Promise<{ execution: AutomationExecutionRecord; duplicate: boolean }> {
    void token;
    const id = this.deterministicId(
      'exe',
      input.tenantId,
      input.automationId,
      input.triggerEventId,
    );

    try {
      const created = await this.prisma.automationExecution.create({
        data: {
          id,
          tenantId: input.tenantId,
          automationId: input.automationId,
          versionId: input.versionId,
          triggerEventId: input.triggerEventId,
          triggerType: input.triggerType,
          conversationId: input.conversationId,
          contactId: input.contactId,
          whatsappPhoneNumberId: input.whatsappPhoneNumberId,
          isTestRun: input.isTestRun,
          status: input.status,
          currentNodeId: input.currentNodeId,
          stepCount: 0,
          contextSnapshot: input.contextSnapshot as Prisma.InputJsonValue,
          errorCode: null,
          errorMessage: null,
          completedAt: null,
        },
      });
      return { execution: mapAutomationExecution(created), duplicate: false };
    } catch (error) {
      if ((error as { code?: string } | null)?.code === 'P2002') {
        const raced = await this.prisma.automationExecution.findFirst({
          where: {
            tenantId: input.tenantId,
            automationId: input.automationId,
            triggerEventId: input.triggerEventId,
          },
        });
        if (raced) {
          return { execution: mapAutomationExecution(raced), duplicate: true };
        }
      }
      throw error;
    }
  }

  async updateAutomationExecution(
    tenantId: string,
    executionId: string,
    patch: {
      status?: AutomationExecutionStatus;
      currentNodeId?: string | null;
      stepCount?: number;
      contextSnapshot?: Record<string, unknown>;
      errorCode?: string | null;
      errorMessage?: string | null;
      completedAt?: string | null;
    },
    token?: string,
  ): Promise<AutomationExecutionRecord> {
    void token;
    const existing = await this.getAutomationExecutionById(tenantId, executionId, token);
    if (!existing) {
      throw new NotFoundError('Automation execution not found in this workspace');
    }

    const data: Prisma.AutomationExecutionUncheckedUpdateInput = {};
    if (patch.status !== undefined) data.status = patch.status;
    if (patch.currentNodeId !== undefined) data.currentNodeId = patch.currentNodeId;
    if (patch.stepCount !== undefined) data.stepCount = Math.max(0, Math.trunc(patch.stepCount));
    if (patch.contextSnapshot !== undefined)
      data.contextSnapshot = patch.contextSnapshot as Prisma.InputJsonValue;
    if (patch.errorCode !== undefined) data.errorCode = patch.errorCode;
    if (patch.errorMessage !== undefined)
      data.errorMessage = patch.errorMessage ? patch.errorMessage.slice(0, 500) : null;
    if (patch.completedAt !== undefined) data.completedAt = this.parseDate(patch.completedAt);

    const updated = await this.prisma.automationExecution.update({
      where: { id: executionId },
      data,
    });
    return mapAutomationExecution(updated);
  }

  async getAutomationExecutionById(
    tenantId: string,
    executionId: string,
    token?: string,
  ): Promise<AutomationExecutionRecord | null> {
    void token;
    const row = await this.prisma.automationExecution.findFirst({
      where: { id: executionId, tenantId },
    });
    return row ? mapAutomationExecution(row) : null;
  }

  async listAutomationExecutions(
    tenantId: string,
    automationId: string,
    query: { page: number; limit: number; status?: string },
    token?: string,
  ): Promise<PaginatedResult<AutomationExecutionRecord>> {
    void token;
    const where: Prisma.AutomationExecutionWhereInput = { tenantId, automationId };
    if (query.status && query.status !== 'all') where.status = query.status as AutomationExecutionStatus;

    const offset = (query.page - 1) * query.limit;
    const [total, rows] = await Promise.all([
      this.prisma.automationExecution.count({ where }),
      this.prisma.automationExecution.findMany({
        where,
        orderBy: { startedAt: 'desc' },
        skip: offset,
        take: query.limit,
      }),
    ]);

    return {
      items: rows.map((row) => mapAutomationExecution(row)),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async recordAutomationNodeExecution(
    input: {
      tenantId: string;
      executionId: string;
      automationId: string;
      nodeId: string;
      nodeType: AutomationNodeType;
      nodeLabel: string;
      stepOrder: number;
      status: AutomationNodeExecutionStatus;
      selectedBranch: string | null;
      inputSnapshot: Record<string, unknown> | null;
      outputSnapshot: Record<string, unknown> | null;
      durationMs: number;
      errorMessage: string | null;
      startedAt: string;
      completedAt: string | null;
    },
    token?: string,
  ): Promise<AutomationNodeExecutionRecord> {
    void token;
    const created = await this.prisma.automationNodeExecution.create({
      data: {
        id: this.randomId('anx'),
        tenantId: input.tenantId,
        executionId: input.executionId,
        automationId: input.automationId,
        nodeId: input.nodeId,
        nodeType: input.nodeType,
        nodeLabel: input.nodeLabel.slice(0, 120),
        stepOrder: Math.max(1, Math.trunc(input.stepOrder)),
        status: input.status,
        selectedBranch: input.selectedBranch,
        inputSnapshot: (input.inputSnapshot ?? undefined) as Prisma.InputJsonValue | undefined,
        outputSnapshot: (input.outputSnapshot ?? undefined) as Prisma.InputJsonValue | undefined,
        durationMs: Math.max(0, Math.trunc(input.durationMs)),
        errorMessage: input.errorMessage ? input.errorMessage.slice(0, 500) : null,
        startedAt: this.parseDate(input.startedAt) ?? new Date(),
        completedAt: this.parseDate(input.completedAt),
      },
    });
    return mapAutomationNodeExecution(created);
  }

  async listAutomationNodeExecutions(
    tenantId: string,
    executionId: string,
    token?: string,
  ): Promise<AutomationNodeExecutionRecord[]> {
    void token;
    const rows = await this.prisma.automationNodeExecution.findMany({
      where: { tenantId, executionId },
      orderBy: { stepOrder: 'asc' },
    });
    return rows.map((row) => mapAutomationNodeExecution(row));
  }

  async createAutomationSchedule(
    input: {
      tenantId: string;
      automationId: string;
      executionId: string;
      nodeId: string;
      nextRunAt: string;
      status: AutomationScheduleStatus;
      jobId?: string | null;
      deferredReason?: string | null;
    },
    token?: string,
  ): Promise<AutomationScheduleRecord> {
    void token;
    const created = await this.prisma.automationSchedule.create({
      data: {
        id: this.randomId('sch'),
        tenantId: input.tenantId,
        automationId: input.automationId,
        executionId: input.executionId,
        nodeId: input.nodeId,
        nextRunAt: this.parseDate(input.nextRunAt) ?? new Date(),
        status: input.status,
        jobId: input.jobId ?? null,
        deferredReason: input.deferredReason ?? null,
      },
    });
    return mapAutomationSchedule(created);
  }

  async updateAutomationSchedule(
    tenantId: string,
    scheduleId: string,
    patch: {
      status?: AutomationScheduleStatus;
      jobId?: string | null;
      deferredReason?: string | null;
    },
    token?: string,
  ): Promise<AutomationScheduleRecord> {
    void token;
    const existing = await this.prisma.automationSchedule.findFirst({
      where: { id: scheduleId, tenantId },
    });
    if (!existing) throw new NotFoundError('Automation schedule not found');

    const data: Prisma.AutomationScheduleUncheckedUpdateInput = {};
    if (patch.status !== undefined) data.status = patch.status;
    if (patch.jobId !== undefined) data.jobId = patch.jobId;
    if (patch.deferredReason !== undefined) data.deferredReason = patch.deferredReason;

    const updated = await this.prisma.automationSchedule.update({
      where: { id: scheduleId },
      data,
    });
    return mapAutomationSchedule(updated);
  }

  async listPendingAutomationSchedulesForExecution(
    tenantId: string,
    executionId: string,
    token?: string,
  ): Promise<AutomationScheduleRecord[]> {
    void token;
    const rows = await this.prisma.automationSchedule.findMany({
      where: { tenantId, executionId, status: 'PENDING' },
      orderBy: { nextRunAt: 'asc' },
    });
    return rows.map((row) => mapAutomationSchedule(row));
  }

  async listAllTenantPendingSchedules(
    tenantId: string,
    token?: string,
  ): Promise<AutomationScheduleRecord[]> {
    void token;
    const rows = await this.prisma.automationSchedule.findMany({
      where: { tenantId, status: 'PENDING' },
      orderBy: { nextRunAt: 'asc' },
    });
    return rows.map((row) => mapAutomationSchedule(row));
  }
}
