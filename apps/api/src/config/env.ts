import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  WEB_PORT: z.coerce.number().int().positive().default(3000),
  API_PORT: z.coerce.number().int().positive().default(4000),
  WEB_URL: z.string().url().optional().or(z.literal('')),
  API_URL: z.string().url().optional().or(z.literal('')),
  APP_URL: z.string().optional().default(''),
  DATABASE_URL: z.string().optional().default(''),
  DIRECT_URL: z.string().optional().default(''),
  SUPABASE_URL: z.string().optional().default(''),
  SUPABASE_ANON_KEY: z.string().optional().default(''),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional().default(''),
  SUPABASE_JWT_SECRET: z.string().optional().default(''),
  META_APP_ID: z.string().optional().default(''),
  META_APP_SECRET: z.string().optional().default(''),
  META_CONFIG_ID: z.string().optional().default(''),
  META_GRAPH_API_VERSION: z.string().default('v21.0'),
  META_WEBHOOK_VERIFY_TOKEN: z.string().optional().default(''),
  META_WEBHOOK_APP_SECRET: z.string().optional().default(''),
  META_REDIRECT_URI: z.string().optional().default(''),
  CREDENTIAL_ENCRYPTION_KEY: z.string().optional().default(''),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_BASE_URL: z.string().optional().default(''),
  OPENAI_API_KEY: z.string().optional().default(''),
  OPENAI_BASE_URL: z.string().optional().default('https://api.openai.com/v1'),
  ANTHROPIC_API_KEY: z.string().optional().default(''),
  ANTHROPIC_BASE_URL: z.string().optional().default('https://api.anthropic.com/v1'),
  OPENROUTER_API_KEY: z.string().optional().default(''),
  OPENROUTER_BASE_URL: z.string().optional().default('https://openrouter.ai/api/v1'),
  AI_RATE_LIMIT_MAX_PER_MINUTE: z.coerce.number().int().positive().default(20),
  AI_DAILY_TOKEN_LIMIT_PER_TENANT: z.coerce.number().int().positive().default(250000),
  REDIS_URL: z.string().optional().default(''),
  WHATSAPP_SEND_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),
  AI_GENERATION_TIMEOUT_MS: z.coerce.number().int().positive().default(25000),
  NO_ACTIVE_BOT_POLICY: z.enum(['ignore', 'disabled']).default('ignore'),
  CONVERSATION_AI_RATE_LIMIT_MAX_PER_MINUTE: z.coerce.number().int().positive().default(12),
  WHATSAPP_QUEUE_CONCURRENCY: z.coerce.number().int().positive().default(5),
  AUTOMATION_MAX_STEPS: z.coerce.number().int().positive().default(50),
  AUTOMATION_EXECUTION_TIMEOUT_MS: z.coerce.number().int().positive().default(45000),
  AUTOMATION_QUEUE_CONCURRENCY: z.coerce.number().int().positive().default(5),
  RESEND_API_KEY: z.string().optional().default(''),
  EMAIL_FROM: z.string().optional().default(''),
  SUPER_ADMIN_EMAILS: z.string().optional().default(''),
  PAYOZA_BASE_URL: z.string().url().optional().default('https://payoza.onrender.com'),
  PAYOZA_WEBSITE_ID: z.string().trim().min(1).optional().default('site_buil_studio'),
  PAYOZA_WEBHOOK_SECRET: z.string().optional().default(''),
});

export type AppEnv = z.infer<typeof EnvSchema>;

export function validateEnv(rawEnv: Record<string, string | undefined>): AppEnv {
  const parsed = EnvSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }
  return parsed.data;
}

export function getCorsAllowlist(env: AppEnv): string[] {
  const origins = env.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (env.WEB_URL) origins.push(env.WEB_URL.trim());
  if (env.APP_URL && env.APP_URL.startsWith('http')) origins.push(env.APP_URL.trim());

  return Array.from(new Set(origins));
}

export const env: AppEnv = validateEnv(process.env);
