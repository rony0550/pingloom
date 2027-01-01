import { ValidationError } from '../../utils/errors.ts';

/**
 * Normalizes a customer phone number into E.164-compatible format (+<digits>)
 * and validates WhatsApp/E.164 digit length bounds (7 to 15 digits).
 */
export function normalizePhoneNumber(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new ValidationError('Phone number is required');
  }

  let cleaned = trimmed.replace(/[\s().-]+/g, '');
  if (cleaned.startsWith('00')) {
    cleaned = `+${cleaned.slice(2)}`;
  }

  const hasLeadingPlus = cleaned.startsWith('+');
  const digits = cleaned.replace(/\D+/g, '');

  if (digits.length < 7 || digits.length > 15) {
    throw new ValidationError(
      'Phone number must contain between 7 and 15 digits in international format (e.g., +15550101234).',
    );
  }

  if (!hasLeadingPlus && /^[a-zA-Z]/.test(trimmed)) {
    throw new ValidationError('Phone number contains invalid alphabetic characters.');
  }

  return `+${digits}`;
}

export function toWaId(normalizedPhone: string): string {
  return normalizedPhone.replace(/\D+/g, '');
}

export function slugifyTagName(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
  return slug || 'tag';
}
