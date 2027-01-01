import type { DataStore } from '../datastore.interface.ts';
import { BillingModule } from './billing.ts';

/**
 * Postgres (Supabase) backed implementation of the full DataStore contract.
 *
 * The domain modules are chained through inheritance (base -> users -> tenants
 * -> ... -> billing) so the final class exposes every method without any
 * delegating shims. `implements DataStore` makes the compiler guarantee the
 * whole contract is satisfied.
 */
export class PrismaDataStore extends BillingModule implements DataStore {}

let singleton: PrismaDataStore | null = null;

/** Returns a process-wide singleton data store. */
export function createPrismaDataStore(): DataStore {
  singleton ??= new PrismaDataStore();
  return singleton;
}
