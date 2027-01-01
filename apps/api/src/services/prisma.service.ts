import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { env } from '../config/env.ts';

let prisma: PrismaClient | null = null;

/**
 * Lazily creates the shared Prisma Client backed by the Supabase Postgres
 * connection string. Prisma 7 requires an explicit driver adapter.
 */
export function getPrismaClient(): PrismaClient {
  if (prisma) return prisma;

  const connectionString = env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not configured; cannot initialize Prisma Client.');
  }

  prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  return prisma;
}

export async function disconnectPrisma(): Promise<void> {
  if (!prisma) return;
  await prisma.$disconnect();
  prisma = null;
}
