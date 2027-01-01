# Phase 4 Implementation — Multi-Tenant AI Bot Management System

## 1. Architecture Overview

Phase 4 adds a strictly multi-tenant AI Bot Management system and provider-independent AI response foundation on top of Phases 1–3:

- **Tenant Ownership & Isolation**: Every AI bot, behavioral settings record, phone assignment, token usage entry, conversation, and message is scoped under `tenants/{tenantId}/...` in Cloud Firestore (and indexed by `tenantId` in PostgreSQL/Prisma). Server middleware verifies both Firebase ID tokens and `TenantMember` ownership before any bot operation.
- **Role-Based Access Control (RBAC)**: Creating, editing, duplicating, assigning phones, activating, pausing, and archiving AI bots requires `owner`, `admin`, or `manager` role. `agent` members retain read-only visibility and Playground testing access.
- **Single-Active-Primary-Bot-Per-Phone Rule**: Only one `active` bot may hold `isPrimary: true` on a given WhatsApp Business phone number at any time (`409 BOT_PHONE_CONFLICT`). Disconnected or expired WhatsApp phone numbers are blocked from assignment (`409 WHATSAPP_PHONE_DISCONNECTED`), and activating a bot without at least one eligible phone assignment is rejected (`409 BOT_PHONE_REQUIRED`).
- **Phase 4 / Phase 5 Boundary**: Phase 4 provides the full `AIResponseService.prepareInboundWhatsAppResponse` pipeline and reserves `OutboundWhatsAppAdapter` for Phase 5. Both Playground tests and inbound response preparation explicitly return `sentToWhatsApp: false` so no unrequested outbound WhatsApp messages are dispatched yet.

---

## 2. Database Schema Updates

### Prisma / PostgreSQL (`apps/api/prisma/schema.prisma` & `202612170004_phase4_ai_bots`)

| Model | Purpose |
| :--- | :--- |
| `AIProviderConfiguration` | Platform-level encrypted AI provider configuration (`AES-256-GCM` ciphertext/IV/authTag, baseUrl, defaultModelId, status). |
| `AIBot` | Tenant-scoped AI bot identity (`name`, `description`, `status`, `botType`, `systemPrompt`, `language`, `personality`, `provider`, `modelId`, `temperature`, `maxOutputTokens`, `welcomeMessage`, `fallbackMessage`, `responseEnabled`). |
| `AIBotPhoneAssignment` | Links a tenant bot to a verified `WhatsAppPhoneNumber` with `isPrimary` and `status` (`active` / `inactive`). |
| `AIBotSettings` | 1:1 behavioral configuration per bot (`responseLanguage`, `detectUserLanguage`, `useConversationHistory`, `conversationHistoryLimit`, `responseDelaySeconds`, `typingIndicatorEnabled`, `welcomeMessageEnabled`, `fallbackEnabled`, `maximumResponseLength`). |
| `AIBotUsage` | Immutable per-request telemetry (`provider`, `modelId`, `inputTokens`, `outputTokens`, `estimatedCost`, `status`, `createdAt`). Preserved even when a bot is archived. |
| `Conversation` | Tenant + Bot + WhatsApp Phone + Customer Contact conversation thread foundation. |
| `ConversationMessage` | Ordered inbound/outbound/system turn log with model & token accounting. |

### Firestore Blueprint & Security Rules (`firebase-blueprint.json`, `firestore.rules`)

- Tenant-scoped subcollections: `ai_bots`, `ai_bot_settings`, `ai_bot_assignments`, `ai_bot_usage`, `conversations`, `conversation_messages`.
- Platform vault collection `/ai_provider_configs/{providerId}` locked down with `allow read, write: if false;` so browser clients can never inspect or tamper with server AI provider credentials.
- `isTenantBotManager(tenantId)` enforces `owner | admin | manager` for bot configuration mutations while preventing client modification of immutable usage logs.

---

## 3. Provider-Independent AI Adapter Layer

Located in `apps/api/src/modules/ai/`:

- `providers/ai-provider.interface.ts`: Defines `AIProviderAdapter`, normalized `AIGenerateParams` / `AIGenerateResult`, `AIProviderError`, and `sanitizeProviderErrorMessage` (scrubs `sk-*` and `AIza*` keys from error strings).
- `providers/gemini.provider.ts`: Uses official `@google/genai` SDK via `ai.interactions.create`, passes `User-Agent: 'aistudio-build'`, sets `store: false`, and omits `temperature` for `gemini-4-*` models.
- `providers/openai.provider.ts`: OpenAI `/chat/completions` HTTP adapter with configurable base URL.
- `providers/anthropic.provider.ts`: Anthropic `/messages` HTTP adapter with `anthropic-version: 2023-06-01`.
- `providers/openrouter.provider.ts`: OpenRouter `/chat/completions` adapter.
- `services/model-registry.service.ts`: Catalog of supported models (`gemini-4-hydrogen`, `gemini-3.5-flash-lite`, `gpt-4o-mini`, `gpt-4.1-mini`, `gpt-4o`, `claude-3-5-haiku-latest`, `claude-3-7-sonnet-latest`, OpenRouter models). Returns **only** models belonging to providers that have a valid server API key configured—never fabricating model availability.
- `services/ai-response.service.ts`:
  - `buildPromptContext`: Compiles business workspace name, bot role, personality tone, language rule, WhatsApp length constraint, and fallback policy around the tenant's custom `systemPrompt`.
  - `enforceDailyTokenQuota`: Enforces `AI_DAILY_TOKEN_LIMIT_PER_TENANT`.
  - `runPlaygroundTest`: Runs live inference for configured providers, records `AIBotUsage` (both `success` and `error`), and returns `{ testMode: true, sentToWhatsApp: false }`.
  - `prepareInboundWhatsAppResponse`: Resolves active primary bot for a phone number, loads bounded conversation history via `ConversationContextService`, runs inference, persists turns, and leaves `sentToWhatsApp: false` for Phase 5 delivery.

---

## 4. API Endpoints

### AI Provider & Usage Endpoints (`/api/v1/ai`)

- `GET /api/v1/ai/providers` — Non-secret readiness status for `gemini`, `openai`, `anthropic`, `openrouter`.
- `GET /api/v1/ai/models?provider=...` — Available verified models for configured providers.
- `GET /api/v1/ai/models/:modelId` — Single model capability & status lookup.
- `GET /api/v1/ai/usage/summary` — Tenant-wide (or `?botId=`) aggregated token & cost summary.

### AI Bot Management Endpoints (`/api/v1/ai-bots`)

- `GET /api/v1/ai-bots` — List workspace bots (`?status=&search=`) plus lifecycle counts.
- `GET /api/v1/ai-bots/available-phones` — Tenant WhatsApp phone numbers annotated with eligibility and current active bot ownership.
- `POST /api/v1/ai-bots` — Create bot in `draft` status (`owner | admin | manager`).
- `GET /api/v1/ai-bots/:botId` — Retrieve bot, `AIBotSettings`, phone assignments, and recent `AIBotUsage`.
- `PATCH /api/v1/ai-bots/:botId` — Update identity, model, prompt, personality, temperature, or messages.
- `DELETE /api/v1/ai-bots/:botId` — Archive bot (`status: 'archived'`), deactivate phone assignments, preserve usage history.
- `POST /api/v1/ai-bots/:botId/activate` — Validate provider readiness, connected phone assignment, and primary phone uniqueness, then set `status: 'active'`.
- `POST /api/v1/ai-bots/:botId/pause` — Pause active bot without dropping assignments.
- `POST /api/v1/ai-bots/:botId/duplicate` — Clone bot and settings into a new unassigned `draft`.
- `GET / PATCH /api/v1/ai-bots/:botId/settings` — Read or update `AIBotSettings`.
- `GET / POST / DELETE /api/v1/ai-bots/:botId/assignments` — Manage bot-to-WhatsApp-phone assignments.
- `POST /api/v1/ai-bots/:botId/test` — Rate-limited Bot Playground test endpoint.
- `GET /api/v1/ai-bots/:botId/usage` — Retrieve per-bot usage summary and history.
