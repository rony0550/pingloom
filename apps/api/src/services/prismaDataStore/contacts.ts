import type { Contact, Prisma } from '@prisma/client';
import type {
  ContactOptInStatus,
  ContactRecord,
  ContactSortField,
  ContactSource,
  ContactStatsSummary,
  ContactTagSummary,
  PaginatedResult,
} from '../../../../../packages/shared/src/index.ts';
import type {
  CreateContactStoreInput,
  UpdateContactStoreInput,
} from '../datastore.interface.ts';
import { ConflictError, NotFoundError } from '../../utils/errors.ts';
import { ConversationsModule } from './conversations.ts';

/** Coerce a stored JSON column into a plain object map. */
function toCustomFieldsRecord(
  value: Prisma.JsonValue | null | undefined,
): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

/** Digit-only normalization used for phone / wa-id matching. */
function digitsOnly(value: string | null | undefined): string {
  return value ? value.replace(/\D+/g, '') : '';
}

/**
 * Contact persistence (Phase 5).
 *
 * Ported from the Firestore REST implementation. Authentication and tenant
 * isolation now happen in Express middleware, so the legacy `token` parameter
 * is kept only for interface compatibility and is intentionally unused.
 */
export class ContactsModule extends ConversationsModule {
  async upsertContactFromWebhook(
    params: {
      tenantId: string;
      phoneNumber: string;
      waId?: string | null;
      profileName?: string | null;
      lastSeenAt: string;
    },
    token?: string,
  ): Promise<ContactRecord> {
    void token;
    const phoneNumber = params.phoneNumber.slice(0, 64);
    const cleanProfileName = params.profileName?.trim() || null;
    const cleanWaId = params.waId?.trim() || null;
    const lastSeenAt = this.parseDate(params.lastSeenAt);

    const existing = await this.prisma.contact.findUnique({
      where: { tenantId_phoneNumber: { tenantId: params.tenantId, phoneNumber } },
    });

    if (existing) {
      const updated = await this.prisma.contact.update({
        where: { id: existing.id },
        data: {
          waId: cleanWaId || existing.waId,
          profileName: cleanProfileName || existing.profileName,
          displayName: existing.displayName || cleanProfileName || existing.phoneNumber,
          lastSeenAt,
        },
      });
      return this.ctMapContact(updated);
    }

    const created = await this.prisma.contact.create({
      data: {
        id: this.deterministicId('cnt', params.tenantId, params.phoneNumber),
        tenantId: params.tenantId,
        phoneNumber,
        waId: cleanWaId,
        displayName: cleanProfileName || phoneNumber,
        profileName: cleanProfileName,
        source: 'whatsapp',
        leadStatus: 'NEW',
        optInStatus: 'opted_in',
        tags: [],
        customFields: {},
        lastSeenAt,
      },
    });

    return this.ctMapContact(created);
  }

  async listContacts(
    tenantId: string,
    query: {
      page: number;
      limit: number;
      search?: string;
      optInStatus?: string;
      leadStatus?: string;
      source?: string;
      assignedAgentId?: string;
      tags?: string[];
      createdFrom?: string;
      createdTo?: string;
      archived?: 'exclude' | 'only' | 'all';
      sortBy?: ContactSortField;
      sortDir?: 'asc' | 'desc';
    },
    token: string,
  ): Promise<PaginatedResult<ContactRecord>> {
    void token;
    const [contacts, tags] = await Promise.all([
      this.prisma.contact.findMany({ where: { tenantId } }),
      this.prisma.tag.findMany({ where: { tenantId } }),
    ]);

    const tagByNameOrSlug = new Map<string, ContactTagSummary>();
    for (const tag of tags) {
      const summary: ContactTagSummary = {
        id: tag.id,
        name: tag.name,
        slug: tag.slug,
        color: tag.color,
      };
      tagByNameOrSlug.set(tag.name.toLowerCase(), summary);
      tagByNameOrSlug.set(tag.slug.toLowerCase(), summary);
    }

    const searchLower = query.search?.trim().toLowerCase() ?? '';
    const filterTagsLower = (query.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean);
    const archivedMode = query.archived ?? 'exclude';

    const filtered = contacts
      .map((contact) => this.ctMapContact(contact))
      .filter((c) => {
        if (archivedMode === 'exclude' && c.archivedAt) return false;
        if (archivedMode === 'only' && !c.archivedAt) return false;
        if (query.optInStatus && query.optInStatus !== 'all' && c.optInStatus !== query.optInStatus) {
          return false;
        }
        if (
          query.leadStatus &&
          query.leadStatus !== 'all' &&
          (c.leadStatus || 'NEW') !== query.leadStatus
        ) {
          return false;
        }
        if (query.source && query.source !== 'all' && (c.source || 'whatsapp') !== query.source) {
          return false;
        }
        if (query.assignedAgentId && query.assignedAgentId !== 'all') {
          if (query.assignedAgentId === 'unassigned') {
            if (c.assignedAgentId) return false;
          } else if (c.assignedAgentId !== query.assignedAgentId) {
            return false;
          }
        }
        if (filterTagsLower.length > 0) {
          const contactTagLower = (c.tags ?? []).map((t) => t.toLowerCase());
          const hasAny = filterTagsLower.some((t) => contactTagLower.includes(t));
          if (!hasAny) return false;
        }
        if (query.createdFrom && c.createdAt < query.createdFrom) return false;
        if (query.createdTo && c.createdAt > query.createdTo) return false;
        if (searchLower) {
          const hay = [
            c.phoneNumber,
            c.displayName ?? '',
            c.profileName ?? '',
            c.email ?? '',
            c.companyName ?? '',
            c.location ?? '',
            (c.tags ?? []).join(' '),
          ]
            .join(' ')
            .toLowerCase();
          return hay.includes(searchLower);
        }
        return true;
      })
      .map((c) => ({
        ...c,
        leadStatus: c.leadStatus || 'NEW',
        source: c.source || 'whatsapp',
        tagObjects: (c.tags ?? []).map((name) => {
          const found = tagByNameOrSlug.get(name.toLowerCase());
          return found
            ? { id: found.id, name: found.name, slug: found.slug, color: found.color }
            : {
                id: name,
                name,
                slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
                color: '#475569',
              };
        }),
      }));

    const sortBy = query.sortBy ?? 'last_interaction';
    const dir = query.sortDir === 'asc' ? 1 : -1;

    filtered.sort((a, b) => {
      if (sortBy === 'name') {
        const na = (a.displayName || a.profileName || a.phoneNumber).toLowerCase();
        const nb = (b.displayName || b.profileName || b.phoneNumber).toLowerCase();
        return na.localeCompare(nb) * dir;
      }
      if (sortBy === 'newest') {
        return b.createdAt.localeCompare(a.createdAt) * (query.sortDir === 'asc' ? -1 : 1);
      }
      if (sortBy === 'oldest') {
        return a.createdAt.localeCompare(b.createdAt) * (query.sortDir === 'desc' ? -1 : 1);
      }
      if (sortBy === 'lead_status') {
        return (a.leadStatus || 'NEW').localeCompare(b.leadStatus || 'NEW') * dir;
      }
      const la = a.lastSeenAt || a.updatedAt;
      const lb = b.lastSeenAt || b.updatedAt;
      return lb.localeCompare(la) * (query.sortDir === 'asc' ? -1 : 1);
    });

    const page = Math.max(1, Math.trunc(query.page));
    const limit = this.clampLimit(query.limit);
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const offset = (page - 1) * limit;

    return {
      items: filtered.slice(offset, offset + limit),
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  }

  async getContactById(
    tenantId: string,
    contactId: string,
    token?: string,
  ): Promise<ContactRecord | null> {
    void token;
    const contact = await this.prisma.contact.findFirst({ where: { id: contactId, tenantId } });
    return contact ? this.ctMapContact(contact) : null;
  }

  async findContactByPhoneOrWaId(
    tenantId: string,
    phoneNumber: string,
    waId?: string | null,
    token?: string,
  ): Promise<ContactRecord | null> {
    void token;
    const contacts = await this.prisma.contact.findMany({ where: { tenantId } });
    const targetDigits = digitsOnly(phoneNumber);
    const targetWaDigits = digitsOnly(waId);

    const found = contacts.find((c) => {
      if (c.phoneNumber === phoneNumber) return true;
      if (targetDigits && digitsOnly(c.phoneNumber) === targetDigits) return true;
      if (targetWaDigits && c.waId && digitsOnly(c.waId) === targetWaDigits) return true;
      if (targetDigits && c.waId && digitsOnly(c.waId) === targetDigits) return true;
      return false;
    });

    return found ? this.ctMapContact(found) : null;
  }

  async createContact(input: CreateContactStoreInput, token?: string): Promise<ContactRecord> {
    void token;
    const existing = await this.findContactByPhoneOrWaId(
      input.tenantId,
      input.phoneNumber,
      input.waId,
    );
    if (existing) {
      throw new ConflictError(
        'A contact with this phone number already exists in your workspace.',
        'DUPLICATE_CONTACT_PHONE',
      );
    }

    const cleanTags = this.uniqueStrings(input.tags);

    const created = await this.prisma.contact.create({
      data: {
        id: this.deterministicId('cnt', input.tenantId, input.phoneNumber),
        tenantId: input.tenantId,
        phoneNumber: input.phoneNumber.slice(0, 64),
        waId: input.waId ?? input.phoneNumber.replace(/\D+/g, ''),
        displayName: input.displayName?.trim() || input.phoneNumber.slice(0, 64),
        profileName: input.profileName?.trim() || null,
        email: input.email ?? null,
        companyName: input.companyName ?? null,
        source: input.source ?? 'manual',
        location: input.location ?? null,
        leadStatus: input.leadStatus || 'NEW',
        assignedAgentId: input.assignedAgentId ?? null,
        assignedAgentName: input.assignedAgentName ?? null,
        optInStatus: input.optInStatus ?? 'unknown',
        tags: cleanTags,
        customFields: (input.customFields ?? {}) as Prisma.InputJsonValue,
        notes: input.notes ?? null,
      },
    });

    return this.ctMapContact(created);
  }

  async updateContact(
    tenantId: string,
    contactId: string,
    input: UpdateContactStoreInput,
    token?: string,
  ): Promise<ContactRecord> {
    void token;
    const existing = await this.getContactById(tenantId, contactId);
    if (!existing) {
      throw new NotFoundError('Contact not found in this workspace');
    }

    const mergedCustomFields =
      input.customFields !== undefined
        ? { ...(existing.customFields ?? {}), ...input.customFields }
        : existing.customFields ?? {};

    const updated = await this.prisma.contact.update({
      where: { id: contactId },
      data: {
        waId: input.waId !== undefined ? input.waId : existing.waId,
        displayName: input.displayName !== undefined ? input.displayName : existing.displayName,
        profileName: input.profileName !== undefined ? input.profileName : existing.profileName,
        email: input.email !== undefined ? input.email : (existing.email ?? null),
        companyName:
          input.companyName !== undefined ? input.companyName : (existing.companyName ?? null),
        source: input.source !== undefined ? input.source : existing.source ?? 'whatsapp',
        location: input.location !== undefined ? input.location : (existing.location ?? null),
        leadStatus:
          input.leadStatus !== undefined ? input.leadStatus : existing.leadStatus ?? 'NEW',
        assignedAgentId:
          input.assignedAgentId !== undefined
            ? input.assignedAgentId
            : (existing.assignedAgentId ?? null),
        assignedAgentName:
          input.assignedAgentName !== undefined
            ? input.assignedAgentName
            : (existing.assignedAgentName ?? null),
        optInStatus: input.optInStatus !== undefined ? input.optInStatus : existing.optInStatus,
        tags: input.tags !== undefined ? this.uniqueStrings(input.tags) : existing.tags ?? [],
        customFields: mergedCustomFields as Prisma.InputJsonValue,
        blockedAt:
          input.blocked !== undefined
            ? input.blocked
              ? new Date()
              : null
            : this.parseDate(existing.blockedAt),
        archivedAt:
          input.archivedAt !== undefined
            ? this.parseDate(input.archivedAt)
            : this.parseDate(existing.archivedAt),
        notes: input.notes !== undefined ? input.notes : existing.notes,
      },
    });

    return this.ctMapContact(updated);
  }

  async archiveContact(
    tenantId: string,
    contactId: string,
    token?: string,
  ): Promise<ContactRecord> {
    return this.updateContact(tenantId, contactId, { archivedAt: new Date().toISOString() }, token);
  }

  async restoreContact(
    tenantId: string,
    contactId: string,
    token?: string,
  ): Promise<ContactRecord> {
    return this.updateContact(tenantId, contactId, { archivedAt: null }, token);
  }

  async deleteContact(tenantId: string, contactId: string, token?: string): Promise<void> {
    void token;
    const existing = await this.getContactById(tenantId, contactId);
    if (!existing) {
      throw new NotFoundError('Contact not found in this workspace');
    }

    // Related rows (tags, custom-field values, notes, activities, consent,
    // assignments) cascade, and conversations have their `contactId` nulled.
    await this.prisma.contact.delete({ where: { id: contactId } });
  }

  async getContactStats(tenantId: string, token?: string): Promise<ContactStatsSummary> {
    void token;
    const contacts = await this.prisma.contact.findMany({
      where: { tenantId },
      select: { optInStatus: true, blockedAt: true, archivedAt: true, leadStatus: true },
    });

    const active = contacts.filter((c) => !c.archivedAt);
    const byLeadStatus: Record<string, number> = {};
    for (const c of active) {
      const status = c.leadStatus || 'NEW';
      byLeadStatus[status] = (byLeadStatus[status] ?? 0) + 1;
    }

    return {
      total: active.length,
      optedIn: active.filter((c) => c.optInStatus === 'opted_in').length,
      optedOut: active.filter((c) => c.optInStatus === 'opted_out').length,
      blocked: active.filter((c) => c.blockedAt !== null).length,
      archived: contacts.filter((c) => c.archivedAt !== null).length,
      byLeadStatus,
    };
  }

  private ctMapContact(contact: Contact): ContactRecord {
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
      customFields: toCustomFieldsRecord(contact.customFields),
      lastSeenAt: this.toNullableIsoString(contact.lastSeenAt),
      blockedAt: this.toNullableIsoString(contact.blockedAt),
      archivedAt: this.toNullableIsoString(contact.archivedAt),
      notes: contact.notes,
      createdAt: this.toIsoString(contact.createdAt),
      updatedAt: this.toIsoString(contact.updatedAt),
    };
  }
}
