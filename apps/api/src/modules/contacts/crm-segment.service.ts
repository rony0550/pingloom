import type {
  ContactRecord,
  SegmentConditionGroup,
  SegmentRuleCondition,
} from '../../../../../packages/shared/src/index.ts';

function toComparableDateMs(val: unknown): number | null {
  if (!val) return null;
  const ms = Date.parse(String(val));
  return Number.isNaN(ms) ? null : ms;
}

function resolveFieldValue(contact: ContactRecord, cond: SegmentRuleCondition): unknown {
  switch (cond.field) {
    case 'leadStatus':
      return contact.leadStatus || 'NEW';
    case 'tag':
      return contact.tags ?? [];
    case 'source':
      return contact.source || 'whatsapp';
    case 'createdAt':
      return contact.createdAt;
    case 'lastSeenAt':
      return contact.lastSeenAt;
    case 'assignedAgentId':
      return contact.assignedAgentId ?? null;
    case 'hasEmail':
      return Boolean(contact.email && contact.email.trim().length > 0);
    case 'optInStatus':
      return contact.optInStatus;
    case 'blocked':
      return Boolean(contact.blockedAt);
    case 'archived':
      return Boolean(contact.archivedAt);
    case 'customField': {
      const key = cond.customFieldKey?.trim();
      if (!key) return undefined;
      return contact.customFields?.[key];
    }
    default:
      return undefined;
  }
}

export function evaluateSegmentCondition(
  contact: ContactRecord,
  cond: SegmentRuleCondition,
): boolean {
  const actual = resolveFieldValue(contact, cond);
  const expected = cond.value;

  if (cond.operator === 'is_set') {
    if (Array.isArray(actual)) return actual.length > 0;
    return actual !== null && actual !== undefined && actual !== '' && actual !== false;
  }
  if (cond.operator === 'is_empty') {
    if (Array.isArray(actual)) return actual.length === 0;
    return actual === null || actual === undefined || actual === '';
  }

  // Handle array fields (e.g., tags or multi_select custom fields)
  if (Array.isArray(actual)) {
    const actualLower = actual.map((v) => String(v).toLowerCase());
    if (cond.operator === 'equals' || cond.operator === 'contains') {
      const target = String(expected ?? '').toLowerCase();
      return actualLower.includes(target);
    }
    if (cond.operator === 'not_equals' || cond.operator === 'not_contains') {
      const target = String(expected ?? '').toLowerCase();
      return !actualLower.includes(target);
    }
    if (cond.operator === 'in') {
      const arr = Array.isArray(expected)
        ? expected.map((v) => String(v).toLowerCase())
        : String(expected ?? '')
            .split(',')
            .map((v) => v.trim().toLowerCase())
            .filter(Boolean);
      return arr.some((item) => actualLower.includes(item));
    }
    if (cond.operator === 'not_in') {
      const arr = Array.isArray(expected)
        ? expected.map((v) => String(v).toLowerCase())
        : String(expected ?? '')
            .split(',')
            .map((v) => v.trim().toLowerCase())
            .filter(Boolean);
      return !arr.some((item) => actualLower.includes(item));
    }
  }

  if (typeof actual === 'boolean') {
    const expectedBool =
      typeof expected === 'boolean'
        ? expected
        : String(expected).toLowerCase() === 'true';
    if (cond.operator === 'equals') return actual === expectedBool;
    if (cond.operator === 'not_equals') return actual !== expectedBool;
    return false;
  }

  switch (cond.operator) {
    case 'equals':
      return String(actual ?? '').toLowerCase() === String(expected ?? '').toLowerCase();
    case 'not_equals':
      return String(actual ?? '').toLowerCase() !== String(expected ?? '').toLowerCase();
    case 'contains':
      return String(actual ?? '').toLowerCase().includes(String(expected ?? '').toLowerCase());
    case 'not_contains':
      return !String(actual ?? '').toLowerCase().includes(String(expected ?? '').toLowerCase());
    case 'in': {
      const list = Array.isArray(expected)
        ? expected.map((v) => String(v).toLowerCase())
        : String(expected ?? '')
            .split(',')
            .map((v) => v.trim().toLowerCase())
            .filter(Boolean);
      return list.includes(String(actual ?? '').toLowerCase());
    }
    case 'not_in': {
      const list = Array.isArray(expected)
        ? expected.map((v) => String(v).toLowerCase())
        : String(expected ?? '')
            .split(',')
            .map((v) => v.trim().toLowerCase())
            .filter(Boolean);
      return !list.includes(String(actual ?? '').toLowerCase());
    }
    case 'gt': {
      const aNum = Number(actual);
      const eNum = Number(expected);
      if (Number.isFinite(aNum) && Number.isFinite(eNum)) return aNum > eNum;
      const aMs = toComparableDateMs(actual);
      const eMs = toComparableDateMs(expected);
      return aMs !== null && eMs !== null ? aMs > eMs : false;
    }
    case 'lt': {
      const aNum = Number(actual);
      const eNum = Number(expected);
      if (Number.isFinite(aNum) && Number.isFinite(eNum)) return aNum < eNum;
      const aMs = toComparableDateMs(actual);
      const eMs = toComparableDateMs(expected);
      return aMs !== null && eMs !== null ? aMs < eMs : false;
    }
    case 'after': {
      const aMs = toComparableDateMs(actual);
      const eMs = toComparableDateMs(expected);
      return aMs !== null && eMs !== null ? aMs > eMs : false;
    }
    case 'before': {
      const aMs = toComparableDateMs(actual);
      const eMs = toComparableDateMs(expected);
      return aMs !== null && eMs !== null ? aMs < eMs : false;
    }
    default:
      return false;
  }
}

export class CrmSegmentService {
  evaluateContact(contact: ContactRecord, rules: SegmentConditionGroup): boolean {
    const hasExplicitArchivedRule = rules.conditions.some((c) => c.field === 'archived');
    if (!hasExplicitArchivedRule && contact.archivedAt) {
      return false;
    }

    if (rules.conditions.length === 0) {
      return true;
    }

    if (rules.logic === 'OR') {
      return rules.conditions.some((cond) => evaluateSegmentCondition(contact, cond));
    }
    return rules.conditions.every((cond) => evaluateSegmentCondition(contact, cond));
  }

  filterContacts(contacts: ContactRecord[], rules: SegmentConditionGroup): ContactRecord[] {
    return contacts.filter((c) => this.evaluateContact(c, rules));
  }
}
