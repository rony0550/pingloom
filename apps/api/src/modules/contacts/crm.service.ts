import type {
  AutomationTriggerType,
  ContactActivityRecord,
  ContactConsentRecord,
  ContactCustomFieldRecord,
  ContactNoteRecord,
  ContactOptInStatus,
  ContactPipelineColumn,
  ContactProfileBundle,
  ContactRecord,
  ContactSegmentRecord,
  ContactSource,
  ContactStatsSummary,
  ConversationMessageRecord,
  ConversationRecord,
  LeadStatusStageConfig,
  PaginatedResult,
  SegmentConditionGroup,
  TagRecord,
} from '../../../../../packages/shared/src/index.ts';
import type { DataStore } from '../../services/datastore.interface.ts';
import { ConflictError, NotFoundError, ValidationError } from '../../utils/errors.ts';
import { normalizePhoneNumber, slugifyTagName, toWaId } from './crm-phone.util.ts';
import { CrmSegmentService } from './crm-segment.service.ts';
import { sanitizeCrmText, validateContactCustomFields } from './crm-validation.service.ts';

export interface CrmActorContext {
  actorId: string;
  actorType: 'user' | 'automation' | 'webhook' | 'import' | 'system';
  actorName: string;
  token?: string;
  recursionDepth?: number;
}

export interface CrmAutomationEvent {
  triggerType: Extract<
    AutomationTriggerType,
    | 'trigger_contact_created'
    | 'trigger_contact_updated'
    | 'trigger_contact_tag_added'
    | 'trigger_contact_tag_removed'
    | 'trigger_lead_status_changed'
  >;
  tenantId: string;
  contact: ContactRecord;
  tagName?: string;
  previousLeadStatus?: string | null;
  newLeadStatus?: string | null;
  updatedFields?: string[];
  recursionDepth: number;
  eventSuffix: string;
}

export type CrmEventHandler = (event: CrmAutomationEvent) => Promise<void>;

export const MAX_CRM_AUTOMATION_RECURSION_DEPTH = 2;

export class CrmService {
  private eventHandler: CrmEventHandler | null = null;
  private readonly segmentService = new CrmSegmentService();

  constructor(private readonly store: DataStore) {}

  setEventHandler(handler: CrmEventHandler): void {
    this.eventHandler = handler;
  }

  private async emitCrmEvent(event: CrmAutomationEvent): Promise<void> {
    if (!this.eventHandler) return;
    if (event.recursionDepth > MAX_CRM_AUTOMATION_RECURSION_DEPTH) {
      return;
    }
    try {
      await this.eventHandler(event);
    } catch {
      // Never block CRM persistence if downstream workflow dispatch logs an error
    }
  }

  private async resolveAssignedAgentName(
    tenantId: string,
    agentId: string | null | undefined,
    token?: string,
  ): Promise<string | null> {
    if (!agentId || !agentId.trim()) return null;
    const cleanId = agentId.trim();
    const member = await this.store.getTenantMembership(tenantId, cleanId, token ?? '');
    if (member) {
      return member.fullName || member.email;
    }
    // Check paginated members list as fallback if runtime store only populates list
    const list = await this.store.listTenantMembers(tenantId, 1, 100, token ?? '');
    const found = list.items.find((m) => m.userId === cleanId);
    if (!found) {
      throw new ValidationError('Assigned agent must be an active member of this workspace.');
    }
    return found.fullName || found.email;
  }

  private async ensureValidLeadStatus(
    tenantId: string,
    leadStatus: string,
    token?: string,
  ): Promise<string> {
    const clean = leadStatus.trim();
    const stages = await this.store.getLeadStatusStages(tenantId, token);
    const matched = stages.find(
      (s) => s.key.toUpperCase() === clean.toUpperCase() || s.label.toLowerCase() === clean.toLowerCase(),
    );
    if (!matched) {
      throw new ValidationError(
        `Invalid lead status "${leadStatus}". Configured stages: ${stages.map((s) => s.key).join(', ')}.`,
      );
    }
    return matched.key;
  }

  private async resolveOrCreateTagIds(
    tenantId: string,
    tagIds: string[] | undefined,
    tagNames: string[] | undefined,
    token?: string,
  ): Promise<{ resolvedTagIds: string[]; tags: TagRecord[] }> {
    const allTags = await this.store.listTags(tenantId, token);
    const byId = new Map(allTags.map((t) => [t.id, t]));
    const byNameOrSlug = new Map<string, TagRecord>();
    for (const t of allTags) {
      byNameOrSlug.set(t.name.toLowerCase(), t);
      byNameOrSlug.set(t.slug.toLowerCase(), t);
    }

    const picked = new Map<string, TagRecord>();
    for (const id of tagIds ?? []) {
      const found = byId.get(id);
      if (!found) {
        throw new NotFoundError(`Tag "${id}" not found in this workspace.`);
      }
      picked.set(found.id, found);
    }

    for (const rawName of tagNames ?? []) {
      const cleanName = sanitizeCrmText(rawName).slice(0, 60);
      if (!cleanName) continue;
      const existing = byNameOrSlug.get(cleanName.toLowerCase()) ?? byNameOrSlug.get(slugifyTagName(cleanName));
      if (existing) {
        picked.set(existing.id, existing);
      } else {
        const created = await this.store.createTag(
          tenantId,
          {
            name: cleanName,
            slug: slugifyTagName(cleanName),
            color: '#047857',
          },
          token,
        );
        picked.set(created.id, created);
      }
    }

    const tags = Array.from(picked.values());
    return { resolvedTagIds: tags.map((t) => t.id), tags };
  }

  async listContacts(
    tenantId: string,
    query: Parameters<DataStore['listContacts']>[1],
    token: string,
  ): Promise<PaginatedResult<ContactRecord>> {
    return this.store.listContacts(tenantId, query, token);
  }

  async getContactStats(tenantId: string, token?: string): Promise<ContactStatsSummary> {
    return this.store.getContactStats(tenantId, token);
  }

  async createContact(
    tenantId: string,
    input: {
      phoneNumber: string;
      waId?: string | null;
      displayName?: string | null;
      profileName?: string | null;
      email?: string | null;
      companyName?: string | null;
      source?: ContactSource;
      location?: string | null;
      leadStatus?: string;
      assignedAgentId?: string | null;
      optInStatus?: ContactOptInStatus;
      optInSource?: string | null;
      notes?: string | null;
      tags?: string[];
      customFields?: Record<string, unknown>;
    },
    actor: CrmActorContext,
  ): Promise<ContactRecord> {
    const normalizedPhone = normalizePhoneNumber(input.phoneNumber);
    const waId = input.waId?.trim() || toWaId(normalizedPhone);

    const existing = await this.store.findContactByPhoneOrWaId(
      tenantId,
      normalizedPhone,
      waId,
      actor.token,
    );
    if (existing) {
      throw new ConflictError(
        'A contact with this phone number already exists in this workspace.',
        'DUPLICATE_CONTACT_PHONE',
      );
    }

    const customFieldDefs = await this.store.listCustomFields(tenantId, actor.token);
    const { merged: validatedCustomFields, valueRecords } = validateContactCustomFields(
      customFieldDefs,
      input.customFields,
      {},
      { applyDefaults: true, enforceRequired: true },
    );

    const leadStatus = input.leadStatus
      ? await this.ensureValidLeadStatus(tenantId, input.leadStatus, actor.token)
      : 'NEW';
    const assignedAgentId = input.assignedAgentId?.trim() || null;
    const assignedAgentName = assignedAgentId
      ? await this.resolveAssignedAgentName(tenantId, assignedAgentId, actor.token)
      : null;

    const { resolvedTagIds, tags: resolvedTags } = await this.resolveOrCreateTagIds(
      tenantId,
      [],
      input.tags,
      actor.token,
    );

    const created = await this.store.createContact(
      {
        tenantId,
        phoneNumber: normalizedPhone,
        waId,
        displayName: input.displayName ? sanitizeCrmText(input.displayName) : normalizedPhone,
        profileName: input.profileName ? sanitizeCrmText(input.profileName) : null,
        email: input.email ? input.email.trim().toLowerCase() : null,
        companyName: input.companyName ? sanitizeCrmText(input.companyName) : null,
        source: input.source ?? 'manual',
        location: input.location ? sanitizeCrmText(input.location) : null,
        leadStatus,
        assignedAgentId,
        assignedAgentName,
        optInStatus: input.optInStatus ?? 'unknown',
        notes: input.notes ? sanitizeCrmText(input.notes) : null,
        tags: resolvedTags.map((t) => t.name),
        customFields: validatedCustomFields,
      },
      actor.token,
    );

    if (resolvedTagIds.length > 0) {
      await this.store.syncContactTags(tenantId, created.id, resolvedTagIds, actor.token);
    }
    if (valueRecords.length > 0) {
      await this.store.upsertContactCustomFieldValues(tenantId, created.id, valueRecords, actor.token);
    }

    await this.store.upsertContactConsent(
      tenantId,
      {
        contactId: created.id,
        optInStatus: created.optInStatus,
        optInSource: input.optInSource ?? created.source ?? 'manual',
        suppressed: created.optInStatus === 'opted_out',
      },
      actor.token,
    );

    if (assignedAgentId && assignedAgentName) {
      await this.store.createContactAssignment(
        tenantId,
        {
          contactId: created.id,
          assignedToUserId: assignedAgentId,
          assignedByUserId: actor.actorId,
          assignedToName: assignedAgentName,
        },
        actor.token,
      );
    }

    await this.store.recordContactActivity(
      tenantId,
      {
        contactId: created.id,
        actorId: actor.actorId,
        actorType: actor.actorType,
        actorName: actor.actorName,
        activityType: 'created',
        summary: `Contact created via ${created.source || 'manual'}`,
        metadata: { leadStatus: created.leadStatus, source: created.source },
      },
      actor.token,
    );

    const depth = actor.recursionDepth ?? 0;
    await this.emitCrmEvent({
      triggerType: 'trigger_contact_created',
      tenantId,
      contact: created,
      recursionDepth: depth + 1,
      eventSuffix: `created:${created.id}`,
    });

    for (const tag of resolvedTags) {
      await this.emitCrmEvent({
        triggerType: 'trigger_contact_tag_added',
        tenantId,
        contact: created,
        tagName: tag.name,
        recursionDepth: depth + 1,
        eventSuffix: `tag_add:${created.id}:${tag.slug}:${created.createdAt}`,
      });
    }

    return created;
  }

  async updateContact(
    tenantId: string,
    contactId: string,
    input: {
      displayName?: string | null;
      profileName?: string | null;
      email?: string | null;
      companyName?: string | null;
      source?: ContactSource;
      location?: string | null;
      leadStatus?: string;
      assignedAgentId?: string | null;
      optInStatus?: ContactOptInStatus;
      blocked?: boolean;
      notes?: string | null;
      tags?: string[];
      customFields?: Record<string, unknown>;
    },
    actor: CrmActorContext,
  ): Promise<ContactRecord> {
    const existing = await this.store.getContactById(tenantId, contactId, actor.token);
    if (!existing || existing.tenantId !== tenantId) {
      throw new NotFoundError('Contact not found in this workspace');
    }

    let nextLeadStatus: string | undefined;
    if (input.leadStatus !== undefined) {
      nextLeadStatus = await this.ensureValidLeadStatus(tenantId, input.leadStatus, actor.token);
    }

    let nextAssignedAgentName: string | null | undefined;
    const nextAssignedAgentId = input.assignedAgentId;
    if (input.assignedAgentId !== undefined) {
      nextAssignedAgentName = input.assignedAgentId
        ? await this.resolveAssignedAgentName(tenantId, input.assignedAgentId, actor.token)
        : null;
    }

    let mergedCustomFields: Record<string, unknown> | undefined;
    if (input.customFields !== undefined) {
      const defs = await this.store.listCustomFields(tenantId, actor.token);
      const res = validateContactCustomFields(defs, input.customFields, existing.customFields ?? {}, {
        applyDefaults: false,
        enforceRequired: false,
      });
      mergedCustomFields = res.merged;
      if (res.valueRecords.length > 0) {
        await this.store.upsertContactCustomFieldValues(tenantId, contactId, res.valueRecords, actor.token);
      }
    }

    let resolvedTagIds: string[] | undefined;
    let resolvedTagNames: string[] | undefined;
    if (input.tags !== undefined) {
      const tagRes = await this.resolveOrCreateTagIds(tenantId, [], input.tags, actor.token);
      resolvedTagIds = tagRes.resolvedTagIds;
      resolvedTagNames = tagRes.tags.map((t) => t.name);
    }

    const updated = await this.store.updateContact(
      tenantId,
      contactId,
      {
        displayName:
          input.displayName !== undefined
            ? input.displayName === null
              ? null
              : sanitizeCrmText(input.displayName)
            : undefined,
        profileName:
          input.profileName !== undefined
            ? input.profileName === null
              ? null
              : sanitizeCrmText(input.profileName)
            : undefined,
        email:
          input.email !== undefined
            ? input.email === null
              ? null
              : input.email.trim().toLowerCase()
            : undefined,
        companyName:
          input.companyName !== undefined
            ? input.companyName === null
              ? null
              : sanitizeCrmText(input.companyName)
            : undefined,
        source: input.source,
        location:
          input.location !== undefined
            ? input.location === null
              ? null
              : sanitizeCrmText(input.location)
            : undefined,
        leadStatus: nextLeadStatus,
        assignedAgentId: nextAssignedAgentId,
        assignedAgentName: nextAssignedAgentName,
        optInStatus: input.optInStatus,
        blocked: input.blocked,
        notes:
          input.notes !== undefined
            ? input.notes === null
              ? null
              : sanitizeCrmText(input.notes)
            : undefined,
        tags: resolvedTagNames,
        customFields: mergedCustomFields,
      },
      actor.token,
    );

    if (resolvedTagIds !== undefined) {
      await this.store.syncContactTags(tenantId, contactId, resolvedTagIds, actor.token);
    }

    if (input.optInStatus !== undefined && input.optInStatus !== existing.optInStatus) {
      await this.store.upsertContactConsent(
        tenantId,
        {
          contactId,
          optInStatus: input.optInStatus,
          suppressed: input.optInStatus === 'opted_out',
        },
        actor.token,
      );
      await this.store.recordContactActivity(
        tenantId,
        {
          contactId,
          actorId: actor.actorId,
          actorType: actor.actorType,
          actorName: actor.actorName,
          activityType: 'consent_updated',
          summary: `Consent updated from ${existing.optInStatus} to ${input.optInStatus}`,
          metadata: { from: existing.optInStatus, to: input.optInStatus },
        },
        actor.token,
      );
    }

    if (nextAssignedAgentId !== undefined && nextAssignedAgentId !== existing.assignedAgentId) {
      if (nextAssignedAgentId && nextAssignedAgentName) {
        await this.store.createContactAssignment(
          tenantId,
          {
            contactId,
            assignedToUserId: nextAssignedAgentId,
            assignedByUserId: actor.actorId,
            assignedToName: nextAssignedAgentName,
          },
          actor.token,
        );
      }
      await this.store.recordContactActivity(
        tenantId,
        {
          contactId,
          actorId: actor.actorId,
          actorType: actor.actorType,
          actorName: actor.actorName,
          activityType: 'agent_assigned',
          summary: nextAssignedAgentName
            ? `Assigned to ${nextAssignedAgentName}`
            : 'Unassigned agent',
          metadata: { assignedAgentId: nextAssignedAgentId, assignedAgentName: nextAssignedAgentName },
        },
        actor.token,
      );
    }

    if (nextLeadStatus !== undefined && nextLeadStatus !== (existing.leadStatus || 'NEW')) {
      await this.store.recordContactActivity(
        tenantId,
        {
          contactId,
          actorId: actor.actorId,
          actorType: actor.actorType,
          actorName: actor.actorName,
          activityType: 'lead_status_changed',
          summary: `Lead status moved from ${existing.leadStatus || 'NEW'} to ${nextLeadStatus}`,
          metadata: { from: existing.leadStatus || 'NEW', to: nextLeadStatus },
        },
        actor.token,
      );
    } else if (input.customFields !== undefined) {
      await this.store.recordContactActivity(
        tenantId,
        {
          contactId,
          actorId: actor.actorId,
          actorType: actor.actorType,
          actorName: actor.actorName,
          activityType: 'custom_field_updated',
          summary: `Updated custom fields (${Object.keys(input.customFields).join(', ')})`,
          metadata: { fields: Object.keys(input.customFields) },
        },
        actor.token,
      );
    } else {
      await this.store.recordContactActivity(
        tenantId,
        {
          contactId,
          actorId: actor.actorId,
          actorType: actor.actorType,
          actorName: actor.actorName,
          activityType: 'updated',
          summary: 'Updated contact profile details',
          metadata: { updatedKeys: Object.keys(input) },
        },
        actor.token,
      );
    }

    const depth = actor.recursionDepth ?? 0;
    const prevTags = new Set((existing.tags ?? []).map((t) => t.toLowerCase()));
    const nextTags = new Set((updated.tags ?? []).map((t) => t.toLowerCase()));

    if (nextLeadStatus !== undefined && nextLeadStatus !== (existing.leadStatus || 'NEW')) {
      await this.emitCrmEvent({
        triggerType: 'trigger_lead_status_changed',
        tenantId,
        contact: updated,
        previousLeadStatus: existing.leadStatus || 'NEW',
        newLeadStatus: nextLeadStatus,
        recursionDepth: depth + 1,
        eventSuffix: `lead:${contactId}:${nextLeadStatus}:${updated.updatedAt}`,
      });
    }

    if (resolvedTagNames !== undefined) {
      for (const name of updated.tags ?? []) {
        if (!prevTags.has(name.toLowerCase())) {
          await this.emitCrmEvent({
            triggerType: 'trigger_contact_tag_added',
            tenantId,
            contact: updated,
            tagName: name,
            recursionDepth: depth + 1,
            eventSuffix: `tag_add:${contactId}:${slugifyTagName(name)}:${updated.updatedAt}`,
          });
        }
      }
      for (const name of existing.tags ?? []) {
        if (!nextTags.has(name.toLowerCase())) {
          await this.emitCrmEvent({
            triggerType: 'trigger_contact_tag_removed',
            tenantId,
            contact: updated,
            tagName: name,
            recursionDepth: depth + 1,
            eventSuffix: `tag_rem:${contactId}:${slugifyTagName(name)}:${updated.updatedAt}`,
          });
        }
      }
    }

    await this.emitCrmEvent({
      triggerType: 'trigger_contact_updated',
      tenantId,
      contact: updated,
      updatedFields: Object.keys(input),
      recursionDepth: depth + 1,
      eventSuffix: `updated:${contactId}:${updated.updatedAt}`,
    });

    return updated;
  }

  async assignTagsToContact(
    tenantId: string,
    contactId: string,
    input: { tagIds?: string[]; tagNames?: string[] },
    actor: CrmActorContext,
  ): Promise<ContactRecord> {
    const contact = await this.store.getContactById(tenantId, contactId, actor.token);
    if (!contact || contact.tenantId !== tenantId) {
      throw new NotFoundError('Contact not found in this workspace');
    }

    const { resolvedTagIds, tags: requestedTags } = await this.resolveOrCreateTagIds(
      tenantId,
      input.tagIds,
      input.tagNames,
      actor.token,
    );
    const currentTags = await this.store.listContactTags(tenantId, contactId, actor.token);
    const mergedIds = Array.from(new Set([...currentTags.map((t) => t.id), ...resolvedTagIds]));
    const updated = await this.store.syncContactTags(tenantId, contactId, mergedIds, actor.token);

    const existingNamesLower = new Set((contact.tags ?? []).map((t) => t.toLowerCase()));
    const added = requestedTags.filter((t) => !existingNamesLower.has(t.name.toLowerCase()));

    for (const tag of added) {
      await this.store.recordContactActivity(
        tenantId,
        {
          contactId,
          actorId: actor.actorId,
          actorType: actor.actorType,
          actorName: actor.actorName,
          activityType: 'tag_added',
          summary: `Added tag "${tag.name}"`,
          metadata: { tagId: tag.id, tagName: tag.name },
        },
        actor.token,
      );

      await this.emitCrmEvent({
        triggerType: 'trigger_contact_tag_added',
        tenantId,
        contact: updated,
        tagName: tag.name,
        recursionDepth: (actor.recursionDepth ?? 0) + 1,
        eventSuffix: `tag_add:${contactId}:${tag.slug}:${updated.updatedAt}`,
      });
    }

    return updated;
  }

  async removeTagFromContact(
    tenantId: string,
    contactId: string,
    tagIdentifier: string,
    actor: CrmActorContext,
  ): Promise<ContactRecord> {
    const contact = await this.store.getContactById(tenantId, contactId, actor.token);
    if (!contact || contact.tenantId !== tenantId) {
      throw new NotFoundError('Contact not found in this workspace');
    }

    const allTags = await this.store.listTags(tenantId, actor.token);
    const targetTag = allTags.find(
      (t) =>
        t.id === tagIdentifier ||
        t.slug.toLowerCase() === tagIdentifier.toLowerCase() ||
        t.name.toLowerCase() === tagIdentifier.toLowerCase(),
    );

    const currentTags = await this.store.listContactTags(tenantId, contactId, actor.token);
    const remainingIds = currentTags
      .filter((t) => (targetTag ? t.id !== targetTag.id : t.name.toLowerCase() !== tagIdentifier.toLowerCase()))
      .map((t) => t.id);

    const updated = await this.store.syncContactTags(tenantId, contactId, remainingIds, actor.token);
    const removedName = targetTag?.name ?? tagIdentifier;

    const wasPresent = (contact.tags ?? []).some(
      (t) => t.toLowerCase() === removedName.toLowerCase(),
    );

    if (wasPresent) {
      await this.store.recordContactActivity(
        tenantId,
        {
          contactId,
          actorId: actor.actorId,
          actorType: actor.actorType,
          actorName: actor.actorName,
          activityType: 'tag_removed',
          summary: `Removed tag "${removedName}"`,
          metadata: { tagId: targetTag?.id ?? null, tagName: removedName },
        },
        actor.token,
      );

      await this.emitCrmEvent({
        triggerType: 'trigger_contact_tag_removed',
        tenantId,
        contact: updated,
        tagName: removedName,
        recursionDepth: (actor.recursionDepth ?? 0) + 1,
        eventSuffix: `tag_rem:${contactId}:${slugifyTagName(removedName)}:${updated.updatedAt}`,
      });
    }

    return updated;
  }

  async updateContactConsent(
    tenantId: string,
    contactId: string,
    input: {
      optInStatus: ContactOptInStatus;
      optInSource?: string | null;
      optOutReason?: string | null;
      suppressed?: boolean;
    },
    actor: CrmActorContext,
  ): Promise<{ contact: ContactRecord; consent: ContactConsentRecord }> {
    const contact = await this.store.getContactById(tenantId, contactId, actor.token);
    if (!contact || contact.tenantId !== tenantId) {
      throw new NotFoundError('Contact not found in this workspace');
    }

    const consent = await this.store.upsertContactConsent(
      tenantId,
      {
        contactId,
        optInStatus: input.optInStatus,
        optInSource: input.optInSource,
        optOutReason: input.optOutReason,
        suppressed:
          input.suppressed !== undefined ? input.suppressed : input.optInStatus === 'opted_out',
      },
      actor.token,
    );

    const updatedContact = await this.store.updateContact(
      tenantId,
      contactId,
      {
        optInStatus: input.optInStatus,
      },
      actor.token,
    );

    await this.store.recordContactActivity(
      tenantId,
      {
        contactId,
        actorId: actor.actorId,
        actorType: actor.actorType,
        actorName: actor.actorName,
        activityType: 'consent_updated',
        summary: `WhatsApp consent set to ${input.optInStatus}${consent.suppressed ? ' (suppressed)' : ''}`,
        metadata: {
          optInStatus: input.optInStatus,
          suppressed: consent.suppressed,
          optOutReason: consent.optOutReason,
        },
      },
      actor.token,
    );

    return { contact: updatedContact, consent };
  }

  async archiveContact(
    tenantId: string,
    contactId: string,
    actor: CrmActorContext,
  ): Promise<ContactRecord> {
    const contact = await this.store.getContactById(tenantId, contactId, actor.token);
    if (!contact || contact.tenantId !== tenantId) {
      throw new NotFoundError('Contact not found in this workspace');
    }
    const archived = await this.store.archiveContact(tenantId, contactId, actor.token);
    await this.store.recordContactActivity(
      tenantId,
      {
        contactId,
        actorId: actor.actorId,
        actorType: actor.actorType,
        actorName: actor.actorName,
        activityType: 'archived',
        summary: 'Contact archived',
      },
      actor.token,
    );
    return archived;
  }

  async restoreContact(
    tenantId: string,
    contactId: string,
    actor: CrmActorContext,
  ): Promise<ContactRecord> {
    const contact = await this.store.getContactById(tenantId, contactId, actor.token);
    if (!contact || contact.tenantId !== tenantId) {
      throw new NotFoundError('Contact not found in this workspace');
    }
    const restored = await this.store.restoreContact(tenantId, contactId, actor.token);
    await this.store.recordContactActivity(
      tenantId,
      {
        contactId,
        actorId: actor.actorId,
        actorType: actor.actorType,
        actorName: actor.actorName,
        activityType: 'restored',
        summary: 'Contact restored from archive',
      },
      actor.token,
    );
    return restored;
  }

  async deleteContact(tenantId: string, contactId: string, token?: string): Promise<void> {
    const contact = await this.store.getContactById(tenantId, contactId, token);
    if (!contact || contact.tenantId !== tenantId) {
      throw new NotFoundError('Contact not found in this workspace');
    }
    await this.store.deleteContact(tenantId, contactId, token);
  }

  async addContactNote(
    tenantId: string,
    contactId: string,
    content: string,
    actor: CrmActorContext,
  ): Promise<ContactNoteRecord> {
    const contact = await this.store.getContactById(tenantId, contactId, actor.token);
    if (!contact || contact.tenantId !== tenantId) {
      throw new NotFoundError('Contact not found in this workspace');
    }

    const clean = sanitizeCrmText(content);
    if (!clean) {
      throw new ValidationError('Note content cannot be empty');
    }

    const note = await this.store.createContactNote(
      tenantId,
      {
        contactId,
        authorId: actor.actorId,
        authorName: actor.actorName,
        content: clean,
      },
      actor.token,
    );

    await this.store.recordContactActivity(
      tenantId,
      {
        contactId,
        actorId: actor.actorId,
        actorType: actor.actorType,
        actorName: actor.actorName,
        activityType: 'note_added',
        summary: `Added note: ${clean.slice(0, 90)}${clean.length > 90 ? '...' : ''}`,
        metadata: { noteId: note.id },
      },
      actor.token,
    );

    return note;
  }

  async listContactNotes(
    tenantId: string,
    contactId: string,
    token?: string,
  ): Promise<ContactNoteRecord[]> {
    const contact = await this.store.getContactById(tenantId, contactId, token);
    if (!contact || contact.tenantId !== tenantId) {
      throw new NotFoundError('Contact not found in this workspace');
    }
    return this.store.listContactNotes(tenantId, contactId, token);
  }

  async listContactActivities(
    tenantId: string,
    contactId: string,
    limit = 100,
    token?: string,
  ): Promise<ContactActivityRecord[]> {
    const contact = await this.store.getContactById(tenantId, contactId, token);
    if (!contact || contact.tenantId !== tenantId) {
      throw new NotFoundError('Contact not found in this workspace');
    }
    return this.store.listContactActivities(tenantId, contactId, limit, token);
  }

  async getContactProfile(
    tenantId: string,
    contactId: string,
    token: string,
  ): Promise<ContactProfileBundle> {
    const contact = await this.store.getContactById(tenantId, contactId, token);
    if (!contact || contact.tenantId !== tenantId) {
      throw new NotFoundError('Contact not found in this workspace');
    }

    const [tags, customFieldDefinitions, notes, activities, consent, convPage] = await Promise.all([
      this.store.listContactTags(tenantId, contactId, token),
      this.store.listCustomFields(tenantId, token),
      this.store.listContactNotes(tenantId, contactId, token),
      this.store.listContactActivities(tenantId, contactId, 100, token),
      this.store.getContactConsent(tenantId, contactId, token),
      this.store.listConversations(tenantId, { page: 1, limit: 50 }, token),
    ]);

    const matchingConvs = convPage.items.filter(
      (c) => c.contactId === contactId || c.contactPhoneNumber === contact.phoneNumber,
    );

    const conversations: Array<{
      conversation: ConversationRecord;
      messages: ConversationMessageRecord[];
    }> = await Promise.all(
      matchingConvs.map(async (conversation) => ({
        conversation,
        messages: await this.store.listConversationMessages(tenantId, conversation.id, 30, token),
      })),
    );

    return {
      contact: {
        ...contact,
        leadStatus: contact.leadStatus || 'NEW',
        source: contact.source || 'whatsapp',
        tagObjects: tags.map((t) => ({ id: t.id, name: t.name, slug: t.slug, color: t.color })),
        consent,
      },
      tags,
      customFieldDefinitions,
      notes,
      activities,
      conversations,
      consent,
    };
  }

  async getContactPipeline(
    tenantId: string,
    token: string,
  ): Promise<{ stages: LeadStatusStageConfig[]; columns: ContactPipelineColumn[] }> {
    const [stages, contactsPage] = await Promise.all([
      this.store.getLeadStatusStages(tenantId, token),
      this.store.listContacts(
        tenantId,
        { page: 1, limit: 100, archived: 'exclude', sortBy: 'last_interaction', sortDir: 'desc' },
        token,
      ),
    ]);

    const columns: ContactPipelineColumn[] = stages.map((stage) => {
      const stageContacts = contactsPage.items.filter(
        (c) => (c.leadStatus || 'NEW') === stage.key,
      );
      return {
        stage,
        count: stageContacts.length,
        contacts: stageContacts,
      };
    });

    return { stages, columns };
  }

  async listSegmentsWithCounts(
    tenantId: string,
    token: string,
  ): Promise<ContactSegmentRecord[]> {
    const [segments, contactsPage] = await Promise.all([
      this.store.listSegments(tenantId, token),
      this.store.listContacts(tenantId, { page: 1, limit: 100, archived: 'all' }, token),
    ]);

    return segments.map((seg) => ({
      ...seg,
      contactCount: this.segmentService.filterContacts(contactsPage.items, seg.filterRules).length,
    }));
  }

  async getSegmentContacts(
    tenantId: string,
    segmentId: string,
    page: number,
    limit: number,
    token: string,
  ): Promise<{ segment: ContactSegmentRecord; result: PaginatedResult<ContactRecord> }> {
    const segment = await this.store.getSegmentById(tenantId, segmentId, token);
    if (!segment || segment.tenantId !== tenantId) {
      throw new NotFoundError('Segment not found in this workspace');
    }

    const contactsPage = await this.store.listContacts(
      tenantId,
      { page: 1, limit: 100, archived: 'all' },
      token,
    );
    const matching = this.segmentService.filterContacts(contactsPage.items, segment.filterRules);
    const total = matching.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const offset = (page - 1) * limit;

    return {
      segment: { ...segment, contactCount: total },
      result: {
        items: matching.slice(offset, offset + limit),
        pagination: { page, limit, total, totalPages },
      },
    };
  }

  async createTag(
    tenantId: string,
    input: { name: string; color: string; description?: string | null },
    token?: string,
  ): Promise<TagRecord> {
    const cleanName = sanitizeCrmText(input.name);
    if (!cleanName) throw new ValidationError('Tag name is required');
    return this.store.createTag(
      tenantId,
      {
        name: cleanName,
        slug: slugifyTagName(cleanName),
        color: input.color,
        description: input.description ? sanitizeCrmText(input.description) : null,
      },
      token,
    );
  }

  async updateTag(
    tenantId: string,
    tagId: string,
    input: { name?: string; color?: string; description?: string | null },
    token?: string,
  ): Promise<TagRecord> {
    const cleanName = input.name !== undefined ? sanitizeCrmText(input.name) : undefined;
    return this.store.updateTag(
      tenantId,
      tagId,
      {
        name: cleanName,
        slug: cleanName ? slugifyTagName(cleanName) : undefined,
        color: input.color,
        description:
          input.description !== undefined
            ? input.description === null
              ? null
              : sanitizeCrmText(input.description)
            : undefined,
      },
      token,
    );
  }

  async createCustomField(
    tenantId: string,
    input: Parameters<DataStore['createCustomField']>[1],
    token?: string,
  ): Promise<ContactCustomFieldRecord> {
    return this.store.createCustomField(
      tenantId,
      {
        ...input,
        label: sanitizeCrmText(input.label),
        description: input.description ? sanitizeCrmText(input.description) : null,
      },
      token,
    );
  }

  async createSegment(
    tenantId: string,
    input: { name: string; description?: string | null; filterRules: SegmentConditionGroup; createdBy: string },
    token?: string,
  ): Promise<ContactSegmentRecord> {
    return this.store.createSegment(
      tenantId,
      {
        name: sanitizeCrmText(input.name),
        description: input.description ? sanitizeCrmText(input.description) : null,
        filterRules: input.filterRules,
        createdBy: input.createdBy,
      },
      token,
    );
  }
}
