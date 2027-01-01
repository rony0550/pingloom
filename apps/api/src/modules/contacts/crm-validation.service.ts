import type { ContactCustomFieldRecord } from '../../../../../packages/shared/src/index.ts';
import { ValidationError } from '../../utils/errors.ts';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^\+?[0-9\s().-]{6,24}$/;

export function sanitizeCrmText(input: string): string {
  return input
    .replace(/\0/g, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/javascript:/gi, '')
    .trim();
}

export function validateCustomFieldValue(
  definition: ContactCustomFieldRecord,
  rawValue: unknown,
): unknown {
  if (rawValue === null || rawValue === undefined || rawValue === '') {
    if (definition.required) {
      throw new ValidationError(
        `Custom field "${definition.label}" (${definition.fieldKey}) is required.`,
      );
    }
    return null;
  }

  switch (definition.fieldType) {
    case 'text': {
      const s = sanitizeCrmText(String(rawValue));
      if (s.length > 2000) {
        throw new ValidationError(`Custom field "${definition.label}" exceeds 2000 characters.`);
      }
      return s;
    }

    case 'number': {
      const n = typeof rawValue === 'number' ? rawValue : Number(String(rawValue).trim());
      if (!Number.isFinite(n)) {
        throw new ValidationError(`Custom field "${definition.label}" must be a valid number.`);
      }
      return n;
    }

    case 'email': {
      const s = String(rawValue).trim().toLowerCase();
      if (!EMAIL_REGEX.test(s) || s.length > 320) {
        throw new ValidationError(
          `Custom field "${definition.label}" must be a valid email address.`,
        );
      }
      return s;
    }

    case 'phone': {
      const s = String(rawValue).trim();
      const digits = s.replace(/\D+/g, '');
      if (!PHONE_REGEX.test(s) || digits.length < 7 || digits.length > 15) {
        throw new ValidationError(
          `Custom field "${definition.label}" must be a valid phone number.`,
        );
      }
      return `+${digits}`;
    }

    case 'date': {
      const s = String(rawValue).trim();
      const parsed = Date.parse(s);
      if (Number.isNaN(parsed)) {
        throw new ValidationError(`Custom field "${definition.label}" must be a valid date.`);
      }
      return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : new Date(parsed).toISOString();
    }

    case 'boolean': {
      if (typeof rawValue === 'boolean') return rawValue;
      const lower = String(rawValue).trim().toLowerCase();
      if (['true', '1', 'yes'].includes(lower)) return true;
      if (['false', '0', 'no'].includes(lower)) return false;
      throw new ValidationError(`Custom field "${definition.label}" must be a boolean value.`);
    }

    case 'single_select': {
      const s = sanitizeCrmText(String(rawValue));
      if (definition.options.length > 0 && !definition.options.includes(s)) {
        throw new ValidationError(
          `Custom field "${definition.label}" must be one of: ${definition.options.join(', ')}.`,
        );
      }
      return s;
    }

    case 'multi_select': {
      const arr = Array.isArray(rawValue)
        ? rawValue.map((item) => sanitizeCrmText(String(item))).filter(Boolean)
        : String(rawValue)
            .split(',')
            .map((item) => sanitizeCrmText(item))
            .filter(Boolean);
      if (definition.required && arr.length === 0) {
        throw new ValidationError(`Custom field "${definition.label}" requires at least one option.`);
      }
      if (definition.options.length > 0) {
        for (const item of arr) {
          if (!definition.options.includes(item)) {
            throw new ValidationError(
              `Custom field "${definition.label}" contains invalid option "${item}".`,
            );
          }
        }
      }
      return Array.from(new Set(arr));
    }

    case 'url': {
      const s = String(rawValue).trim();
      try {
        const u = new URL(s);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') {
          throw new Error('Unsupported protocol');
        }
        return u.toString();
      } catch {
        throw new ValidationError(
          `Custom field "${definition.label}" must be a valid HTTP or HTTPS URL.`,
        );
      }
    }
  }
}

export function validateContactCustomFields(
  definitions: ContactCustomFieldRecord[],
  incoming: Record<string, unknown> | undefined,
  existing: Record<string, unknown> = {},
  options: { applyDefaults?: boolean; enforceRequired?: boolean } = {},
): {
  merged: Record<string, unknown>;
  valueRecords: Array<{ fieldId: string; fieldKey: string; valueJson: string }>;
} {
  const defByKey = new Map(definitions.map((d) => [d.fieldKey, d]));
  const merged: Record<string, unknown> = { ...existing };

  if (options.applyDefaults) {
    for (const def of definitions) {
      if (
        merged[def.fieldKey] === undefined &&
        def.defaultValue !== null &&
        def.defaultValue !== undefined &&
        def.defaultValue !== ''
      ) {
        merged[def.fieldKey] = validateCustomFieldValue(def, def.defaultValue);
      }
    }
  }

  if (incoming) {
    for (const [key, rawVal] of Object.entries(incoming)) {
      const def = defByKey.get(key);
      if (!def) {
        throw new ValidationError(`Unknown custom field key "${key}".`);
      }
      const validated = validateCustomFieldValue(def, rawVal);
      if (validated === null) {
        delete merged[key];
      } else {
        merged[key] = validated;
      }
    }
  }

  if (options.enforceRequired) {
    for (const def of definitions) {
      if (
        def.required &&
        (merged[def.fieldKey] === undefined ||
          merged[def.fieldKey] === null ||
          merged[def.fieldKey] === '')
      ) {
        throw new ValidationError(
          `Custom field "${def.label}" (${def.fieldKey}) is required.`,
        );
      }
    }
  }

  const valueRecords: Array<{ fieldId: string; fieldKey: string; valueJson: string }> = [];
  for (const def of definitions) {
    if (merged[def.fieldKey] !== undefined) {
      valueRecords.push({
        fieldId: def.id,
        fieldKey: def.fieldKey,
        valueJson: JSON.stringify(merged[def.fieldKey]),
      });
    }
  }

  return { merged, valueRecords };
}
