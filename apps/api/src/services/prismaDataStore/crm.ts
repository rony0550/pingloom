import type {
  Contact,
  ContactActivity,
  ContactAssignment,
  ContactConsent,
  ContactCustomField,
  ContactCustomFieldValue,
  ContactImportJob,
  ContactImportRow,
  ContactNote,
  ContactSegment,
  Prisma,
  Tag,
} from '@prisma/client';
import type {
  ContactActivityRecord,
  ContactActivityType,
  ContactAssignmentRecord,
  ContactConsentRecord,
  ContactCustomFieldRecord,
  ContactCustomFieldValueRecord,
  ContactImportJobRecord,
  ContactImportRowRecord,
  ContactNoteRecord,
  ContactOptInStatus,
  ContactRecord,
  ContactSegmentRecord,
  ContactSource,
  CsvDuplicateMode,
  CustomFieldType,
  LeadStatusStageConfig,
  SegmentConditionGroup,
  TagRecord,
} from '../../../../../packages/shared/src/index.ts';
import { ConflictError, NotFoundError } from '../../utils/errors.ts';
import { ContactsModule } from './contacts.ts';

const DEFAULT_PIPELINE_STAGES: LeadStatusStageConfig[] = [
  { key: 'NEW', label: 'New', color: '#475569', order: 0, isDefault: true },
  { key: 'CONTACTED', label: 'Contacted', color: '#0369a1', order: 1, isDefault: true },
  { key: 'QUALIFIED', label: 'Qualified', color: '#7c3aed', order: 2, isDefault: true },
  { key: 'CUSTOMER', label: 'Customer', color: '#047857', order: 3, isDefault: true },
  { key: 'LOST', label: 'Lost', color: '#be123c', order: 4, isDefault: true },
];

/** Coerce a stored JSON column into a plain object map. */
function asJsonRecord(value: Prisma.JsonValue | null | undefined): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

/** Parse the persisted lead-pipeline stages JSON back into typed configs. */
function parseStages(value: Prisma.JsonValue | null | undefined): LeadStatusStageConfig[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (entry): entry is Prisma.JsonObject =>
        Boolean(entry) && typeof entry === 'object' && !Array.isArray(entry),
    )
    .map((entry) => ({
      key: String(entry.key ?? ''),
      label: String(entry.label ?? ''),
      color: String(entry.color ?? '#475569'),
      order: Number(entry.order ?? 0),
      isDefault: Boolean(entry.isDefault),
    }));
}

function mapTagRecord(tag: Tag, contactCount?: number): TagRecord {
  return {
    id: tag.id,
    tenantId: tag.tenantId,
    name: tag.name,
    slug: tag.slug,
    color: tag.color,
    description: tag.description,
    ...(contactCount !== undefined ? { contactCount } : {}),
    createdAt: tag.createdAt.toISOString(),
    updatedAt: tag.updatedAt.toISOString(),
  };
}

function mapCustomFieldRecord(field: ContactCustomField): ContactCustomFieldRecord {
  return {
    id: field.id,
    tenantId: field.tenantId,
    fieldKey: field.fieldKey,
    label: field.label,
    fieldType: field.fieldType as CustomFieldType,
    required: field.required,
    description: field.description,
    defaultValue: field.defaultValue,
    options: field.options,
    displayOrder: field.displayOrder,
    createdAt: field.createdAt.toISOString(),
    updatedAt: field.updatedAt.toISOString(),
  };
}

function mapCustomFieldValueRecord(
  value: ContactCustomFieldValue,
): ContactCustomFieldValueRecord {
  return {
    id: value.id,
    tenantId: value.tenantId,
    contactId: value.contactId,
    fieldId: value.fieldId,
    fieldKey: value.fieldKey,
    valueJson: value.valueJson,
    createdAt: value.createdAt.toISOString(),
    updatedAt: value.updatedAt.toISOString(),
  };
}

function mapSegmentRecord(segment: ContactSegment): ContactSegmentRecord {
  return {
    id: segment.id,
    tenantId: segment.tenantId,
    name: segment.name,
    description: segment.description,
    filterRules: segment.filterRules as unknown as SegmentConditionGroup,
    createdBy: segment.createdBy,
    createdAt: segment.createdAt.toISOString(),
    updatedAt: segment.updatedAt.toISOString(),
  };
}

function mapNoteRecord(note: ContactNote): ContactNoteRecord {
  return {
    id: note.id,
    tenantId: note.tenantId,
    contactId: note.contactId,
    authorId: note.authorId,
    authorName: note.authorName,
    content: note.content,
    createdAt: note.createdAt.toISOString(),
    updatedAt: note.updatedAt.toISOString(),
  };
}

function mapActivityRecord(activity: ContactActivity): ContactActivityRecord {
  return {
    id: activity.id,
    tenantId: activity.tenantId,
    contactId: activity.contactId,
    actorId: activity.actorId,
    actorType: activity.actorType as ContactActivityRecord['actorType'],
    actorName: activity.actorName,
    activityType: activity.activityType as ContactActivityType,
    summary: activity.summary,
    metadata: asJsonRecord(activity.metadata),
    createdAt: activity.createdAt.toISOString(),
  };
}

function mapConsentRecord(consent: ContactConsent): ContactConsentRecord {
  return {
    id: consent.id,
    tenantId: consent.tenantId,
    contactId: consent.contactId,
    optInStatus: consent.optInStatus as ContactOptInStatus,
    optInSource: consent.optInSource,
    optInTimestamp: consent.optInTimestamp ? consent.optInTimestamp.toISOString() : null,
    optOutTimestamp: consent.optOutTimestamp ? consent.optOutTimestamp.toISOString() : null,
    optOutReason: consent.optOutReason,
    suppressed: consent.suppressed,
    createdAt: consent.createdAt.toISOString(),
    updatedAt: consent.updatedAt.toISOString(),
  };
}

function mapAssignmentRecord(assignment: ContactAssignment): ContactAssignmentRecord {
  return {
    id: assignment.id,
    tenantId: assignment.tenantId,
    contactId: assignment.contactId,
    assignedToUserId: assignment.assignedToUserId,
    assignedByUserId: assignment.assignedByUserId,
    assignedToName: assignment.assignedToName,
    createdAt: assignment.createdAt.toISOString(),
    updatedAt: assignment.updatedAt.toISOString(),
  };
}

function mapImportJobRecord(job: ContactImportJob): ContactImportJobRecord {
  return {
    id: job.id,
    tenantId: job.tenantId,
    fileName: job.fileName,
    duplicateMode: (job.duplicateMode || 'skip') as CsvDuplicateMode,
    status: job.status as ContactImportJobRecord['status'],
    queueMode: (job.queueMode || 'synchronous_fallback') as ContactImportJobRecord['queueMode'],
    totalRows: job.totalRows,
    processedRows: job.processedRows,
    createdCount: job.createdCount,
    updatedCount: job.updatedCount,
    skippedCount: job.skippedCount,
    failedCount: job.failedCount,
    errorSummary: job.errorSummary,
    createdBy: job.createdBy,
    createdAt: job.createdAt.toISOString(),
    completedAt: job.completedAt ? job.completedAt.toISOString() : null,
    updatedAt: job.updatedAt.toISOString(),
  };
}

function mapImportRowRecord(row: ContactImportRow): ContactImportRowRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    jobId: row.jobId,
    rowNumber: row.rowNumber,
    phoneNumber: row.phoneNumber,
    status: row.status as ContactImportRowRecord['status'],
    contactId: row.contactId,
    errorMessage: row.errorMessage,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapContactRecord(contact: Contact): ContactRecord {
  return {
    id: contact.id,
    tenantId: contact.tenantId,
    phoneNumber: contact.phoneNumber,
    waId: contact.waId,
    displayName: contact.displayName,
    profileName: contact.profileName,
    email: contact.email,
    companyName: contact.companyName,
    source: (contact.source || 'whatsapp') as ContactSource,
    location: contact.location,
    leadStatus: contact.leadStatus || 'NEW',
    assignedAgentId: contact.assignedAgentId,
    assignedAgentName: contact.assignedAgentName,
    optInStatus: contact.optInStatus as ContactOptInStatus,
    tags: contact.tags ?? [],
    customFields: asJsonRecord(contact.customFields),
    lastSeenAt: contact.lastSeenAt ? contact.lastSeenAt.toISOString() : null,
    blockedAt: contact.blockedAt ? contact.blockedAt.toISOString() : null,
    archivedAt: contact.archivedAt ? contact.archivedAt.toISOString() : null,
    notes: contact.notes,
    createdAt: contact.createdAt.toISOString(),
    updatedAt: contact.updatedAt.toISOString(),
  };
}

/**
 * CRM persistence (Phase 8): tags, custom fields, pipeline stages, segments,
 * notes, activities, consent, assignments and CSV import bookkeeping.
 *
 * Ported from the Firestore REST implementation. Authentication and tenant
 * isolation now happen in Express middleware, so the legacy `token` parameter
 * is kept only for interface compatibility and is intentionally unused.
 */
export class CrmModule extends ContactsModule {
  async listTags(tenantId: string, token?: string): Promise<TagRecord[]> {
    void token;
    const [tags, contacts] = await Promise.all([
      this.prisma.tag.findMany({ where: { tenantId } }),
      this.prisma.contact.findMany({
        where: { tenantId },
        select: { tags: true, archivedAt: true },
      }),
    ]);

    const activeContacts = contacts.filter((c) => !c.archivedAt);

    return tags
      .map((tag) =>
        mapTagRecord(
          tag,
          activeContacts.filter((c) =>
            (c.tags ?? []).some((name) => name.toLowerCase() === tag.name.toLowerCase()),
          ).length,
        ),
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async getTagById(tenantId: string, tagId: string, token?: string): Promise<TagRecord | null> {
    void token;
    const tag = await this.prisma.tag.findFirst({ where: { id: tagId, tenantId } });
    return tag ? mapTagRecord(tag) : null;
  }

  async createTag(
    tenantId: string,
    input: { name: string; slug: string; color: string; description?: string | null },
    token?: string,
  ): Promise<TagRecord> {
    void token;
    const name = input.name.trim().slice(0, 60);
    const slug = input.slug.slice(0, 80);

    const clash = await this.prisma.tag.findFirst({
      where: {
        tenantId,
        OR: [{ slug }, { name: { equals: name, mode: 'insensitive' } }],
      },
    });
    if (clash) {
      throw new ConflictError(
        `Tag "${input.name}" already exists in this workspace.`,
        'TAG_ALREADY_EXISTS',
      );
    }

    const created = await this.prisma.tag.create({
      data: {
        id: this.deterministicId('tag', tenantId, input.slug),
        tenantId,
        name,
        slug,
        color: input.color || '#047857',
        description: input.description ?? null,
      },
    });

    return mapTagRecord(created, 0);
  }

  async updateTag(
    tenantId: string,
    tagId: string,
    input: { name?: string; slug?: string; color?: string; description?: string | null },
    token?: string,
  ): Promise<TagRecord> {
    void token;
    const existing = await this.getTagById(tenantId, tagId);
    if (!existing) throw new NotFoundError('Tag not found in this workspace');

    const prevName = existing.name;
    const nextName = input.name !== undefined ? input.name.trim().slice(0, 60) : existing.name;
    if (nextName.toLowerCase() !== prevName.toLowerCase()) {
      const clash = await this.prisma.tag.findFirst({
        where: {
          tenantId,
          id: { not: tagId },
          name: { equals: nextName, mode: 'insensitive' },
        },
      });
      if (clash) {
        throw new ConflictError(`Tag "${nextName}" already exists.`, 'TAG_ALREADY_EXISTS');
      }
    }

    const updated = await this.prisma.tag.update({
      where: { id: tagId },
      data: {
        name: nextName,
        slug: input.slug !== undefined ? input.slug : existing.slug,
        color: input.color !== undefined ? input.color : existing.color,
        description:
          input.description !== undefined ? input.description : existing.description,
      },
    });

    // Rename the tag on contacts that still reference the previous name.
    if (prevName !== updated.name) {
      const contacts = await this.prisma.contact.findMany({
        where: { tenantId },
        select: { id: true, tags: true },
      });
      for (const contact of contacts) {
        if ((contact.tags ?? []).includes(prevName)) {
          const nextTags = (contact.tags ?? []).map((t) => (t === prevName ? updated.name : t));
          await this.prisma.contact.update({
            where: { id: contact.id },
            data: { tags: nextTags },
          });
        }
      }
    }

    return mapTagRecord(updated);
  }

  async deleteTag(tenantId: string, tagId: string, token?: string): Promise<void> {
    void token;
    const existing = await this.getTagById(tenantId, tagId);
    if (!existing) throw new NotFoundError('Tag not found in this workspace');

    const contacts = await this.prisma.contact.findMany({
      where: { tenantId },
      select: { id: true, tags: true },
    });
    for (const contact of contacts) {
      if ((contact.tags ?? []).some((t) => t.toLowerCase() === existing.name.toLowerCase())) {
        const nextTags = (contact.tags ?? []).filter(
          (t) => t.toLowerCase() !== existing.name.toLowerCase(),
        );
        await this.prisma.contact.update({
          where: { id: contact.id },
          data: { tags: nextTags },
        });
      }
    }

    // ContactTag rows cascade with the tag.
    await this.prisma.tag.delete({ where: { id: tagId } });
  }

  async listContactTags(
    tenantId: string,
    contactId: string,
    token?: string,
  ): Promise<TagRecord[]> {
    void token;
    const contact = await this.prisma.contact.findFirst({
      where: { id: contactId, tenantId },
      select: { tags: true },
    });
    if (!contact) return [];

    const allTags = await this.listTags(tenantId);
    const namesLower = new Set((contact.tags ?? []).map((t) => t.toLowerCase()));
    return allTags.filter((tag) => namesLower.has(tag.name.toLowerCase()));
  }

  async syncContactTags(
    tenantId: string,
    contactId: string,
    tagIds: string[],
    token?: string,
  ): Promise<ContactRecord> {
    void token;
    const contact = await this.prisma.contact.findFirst({
      where: { id: contactId, tenantId },
      select: { id: true },
    });
    if (!contact) throw new NotFoundError('Contact not found in this workspace');

    const allTags = await this.listTags(tenantId);
    const tagById = new Map(allTags.map((tag) => [tag.id, tag]));

    const resolvedNames: string[] = [];
    const links: Prisma.ContactTagCreateManyInput[] = [];
    for (const tagId of Array.from(new Set(tagIds))) {
      const tag = tagById.get(tagId);
      if (!tag) continue;
      resolvedNames.push(tag.name);
      links.push({
        id: this.deterministicId('ctg', contactId, tagId),
        tenantId,
        contactId,
        tagId,
      });
    }

    const operations: Prisma.PrismaPromise<unknown>[] = [
      this.prisma.contactTag.deleteMany({ where: { tenantId, contactId } }),
    ];
    if (links.length > 0) {
      operations.push(this.prisma.contactTag.createMany({ data: links }));
    }
    await this.prisma.$transaction(operations);

    const updated = await this.prisma.contact.update({
      where: { id: contactId },
      data: { tags: resolvedNames },
    });

    return mapContactRecord(updated);
  }

  async listCustomFields(tenantId: string, token?: string): Promise<ContactCustomFieldRecord[]> {
    void token;
    const fields = await this.prisma.contactCustomField.findMany({
      where: { tenantId },
      orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }],
    });
    return fields.map((field) => mapCustomFieldRecord(field));
  }

  async createCustomField(
    tenantId: string,
    input: {
      fieldKey: string;
      label: string;
      fieldType: CustomFieldType;
      required: boolean;
      description?: string | null;
      defaultValue?: string | null;
      options: string[];
      displayOrder: number;
    },
    token?: string,
  ): Promise<ContactCustomFieldRecord> {
    void token;
    const clash = await this.prisma.contactCustomField.findFirst({
      where: { tenantId, fieldKey: input.fieldKey },
    });
    if (clash) {
      throw new ConflictError(
        `Custom field key "${input.fieldKey}" already exists.`,
        'CUSTOM_FIELD_EXISTS',
      );
    }

    const created = await this.prisma.contactCustomField.create({
      data: {
        id: this.deterministicId('cf', tenantId, input.fieldKey),
        tenantId,
        fieldKey: input.fieldKey,
        label: input.label.trim().slice(0, 80),
        fieldType: input.fieldType,
        required: Boolean(input.required),
        description: input.description ?? null,
        defaultValue: input.defaultValue ?? null,
        options: this.uniqueStrings(input.options, 50),
        displayOrder: input.displayOrder ?? 0,
      },
    });

    return mapCustomFieldRecord(created);
  }

  async updateCustomField(
    tenantId: string,
    fieldId: string,
    input: {
      label?: string;
      required?: boolean;
      description?: string | null;
      defaultValue?: string | null;
      options?: string[];
      displayOrder?: number;
    },
    token?: string,
  ): Promise<ContactCustomFieldRecord> {
    void token;
    const existing = await this.prisma.contactCustomField.findFirst({
      where: { id: fieldId, tenantId },
    });
    if (!existing) throw new NotFoundError('Custom field not found in this workspace');

    const data: Prisma.ContactCustomFieldUpdateInput = {};
    if (input.label !== undefined) data.label = input.label.trim().slice(0, 80);
    if (input.required !== undefined) data.required = input.required;
    if (input.description !== undefined) data.description = input.description;
    if (input.defaultValue !== undefined) data.defaultValue = input.defaultValue;
    if (input.options !== undefined) data.options = this.uniqueStrings(input.options, 50);
    if (input.displayOrder !== undefined) data.displayOrder = input.displayOrder;

    const updated = await this.prisma.contactCustomField.update({
      where: { id: fieldId },
      data,
    });

    return mapCustomFieldRecord(updated);
  }

  async deleteCustomField(tenantId: string, fieldId: string, token?: string): Promise<void> {
    void token;
    const existing = await this.prisma.contactCustomField.findFirst({
      where: { id: fieldId, tenantId },
    });
    if (!existing) throw new NotFoundError('Custom field not found in this workspace');

    // Values cascade with the field.
    await this.prisma.contactCustomField.delete({ where: { id: fieldId } });
  }

  async listContactCustomFieldValues(
    tenantId: string,
    contactId: string,
    token?: string,
  ): Promise<ContactCustomFieldValueRecord[]> {
    void token;
    const values = await this.prisma.contactCustomFieldValue.findMany({
      where: { tenantId, contactId },
    });
    return values.map((value) => mapCustomFieldValueRecord(value));
  }

  async upsertContactCustomFieldValues(
    tenantId: string,
    contactId: string,
    values: Array<{ fieldId: string; fieldKey: string; valueJson: string }>,
    token?: string,
  ): Promise<void> {
    void token;
    for (const item of values) {
      const valueJson = item.valueJson.slice(0, 5000);
      await this.prisma.contactCustomFieldValue.upsert({
        where: {
          tenantId_contactId_fieldId: { tenantId, contactId, fieldId: item.fieldId },
        },
        update: { fieldKey: item.fieldKey, valueJson },
        create: {
          id: this.deterministicId('cfv', contactId, item.fieldId),
          tenantId,
          contactId,
          fieldId: item.fieldId,
          fieldKey: item.fieldKey,
          valueJson,
        },
      });
    }
  }

  async getLeadStatusStages(tenantId: string, token?: string): Promise<LeadStatusStageConfig[]> {
    void token;
    const config = await this.prisma.tenantLeadStatusConfig.findUnique({ where: { tenantId } });
    if (config) {
      const parsed = parseStages(config.stages);
      if (parsed.length > 0) {
        return [...parsed].sort((a, b) => a.order - b.order);
      }
    }

    return [...DEFAULT_PIPELINE_STAGES];
  }

  async upsertLeadStatusStages(
    tenantId: string,
    stages: LeadStatusStageConfig[],
    token?: string,
  ): Promise<LeadStatusStageConfig[]> {
    void token;
    const sorted = [...stages].sort((a, b) => a.order - b.order);
    const stagesJson = sorted as unknown as Prisma.InputJsonValue;

    await this.prisma.tenantLeadStatusConfig.upsert({
      where: { tenantId },
      update: { stages: stagesJson },
      create: { tenantId, stages: stagesJson },
    });

    return sorted;
  }

  async listSegments(tenantId: string, token?: string): Promise<ContactSegmentRecord[]> {
    void token;
    const segments = await this.prisma.contactSegment.findMany({
      where: { tenantId },
      orderBy: { updatedAt: 'desc' },
    });
    return segments.map((segment) => mapSegmentRecord(segment));
  }

  async getSegmentById(
    tenantId: string,
    segmentId: string,
    token?: string,
  ): Promise<ContactSegmentRecord | null> {
    void token;
    const segment = await this.prisma.contactSegment.findFirst({
      where: { id: segmentId, tenantId },
    });
    return segment ? mapSegmentRecord(segment) : null;
  }

  async createSegment(
    tenantId: string,
    input: {
      name: string;
      description?: string | null;
      filterRules: SegmentConditionGroup;
      createdBy: string;
    },
    token?: string,
  ): Promise<ContactSegmentRecord> {
    void token;
    const created = await this.prisma.contactSegment.create({
      data: {
        id: this.randomId('seg'),
        tenantId,
        name: input.name.trim().slice(0, 120),
        description: input.description ?? null,
        filterRules: input.filterRules as unknown as Prisma.InputJsonValue,
        createdBy: input.createdBy,
      },
    });

    return mapSegmentRecord(created);
  }

  async updateSegment(
    tenantId: string,
    segmentId: string,
    input: { name?: string; description?: string | null; filterRules?: SegmentConditionGroup },
    token?: string,
  ): Promise<ContactSegmentRecord> {
    void token;
    const existing = await this.getSegmentById(tenantId, segmentId);
    if (!existing) throw new NotFoundError('Segment not found in this workspace');

    const data: Prisma.ContactSegmentUpdateInput = {};
    if (input.name !== undefined) data.name = input.name.trim().slice(0, 120);
    if (input.description !== undefined) data.description = input.description;
    if (input.filterRules !== undefined) {
      data.filterRules = input.filterRules as unknown as Prisma.InputJsonValue;
    }

    const updated = await this.prisma.contactSegment.update({
      where: { id: segmentId },
      data,
    });

    return mapSegmentRecord(updated);
  }

  async deleteSegment(tenantId: string, segmentId: string, token?: string): Promise<void> {
    void token;
    const existing = await this.getSegmentById(tenantId, segmentId);
    if (!existing) throw new NotFoundError('Segment not found in this workspace');

    await this.prisma.contactSegment.delete({ where: { id: segmentId } });
  }

  async listContactNotes(
    tenantId: string,
    contactId: string,
    token?: string,
  ): Promise<ContactNoteRecord[]> {
    void token;
    const notes = await this.prisma.contactNote.findMany({
      where: { tenantId, contactId },
      orderBy: { createdAt: 'desc' },
    });
    return notes.map((note) => mapNoteRecord(note));
  }

  async createContactNote(
    tenantId: string,
    input: { contactId: string; authorId: string; authorName: string; content: string },
    token?: string,
  ): Promise<ContactNoteRecord> {
    void token;
    const created = await this.prisma.contactNote.create({
      data: {
        id: this.randomId('nte'),
        tenantId,
        contactId: input.contactId,
        authorId: input.authorId,
        authorName: input.authorName.slice(0, 120),
        content: input.content.trim().slice(0, 2000),
      },
    });

    return mapNoteRecord(created);
  }

  async listContactActivities(
    tenantId: string,
    contactId: string,
    limit = 100,
    token?: string,
  ): Promise<ContactActivityRecord[]> {
    void token;
    const activities = await this.prisma.contactActivity.findMany({
      where: { tenantId, contactId },
      orderBy: { createdAt: 'desc' },
      take: Math.max(1, limit),
    });
    return activities.map((activity) => mapActivityRecord(activity));
  }

  async recordContactActivity(
    tenantId: string,
    input: {
      contactId: string;
      actorId: string;
      actorType: 'user' | 'automation' | 'webhook' | 'import' | 'system';
      actorName: string;
      activityType: ContactActivityType;
      summary: string;
      metadata?: Record<string, unknown>;
    },
    token?: string,
  ): Promise<ContactActivityRecord> {
    void token;
    const created = await this.prisma.contactActivity.create({
      data: {
        id: this.randomId('cat'),
        tenantId,
        contactId: input.contactId,
        actorId: input.actorId.slice(0, 128),
        actorType: input.actorType,
        actorName: input.actorName.slice(0, 120),
        activityType: input.activityType,
        summary: input.summary.slice(0, 400),
        metadata: (input.metadata ?? {}) as Prisma.InputJsonValue,
      },
    });

    return mapActivityRecord(created);
  }

  async getContactConsent(
    tenantId: string,
    contactId: string,
    token?: string,
  ): Promise<ContactConsentRecord | null> {
    void token;
    const consent = await this.prisma.contactConsent.findFirst({
      where: { tenantId, contactId },
    });
    return consent ? mapConsentRecord(consent) : null;
  }

  async upsertContactConsent(
    tenantId: string,
    input: {
      contactId: string;
      optInStatus: ContactOptInStatus;
      optInSource?: string | null;
      optInTimestamp?: string | null;
      optOutTimestamp?: string | null;
      optOutReason?: string | null;
      suppressed?: boolean;
    },
    token?: string,
  ): Promise<ContactConsentRecord> {
    void token;
    const existing = await this.getContactConsent(tenantId, input.contactId, token);
    const nowIso = this.nowIso();

    const optInSource =
      input.optInSource !== undefined ? input.optInSource : existing?.optInSource ?? null;
    const optInTimestamp =
      input.optInTimestamp !== undefined
        ? input.optInTimestamp
        : input.optInStatus === 'opted_in'
          ? existing?.optInTimestamp ?? nowIso
          : existing?.optInTimestamp ?? null;
    const optOutTimestamp =
      input.optOutTimestamp !== undefined
        ? input.optOutTimestamp
        : input.optInStatus === 'opted_out'
          ? existing?.optOutTimestamp ?? nowIso
          : null;
    const optOutReason =
      input.optOutReason !== undefined ? input.optOutReason : existing?.optOutReason ?? null;
    const suppressed =
      input.suppressed !== undefined
        ? input.suppressed
        : input.optInStatus === 'opted_out'
          ? true
          : existing?.suppressed ?? false;

    const saved = await this.prisma.contactConsent.upsert({
      where: { contactId: input.contactId },
      update: {
        optInStatus: input.optInStatus,
        optInSource,
        optInTimestamp: this.parseDate(optInTimestamp),
        optOutTimestamp: this.parseDate(optOutTimestamp),
        optOutReason,
        suppressed,
      },
      create: {
        id: input.contactId,
        tenantId,
        contactId: input.contactId,
        optInStatus: input.optInStatus,
        optInSource,
        optInTimestamp: this.parseDate(optInTimestamp),
        optOutTimestamp: this.parseDate(optOutTimestamp),
        optOutReason,
        suppressed,
      },
    });

    return mapConsentRecord(saved);
  }

  async createContactAssignment(
    tenantId: string,
    input: {
      contactId: string;
      assignedToUserId: string;
      assignedByUserId: string;
      assignedToName: string;
    },
    token?: string,
  ): Promise<ContactAssignmentRecord> {
    void token;
    const created = await this.prisma.contactAssignment.create({
      data: {
        id: this.randomId('asg'),
        tenantId,
        contactId: input.contactId,
        assignedToUserId: input.assignedToUserId,
        assignedByUserId: input.assignedByUserId,
        assignedToName: input.assignedToName.slice(0, 120),
      },
    });

    return mapAssignmentRecord(created);
  }

  async listContactAssignments(
    tenantId: string,
    contactId: string,
    token?: string,
  ): Promise<ContactAssignmentRecord[]> {
    void token;
    const assignments = await this.prisma.contactAssignment.findMany({
      where: { tenantId, contactId },
      orderBy: { createdAt: 'desc' },
    });
    return assignments.map((assignment) => mapAssignmentRecord(assignment));
  }

  async createContactImportJob(
    tenantId: string,
    input: {
      fileName: string;
      duplicateMode: CsvDuplicateMode;
      queueMode: 'bullmq_redis' | 'synchronous_fallback';
      totalRows: number;
      createdBy: string;
    },
    token?: string,
  ): Promise<ContactImportJobRecord> {
    void token;
    const created = await this.prisma.contactImportJob.create({
      data: {
        id: this.randomId('imp'),
        tenantId,
        fileName: input.fileName.slice(0, 180),
        duplicateMode: input.duplicateMode,
        status: 'pending',
        queueMode: input.queueMode,
        totalRows: Math.max(0, input.totalRows),
        createdBy: input.createdBy,
      },
    });

    return mapImportJobRecord(created);
  }

  async updateContactImportJob(
    tenantId: string,
    jobId: string,
    patch: Partial<
      Pick<
        ContactImportJobRecord,
        | 'status'
        | 'processedRows'
        | 'createdCount'
        | 'updatedCount'
        | 'skippedCount'
        | 'failedCount'
        | 'errorSummary'
        | 'completedAt'
      >
    >,
    token?: string,
  ): Promise<ContactImportJobRecord> {
    void token;
    const existing = await this.getContactImportJobById(tenantId, jobId);
    if (!existing) throw new NotFoundError('Import job not found in this workspace');

    const data: Prisma.ContactImportJobUpdateInput = {};
    if (patch.status !== undefined) data.status = patch.status;
    if (patch.processedRows !== undefined) data.processedRows = patch.processedRows;
    if (patch.createdCount !== undefined) data.createdCount = patch.createdCount;
    if (patch.updatedCount !== undefined) data.updatedCount = patch.updatedCount;
    if (patch.skippedCount !== undefined) data.skippedCount = patch.skippedCount;
    if (patch.failedCount !== undefined) data.failedCount = patch.failedCount;
    if (patch.errorSummary !== undefined) data.errorSummary = patch.errorSummary;
    if (patch.completedAt !== undefined) data.completedAt = this.parseDate(patch.completedAt);

    const updated = await this.prisma.contactImportJob.update({
      where: { id: jobId },
      data,
    });

    return mapImportJobRecord(updated);
  }

  async getContactImportJobById(
    tenantId: string,
    jobId: string,
    token?: string,
  ): Promise<ContactImportJobRecord | null> {
    void token;
    const job = await this.prisma.contactImportJob.findFirst({
      where: { id: jobId, tenantId },
    });
    return job ? mapImportJobRecord(job) : null;
  }

  async listContactImportJobs(
    tenantId: string,
    token?: string,
  ): Promise<ContactImportJobRecord[]> {
    void token;
    const jobs = await this.prisma.contactImportJob.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
    });
    return jobs.map((job) => mapImportJobRecord(job));
  }

  async recordContactImportRow(
    tenantId: string,
    input: {
      jobId: string;
      rowNumber: number;
      phoneNumber: string | null;
      status: 'created' | 'updated' | 'skipped' | 'failed';
      contactId: string | null;
      errorMessage: string | null;
    },
    token?: string,
  ): Promise<ContactImportRowRecord> {
    void token;
    const created = await this.prisma.contactImportRow.create({
      data: {
        id: this.randomId('imr'),
        tenantId,
        jobId: input.jobId,
        rowNumber: input.rowNumber,
        phoneNumber: input.phoneNumber,
        status: input.status,
        contactId: input.contactId,
        errorMessage: input.errorMessage,
      },
    });

    return mapImportRowRecord(created);
  }

  async listContactImportRows(
    tenantId: string,
    jobId: string,
    token?: string,
  ): Promise<ContactImportRowRecord[]> {
    void token;
    const rows = await this.prisma.contactImportRow.findMany({
      where: { tenantId, jobId },
      orderBy: { rowNumber: 'asc' },
    });
    return rows.map((row) => mapImportRowRecord(row));
  }
}
