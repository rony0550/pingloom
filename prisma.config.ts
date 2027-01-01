import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// Supabase's pooled connection string cannot run DDL reliably, so migrations
// prefer the direct connection (DIRECT_URL) and fall back to DATABASE_URL.
const migrationUrl = process.env.DIRECT_URL || process.env.DATABASE_URL || '';

export default defineConfig({
  schema: 'apps/api/prisma/schema.prisma',
  migrations: {
    path: 'apps/api/prisma/migrations',
  },
  datasource: {
    url: migrationUrl,
  },
});
