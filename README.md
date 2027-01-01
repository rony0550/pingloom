# RelayDesk — Multi-Tenant WhatsApp Automation SaaS (Phases 1–9)

RelayDesk is a multi-tenant WhatsApp Automation SaaS platform designed around one central Meta Developer App (Tech Provider / Embedded Signup v4 architecture), strict per-tenant isolation, multi-tenant AI Bot management, Knowledge Base RAG, live WhatsApp Cloud API messaging, a Visual Automation Workflow Builder, a Contact Management & CRM System, and a Team Management & Shared WhatsApp Support Inbox.

> **Scope Notice**: This repository implements **Phase 1** (foundation, multi-tenant architecture, encryption & security), **Phase 2** (Supabase Auth, protected SaaS dashboard, business settings), **Phase 3** (Meta WhatsApp Embedded Signup v4, encrypted credential vault, phone registration, connection validation, disconnection, and central webhook ingestion), **Phase 4** (Multi-Tenant AI Bot Management System, provider-independent AI adapter layer, verified model registry, Bot Playground Test Mode, and token usage metering), **Phase 5** (Live WhatsApp Messaging Engine, Cloud API dispatch, BullMQ/async queue, 24-hour customer service window & template policy, human takeover, delivery status lifecycle, Conversations inbox & Contacts UI), **Phase 6** (Multi-Tenant Knowledge Base Management & RAG retrieval), **Phase 7** (Visual WhatsApp Automation Workflow Builder with React Flow canvas, 41 modular nodes, DAG validator, versioned publisher, safe variable engine, simulation mode, and server-side workflow executor), **Phase 8** (Complete Contact Management & CRM System with phone normalization, tags, typed custom fields, lead pipeline Kanban, dynamic segments, CSV import/export, consent tracking, activity timeline, and Phase 7 CRM triggers/actions), and **Phase 9** (Team Management, Multi-Agent System, Role-Based Access Control, Shared WhatsApp Inbox, Conversation Assignment, Internal Team Notes, AI vs Human Handover, Agent Presence, Notifications, and Performance Analytics).

---

## Technology Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, shadcn/ui-style primitives, Lucide Icons, React Router, Meta JS SDK (Embedded Signup v4)
- **Backend**: Node.js, Express.js, TypeScript, Zod validation, Helmet, CORS allowlist, `express-rate-limit`, `@google/genai` (Gemini Interactions API)
- **Database & Persistence**:
  - Live runtime & relational schema: PostgreSQL + Prisma ORM (`apps/api/prisma/schema.prisma` + migrations)
- **Authentication**: Supabase Auth (Email/Password + Google Sign-In) with server-side JWT verification

---

## Project Architecture

```text
.
├── apps/
│   └── api/
│       ├── prisma/
│       │   ├── schema.prisma        # Relational PostgreSQL + Prisma schema (Phases 1–5)
│       │   └── migrations/          # SQL migration history
│       └── src/
│           ├── config/              # Zod env validation, Supabase auth, Meta readiness check
│           ├── middleware/          # Request ID, Helmet/CORS/rate-limit, Auth, Tenant isolation
│           ├── modules/
│           │   ├── ai/              # Provider adapters (Gemini/OpenAI/Anthropic/OpenRouter), model registry, response engine, routes
│           │   ├── automations/     # Phase 7+8: 41 workflow nodes, DAG validator, publisher, variable engine, executor, worker & routes
│           │   ├── config/          # Safe config status endpoint
│           │   ├── contacts/        # Phase 8: CRM contacts, tags, custom fields, pipeline, segments, CSV import/export & timeline routes
│           │   ├── conversations/   # Inbox threads, manual/template replies & human takeover routes
│           │   ├── dashboard/       # Overview & activity routes
│           │   ├── health/          # Health check
│           │   ├── knowledge-base/  # Phase 6: Document extraction, chunking, embeddings & RAG search routes
│           │   ├── messaging/       # Messaging usage & processing job diagnostics routes
│           │   ├── tenants/         # Tenant settings & members
│           │   ├── users/           # Bootstrap, profile, notifications
│           │   ├── webhooks/        # Central Meta webhook ingestion
│           │   └── whatsapp/        # Embedded Signup v4, Cloud API client, queue & messaging services
│           ├── services/            # DataStore interface, Prisma datastore, Meta Graph service
│           ├── utils/               # AES-256-GCM encryption, redacted logger, typed errors
│           ├── __tests__/           # Vitest + Supertest suite (Phases 1–8)
│           ├── app.ts               # Express app factory (with rawBody capture for webhooks)
│           └── server.ts            # Standalone API entrypoint (port 4000)
├── packages/
│   └── shared/                      # Shared Zod schemas & TypeScript contracts
├── src/                             # React frontend (Landing, Auth, Dashboard, Conversations, Contacts CRM, WhatsApp Accounts, AI Bots, Knowledge Base, Visual Automations, Settings)
├── docs/
│   ├── META_WHATSAPP_SETUP.md       # Complete Meta Developer App & Embedded Signup v4 guide
│   ├── PHASE_3_IMPLEMENTATION.md    # Phase 3 architecture & endpoint reference
│   ├── PHASE_4_IMPLEMENTATION.md    # Phase 4 AI Bot architecture, rules, and endpoint reference
│   ├── PHASE_5_IMPLEMENTATION.md    # Phase 5 WhatsApp Messaging Engine & UI reference
│   ├── PHASE_7_IMPLEMENTATION.md    # Phase 7 Visual Automation Workflow Builder overview & API
│   ├── PHASE_8_CRM.md               # Phase 8 Contact Management & CRM architecture, API & compliance
│   ├── AUTOMATION_ARCHITECTURE.md   # Phase 7 data model, trigger flow & BullMQ queues
│   ├── WORKFLOW_NODE_REFERENCE.md   # Reference for all 32 automation nodes & safe variables
│   ├── WORKFLOW_EXECUTION.md        # DAG validation, version pinning, resume & simulation
│   ├── AUTOMATION_SECURITY.md       # Tenant isolation, RBAC, variable engine & Meta policy
│   ├── WHATSAPP_MESSAGING_ENGINE.md # Inbound-to-outbound messaging & BullMQ queue guide
│   ├── WEBHOOK_PROCESSING.md        # Webhook deduplication & monotonic delivery statuses
│   ├── MESSAGE_POLICY.md            # 24-hour customer service window, templates & opt-out rules
│   ├── AI_PROVIDER_CONFIGURATION.md # Server-side AI provider key setup, rate limits & security
│   └── AI_BOT_MANAGEMENT.md         # Multi-tenant bot lifecycle, prompt editor, phone rules & playground
├── server.ts                        # Full-stack Vite + Express server (port 3000)
├── pnpm-workspace.yaml
└── .env.example
```

---

## Prerequisites

- **Node.js** `20+` (tested on Node `22.x`)
- **pnpm** `9+` (or `npm`)
- **Supabase Project** (for authentication; set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_JWT_SECRET` in `.env`)
- **Meta Developer App** (required to enable live WhatsApp Embedded Signup v4 & Webhooks; see `docs/META_WHATSAPP_SETUP.md`)
- **AI Provider API Key(s)** (at least one of `GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, or `OPENROUTER_API_KEY` on the server; see `docs/AI_PROVIDER_CONFIGURATION.md`)
- **PostgreSQL** `15+` (if running the Prisma relational database setup)

---

## Installation & Setup (Windows 11 / macOS / Linux)

1. **Install dependencies**:
   ```bash
   pnpm install
   # or: npm install
   ```

2. **Configure environment variables**:
   ```bash
   cp .env.example .env
   ```
   On Windows PowerShell:
   ```powershell
   Copy-Item .env.example .env
   ```
   Fill in `.env` (never commit `.env` to Git). Generate a 32-byte encryption key for `CREDENTIAL_ENCRYPTION_KEY`:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
   - Configure `META_APP_ID`, `META_APP_SECRET`, `META_CONFIG_ID`, `META_GRAPH_API_VERSION`, `META_WEBHOOK_VERIFY_TOKEN`, and `META_WEBHOOK_APP_SECRET` following [docs/META_WHATSAPP_SETUP.md](./docs/META_WHATSAPP_SETUP.md).
   - Configure server-side AI provider keys (`GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `OPENROUTER_API_KEY`) following [docs/AI_PROVIDER_CONFIGURATION.md](./docs/AI_PROVIDER_CONFIGURATION.md).
   - Optionally configure `REDIS_URL`, `AUTOMATION_MAX_STEPS`, `AUTOMATION_EXECUTION_TIMEOUT_MS`, and `AUTOMATION_QUEUE_CONCURRENCY` for BullMQ automation scheduling (see [docs/PHASE_7_IMPLEMENTATION.md](./docs/PHASE_7_IMPLEMENTATION.md)).

3. **Supabase Auth Setup**:
   - In the [Supabase Dashboard](https://supabase.com/dashboard), open **Authentication -> Providers**.
   - Enable **Email** and **Google** sign-in.
   - Populate `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_JWT_SECRET` in `.env`.

4. **PostgreSQL & Prisma Setup (for relational deployment)**:
   ```bash
   npx prisma generate --schema=apps/api/prisma/schema.prisma
   npx prisma migrate deploy --schema=apps/api/prisma/schema.prisma
   ```

---

## Development & Verification Commands

- **Start full-stack server (port 3000)**: `pnpm dev`
- **Build production frontend**: `pnpm build`
- **Typecheck**: `pnpm typecheck`
- **Lint**: `pnpm lint`
- **Run automated unit tests**: `pnpm test`

---

## API Endpoints (Phases 1–5)

| Method | Path | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Public | API health & phase metadata |
| `GET` | `/api/v1/config/status` | Public | Non-secret readiness flags (Supabase, Meta, encryption) |
| `POST` | `/api/v1/users/bootstrap` | Bearer | Idempotently creates `User`, initial `Tenant`, `TenantSlug`, owner `TenantMember`, preferences, and activity |
| `GET` | `/api/v1/users/me` | Bearer | Returns authenticated user profile, tenant, membership, and notification preferences |
| `PATCH` | `/api/v1/users/me` | Bearer | Updates user display name and avatar URL |
| `GET` | `/api/v1/users/me/notifications` | Bearer | Reads user notification preferences |
| `PATCH` | `/api/v1/users/me/notifications` | Bearer | Persists user notification preferences |
| `GET` | `/api/v1/tenants/current` | Bearer + Tenant | Returns authorized workspace details |
| `PATCH` | `/api/v1/tenants/current` | Bearer + Owner/Admin | Updates workspace and business profile details |
| `GET` | `/api/v1/tenants/current/members` | Bearer + Tenant | Returns paginated workspace members and roles |
| `GET` | `/api/v1/dashboard/overview` | Bearer + Tenant | Returns real database counts (`whatsappAccounts`, `activeBots`, `messagesSent`, `messagesReceived`) |
| `GET` | `/api/v1/dashboard/activity` | Bearer + Tenant | Returns paginated tenant activity audit events |
| `GET` | `/api/v1/whatsapp/embedded-signup/config` | Bearer + Tenant | Returns non-secret Meta Embedded Signup v4 public settings |
| `POST` | `/api/v1/whatsapp/embedded-signup/session` | Bearer + Owner/Admin | Creates expiring onboarding session with CSRF & OAuth state protection |
| `POST` | `/api/v1/whatsapp/embedded-signup/callback` | Bearer + Owner/Admin | Exchanges Meta auth code, fetches WABA/phones, subscribes webhooks, encrypts credential |
| `GET` | `/api/v1/whatsapp/embedded-signup/status/:sessionId` | Bearer + Owner/Admin | Checks onboarding session progress/expiry |
| `GET` | `/api/v1/whatsapp/accounts` | Bearer + Tenant | Lists workspace WhatsApp Business Accounts |
| `GET` | `/api/v1/whatsapp/accounts/:accountId` | Bearer + Tenant | Fetches account detail, phone numbers, and recent tenant webhook events |
| `GET` | `/api/v1/whatsapp/accounts/:accountId/phone-numbers` | Bearer + Tenant | Lists phone numbers for an authorized WABA |
| `POST` | `/api/v1/whatsapp/accounts/:accountId/validate` | Bearer + Owner/Admin | Re-validates stored WABA token & phone statuses against Meta Graph API |
| `POST` | `/api/v1/whatsapp/accounts/:accountId/phone-numbers/:phoneNumberId/register` | Bearer + Owner/Admin | Submits 6-digit 2FA PIN to Cloud API `/register` (never persisted or logged) |
| `DELETE` | `/api/v1/whatsapp/accounts/:accountId` | Bearer + Owner/Admin | Disconnects WABA and revokes encrypted vault credential |
| `GET` | `/api/v1/whatsapp/webhook-events` | Bearer + Tenant | Lists paginated webhook events routed to the tenant |
| `GET` | `/api/v1/whatsapp/status` | Bearer + Tenant | Returns live workspace connection & messaging volume summary |
| `GET` | `/api/v1/whatsapp/messaging/status` | Bearer + Tenant | Returns queue backend (`bullmq_redis` vs fallback), active bots, open threads & failed jobs |
| `GET` | `/api/v1/webhooks/meta/whatsapp` | Meta Challenge | Verifies webhook subscription (`hub.mode`, `hub.verify_token`, `hub.challenge`) |
| `POST` | `/api/v1/webhooks/meta/whatsapp` | `X-Hub-Signature-256` | Verifies raw HMAC-SHA256 signature, deduplicates, queues inbound messages & delivery statuses |
| `GET` | `/api/v1/conversations` | Bearer + Tenant | Lists tenant conversations with search, unread, status, and handling mode filters |
| `GET` | `/api/v1/conversations/:conversationId` | Bearer + Tenant | Fetches thread details, contact profile, chronological messages, and 24h service window |
| `PATCH` | `/api/v1/conversations/:conversationId` | Bearer + Tenant | Updates conversation status, handling mode, or clears unread counter |
| `GET` | `/api/v1/conversations/:conversationId/messages` | Bearer + Tenant | Lists messages in a conversation thread |
| `POST` | `/api/v1/conversations/:conversationId/messages` | Bearer + Tenant + Rate Limit | Sends manual `text` or approved `template` reply over WhatsApp Cloud API |
| `POST` | `/api/v1/conversations/:conversationId/handling-mode` | Bearer + Tenant | Switches between `AI_ACTIVE`, `AI_PAUSED`, and `HUMAN_HANDLING` |
| `POST` | `/api/v1/conversations/:conversationId/close` | Bearer + Tenant | Closes a conversation thread |
| `POST` | `/api/v1/conversations/:conversationId/reopen` | Bearer + Tenant | Reopens a closed conversation thread |
| `GET` | `/api/v1/contacts` | Bearer + Tenant | Lists tenant CRM contacts with search, leadStatus, tags, source, optInStatus & sort filters |
| `GET` | `/api/v1/contacts/stats` | Bearer + Tenant | Returns workspace contact summary & lead stage breakdown |
| `POST` | `/api/v1/contacts` | Bearer + Agent+ | Creates CRM contact with phone normalization & custom field validation |
| `POST` | `/api/v1/contacts/import` | Bearer + Manager+ | Previews or executes CSV bulk contact import |
| `GET` | `/api/v1/contacts/import/:jobId` | Bearer + Tenant | Fetches CSV import job status & row results |
| `GET` | `/api/v1/contacts/export` | Bearer + Tenant | Downloads formula-safe CSV export |
| `GET` | `/api/v1/contacts/:contactId` | Bearer + Tenant | Fetches unified CRM profile bundle (`contact`, `notes`, `activities`, `conversations`, `consent`) |
| `PATCH` | `/api/v1/contacts/:contactId` | Bearer + Agent+ | Updates contact CRM fields, owner assignment, tags, custom fields, opt-in status & block state |
| `DELETE` | `/api/v1/contacts/:contactId` | Bearer + Manager+ | Permanently deletes a contact |
| `POST` | `/api/v1/contacts/:contactId/archive` | Bearer + Agent+ | Archives contact without deleting conversations |
| `POST` | `/api/v1/contacts/:contactId/restore` | Bearer + Agent+ | Restores archived contact |
| `POST` | `/api/v1/contacts/:contactId/tags` | Bearer + Agent+ | Assigns tag IDs or tag names |
| `DELETE` | `/api/v1/contacts/:contactId/tags/:tagId` | Bearer + Agent+ | Removes tag from contact |
| `PATCH` | `/api/v1/contacts/:contactId/lead-status` | Bearer + Agent+ | Updates lead stage without altering opt-in/block state |
| `PATCH` | `/api/v1/contacts/:contactId/consent` | Bearer + Agent+ | Updates explicit WhatsApp opt-in / suppression / block state |
| `GET` | `/api/v1/contacts/:contactId/activities` | Bearer + Tenant | Lists chronological CRM activity timeline |
| `GET/POST` | `/api/v1/contacts/:contactId/notes` | Bearer + Agent+ | Lists or adds internal CRM notes |
| `GET/POST/PATCH/DELETE` | `/api/v1/contact-tags` | Bearer + Agent+ | Manages tenant CRM tags & contact counts |
| `GET/POST/PATCH/DELETE` | `/api/v1/contact-custom-fields` | Bearer + Manager+ | Manages typed CRM custom field definitions |
| `GET/PUT` | `/api/v1/contact-pipeline` | Bearer + Manager+ | Reads Kanban pipeline columns & configures stage labels/colors |
| `GET/POST/PATCH/DELETE` | `/api/v1/contact-segments` | Bearer + Agent+ | Manages dynamic `AND`/`OR` audience segments & member previews |
| `GET` | `/api/v1/messaging/usage` | Bearer + Tenant | Returns outbound/inbound/AI/manual/delivery message counters |
| `GET` | `/api/v1/messaging/jobs` | Bearer + Tenant | Lists recent inbound message processing jobs and retry/skip states |
| `GET` | `/api/v1/ai/providers` | Bearer + Tenant | Lists supported AI providers and server configuration readiness (non-secret) |
| `GET` | `/api/v1/ai/models` | Bearer + Tenant | Lists verified available AI models for configured providers only |
| `GET` | `/api/v1/ai/models/:modelId` | Bearer + Tenant | Inspects capabilities & availability for a single AI model |
| `GET` | `/api/v1/ai/usage/summary` | Bearer + Tenant | Returns aggregated tenant token & cost metering across bots |
| `GET` | `/api/v1/ai-bots` | Bearer + Tenant | Lists tenant AI bots with status filters and summary counts |
| `GET` | `/api/v1/ai-bots/available-phones` | Bearer + Tenant | Lists tenant WhatsApp phone numbers with eligibility and active bot conflict info |
| `POST` | `/api/v1/ai-bots` | Bearer + Owner/Admin/Manager | Creates a new AI bot in `draft` status with initialized `AIBotSettings` |
| `GET` | `/api/v1/ai-bots/:botId` | Bearer + Tenant | Fetches bot detail, settings, phone assignments, usage summary & history |
| `PATCH` | `/api/v1/ai-bots/:botId` | Bearer + Owner/Admin/Manager | Updates bot identity, model, system prompt, fallback, or welcome message |
| `DELETE` | `/api/v1/ai-bots/:botId` | Bearer + Owner/Admin/Manager | Archives bot (soft delete), deactivates assignments, preserves usage history |
| `POST` | `/api/v1/ai-bots/:botId/activate` | Bearer + Owner/Admin/Manager | Activates bot after verifying model readiness, phone link & primary conflict rules |
| `POST` | `/api/v1/ai-bots/:botId/pause` | Bearer + Owner/Admin/Manager | Pauses an active bot without losing configuration or assignments |
| `POST` | `/api/v1/ai-bots/:botId/duplicate` | Bearer + Owner/Admin/Manager | Clones bot and settings into a new `draft` without phone assignment |
| `GET` | `/api/v1/ai-bots/:botId/settings` | Bearer + Tenant | Reads `AIBotSettings` |
| `PATCH` | `/api/v1/ai-bots/:botId/settings` | Bearer + Owner/Admin/Manager | Updates language detection, conversation history limit, typing/delay & length limits |
| `GET` | `/api/v1/ai-bots/:botId/assignments` | Bearer + Tenant | Lists WhatsApp phone assignments for the bot |
| `POST` | `/api/v1/ai-bots/:botId/assignments` | Bearer + Owner/Admin/Manager | Assigns a connected tenant WhatsApp phone number (`409 BOT_PHONE_CONFLICT` if active primary taken) |
| `DELETE` | `/api/v1/ai-bots/:botId/assignments/:phoneNumberId` | Bearer + Owner/Admin/Manager | Unassigns a WhatsApp phone number (auto-pauses active bot if last phone removed) |
| `POST` | `/api/v1/ai-bots/:botId/test` | Bearer + Tenant + Rate Limit | Executes Bot Playground Test Mode (`testMode: true`, `sentToWhatsApp: false`) and records `AIBotUsage` |
| `GET` | `/api/v1/ai-bots/:botId/usage` | Bearer + Tenant | Lists per-bot usage summary and recent request records |
| `GET` | `/api/v1/knowledge-bases` | Bearer + Tenant | Lists tenant Knowledge Bases and document summaries |
| `POST` | `/api/v1/knowledge-bases/:kbId/search` | Bearer + Tenant | Semantic RAG vector/keyword search over indexed chunks |
| `GET` | `/api/v1/automations/node-types` | Bearer + Tenant | Lists all 41 automation node descriptors across 7 categories |
| `GET` | `/api/v1/automations/queue-status` | Bearer + Tenant | Reports Redis/BullMQ queue availability (`productionSchedulingActive`) & pending schedule count |
| `GET` | `/api/v1/automations` | Bearer + Tenant | Lists tenant automation workflows & status counts |
| `POST` | `/api/v1/automations` | Bearer + Owner/Admin/Manager | Creates a new draft automation workflow |
| `GET` | `/api/v1/automations/:automationId` | Bearer + Tenant | Fetches workflow detail, published versions, and validation summary |
| `PATCH` | `/api/v1/automations/:automationId` | Bearer + Owner/Admin/Manager | Saves workflow metadata and React Flow canvas graph |
| `DELETE` | `/api/v1/automations/:automationId` | Bearer + Owner/Admin | Soft-archives workflow and deactivates triggers |
| `POST` | `/api/v1/automations/:automationId/duplicate` | Bearer + Owner/Admin/Manager | Duplicates draft workflow |
| `POST` | `/api/v1/automations/:automationId/validate` | Bearer + Tenant | Validates DAG structure, node configs, and tenant resource ownership |
| `POST` | `/api/v1/automations/:automationId/publish` | Bearer + Owner/Admin/Manager | Publishes immutable SHA-256 checksummed `AutomationVersion` |
| `POST` | `/api/v1/automations/:automationId/activate` | Bearer + Owner/Admin/Manager | Validates and activates workflow & syncs `AutomationTrigger` records |
| `POST` | `/api/v1/automations/:automationId/pause` | Bearer + Owner/Admin/Manager | Pauses active workflow & deactivates triggers |
| `GET` | `/api/v1/automations/:automationId/versions` | Bearer + Tenant | Lists published workflow versions |
| `POST` | `/api/v1/automations/:automationId/test` | Bearer + Owner/Admin/Manager + Rate Limit | Runs server-side simulation (`testMode: true`, `sentToWhatsApp: false`) |
| `GET` | `/api/v1/automations/:automationId/executions` | Bearer + Tenant | Lists paginated workflow execution logs |
| `GET` | `/api/v1/automations/:automationId/executions/:executionId` | Bearer + Tenant | Fetches execution detail, node step trace, and pending schedules |
| `POST` | `/api/v1/automations/:automationId/executions/:executionId/cancel` | Bearer + Owner/Admin/Manager | Cancels pending/running/waiting execution and its schedules |

---

## Security Guidelines

- Never commit `.env` or expose `META_APP_SECRET`, `META_WEBHOOK_APP_SECRET`, `META_WEBHOOK_VERIFY_TOKEN`, `CREDENTIAL_ENCRYPTION_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, or AI provider API keys (`GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `OPENROUTER_API_KEY`) to browser code or logs.
- Never trust client-supplied `tenantId` headers without verifying `TenantMember` ownership on the server.
- Customer WhatsApp tokens and vault credentials are encrypted with AES-256-GCM (`apps/api/src/utils/crypto.ts`) and never returned in API responses or logs.
- 6-digit Cloud API registration PINs are transient and never saved to the database or written to application logs.


