import crypto from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { getPrismaClient } from '../prisma.service.ts';
import { ValidationError } from '../../utils/errors.ts';

export const DEFAULT_PAGE_SIZE = 25;
export const MAX_PAGE_SIZE = 100;

/**
 * Shared foundation for the Prisma-backed DataStore.
 *
 * Each domain (users, tenants, whatsapp, ...) lives in its own module and
 * extends the module that came before it, so no delegating stubs are needed and
 * the final class still satisfies the full DataStore contract.
 */
export abstract class PrismaDataStoreBase {
  protected readonly prisma: PrismaClient = getPrismaClient();

  protected clampLimit(limit: number | undefined, fallback = DEFAULT_PAGE_SIZE): number {
    const n = typeof limit === 'number' && Number.isFinite(limit) ? Math.floor(limit) : fallback;
    if (n < 1) return fallback;
    return Math.min(n, MAX_PAGE_SIZE);
  }

  protected requireTrimmed(value: string | null | undefined, field: string): string {
    const trimmed = typeof value === 'string' ? value.trim() : '';
    if (!trimmed) {
      throw new ValidationError(`${field} is required`);
    }
    return trimmed;
  }

  protected optionalTrimmed(value: string | null | undefined): string | null {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  }

  protected uniqueStrings(items: string[] | undefined, max = 20): string[] {
    return Array.from(new Set((items ?? []).map((item) => item.trim()).filter(Boolean))).slice(
      0,
      max,
    );
  }

  protected toIsoString(value: Date | null | undefined): string {
    return value instanceof Date ? value.toISOString() : '';
  }

  protected toNullableIsoString(value: Date | null | undefined): string | null {
    return value instanceof Date ? value.toISOString() : null;
  }

  /** Deterministic, collision-resistant id derived from the provided parts. */
  protected deterministicId(prefix: string, ...parts: string[]): string {
    const hash = crypto.createHash('sha256').update(parts.join(':')).digest('hex').slice(0, 20);
    return `${prefix}_${hash}`;
  }

  /** Random id with the given prefix, matching the legacy Firestore id shape. */
  protected randomId(prefix: string): string {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
  }

  /** Current time as an ISO string, for fields the caller must supply explicitly. */
  protected nowIso(): string {
    return new Date().toISOString();
  }

  protected parseDate(value: string | null | undefined): Date | null {
    if (typeof value !== 'string' || !value.trim()) return null;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
}
