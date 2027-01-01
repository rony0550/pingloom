# Phase 5 — WhatsApp Messaging Engine & Live AI Auto-Reply

## Overview

Phase 5 connects the Phase 3 Meta WhatsApp Embedded Signup v4 integration (encrypted tenant credentials, WABAs, phone numbers, and verified webhook ingestion) with the Phase 4 Multi-Tenant AI Bot System to power end-to-end inbound message handling, live AI auto-replies, manual agent replies, and delivery status tracking.

---

## Architecture Summary

### 1. Data & Persistence Models (`apps/api/prisma/schema.prisma`, `firebase-blueprint.json`, `firestore.rules`)
- **Contacts (`Contact`)**: Tenant-isolated customer records (`phoneNumber`, `waId`, `profileName`, `displayName`, `optInStatus`, `lastSeenAt`, `blockedAt`, `notes`) with unique constraint `(tenantId, phoneNumber)`.
- **Conversations (`Conversation`)**: Extended with `botId`, `contactId`, `handlingMode` (`AI_ACTIVE`, `AI_PAUSED`, `HUMAN_HANDLING`), `unreadCount`, `lastInboundMessageAt`, `serviceWindowExpiresAt`, `lastMessagePreview`.
- **Conversation Messages (`ConversationMessage`)**: Extended with `metaMessageId`, `rawMetadata`, `deliveryStatus` (`PENDING`, `SENT`, `DELIVERED`, `READ`, `FAILED`), `sentAt`, `deliveredAt`, `readAt`, `failedAt`, `failureCode`.
- **Message Processing Jobs (`MessageProcessingJob`)**: Tracks webhook-to-reply idempotency, attempt counts, and terminal outcomes (`RECEIVED`, `QUEUED`, `PROCESSING`, `AI_GENERATING`, `SENDING`, `SENT`, `DELIVERED`, `READ`, `FAILED`, `SKIPPED`).
- **Outbound Message Attempts (`OutboundMessageAttempt`)**: Audit trail per Meta Graph API send attempt without ever storing tokens or sensitive payload data.

### 2. Modular Backend Services (`apps/api/src/modules/whatsapp/`)
- `clients/whatsapp-cloud-api.client.ts`: Official Meta Graph API `POST /{graphVersion}/{phone_number_id}/messages` transport with `AbortController` timeout (`WHATSAPP_SEND_TIMEOUT_MS`) and typed Meta error code mapping (`190` -> `META_AUTH_ERROR`, `130429` -> `META_RATE_LIMIT`, `131047` -> `META_TEMPLATE_REQUIRED`, `131026` -> `META_INVALID_RECIPIENT`).
- `services/whatsapp-tenant-resolver.service.ts`: Maps `(wabaId, phoneNumberId)` -> verified tenant & connected account -> AES-256-GCM decrypted tenant token -> active primary AI bot & `AIBotSettings`.
- `services/whatsapp-contact.service.ts`: Upserts customer contacts from Meta webhook `contacts[]` metadata without overwriting manual display names.
- `services/whatsapp-conversation.service.ts`: Finds or creates open threads and refreshes the 24-hour customer service window strictly on inbound customer messages.
- `services/whatsapp-policy.service.ts`: Pure policy validator enforcing contact blocklist/opt-out rules and the 24-hour service window / approved template requirement.
- `services/whatsapp-message.service.ts`: Orchestrates idempotent inbound AI auto-reply (respecting `handlingMode`, bot state, per-conversation flood rate limits, AI timeouts, fallback replies, and media safeguards) and policy-checked manual sends.
- `services/whatsapp-delivery.service.ts`: Monotonically processes `SENT -> DELIVERED -> READ` / `FAILED` status callbacks without regressing status or extending customer service windows.
- `services/whatsapp-queue.service.ts`: BullMQ + `ioredis` queues (`whatsapp-inbound`, `whatsapp-status`) with exponential backoff when `REDIS_URL` is configured, and tracked asynchronous in-process fallback when `REDIS_URL` is unset.
- `services/whatsapp-webhook.service.ts`: Parses inbound Meta messages (`text`, `interactive`, `button`, media attachments, `location`, `contacts`, `unsupported`) and `statuses` callbacks, deduplicates via `WebhookEvent`, and enqueues background jobs so `POST /api/v1/webhooks/meta/whatsapp` responds with HTTP `200` fast.

### 3. API Endpoints
- `GET /api/v1/conversations`
- `GET /api/v1/conversations/:conversationId`
- `PATCH /api/v1/conversations/:conversationId`
- `GET /api/v1/conversations/:conversationId/messages`
- `POST /api/v1/conversations/:conversationId/messages`
- `POST /api/v1/conversations/:conversationId/handling-mode`
- `POST /api/v1/conversations/:conversationId/close`
- `POST /api/v1/conversations/:conversationId/reopen`
- `GET /api/v1/contacts`
- `GET /api/v1/contacts/:contactId`
- `PATCH /api/v1/contacts/:contactId`
- `GET /api/v1/whatsapp/messaging/status`
- `GET /api/v1/messaging/usage`
- `GET /api/v1/messaging/jobs`

### 4. Frontend Inbox & Contacts UI
- **Conversations (`/dashboard/conversations`)**: Responsive 3-column WhatsApp inbox with filters, unread counters, chronological message thread, delivery status ticks, live 24-hour service window timer, template composer fallback, handling-mode switcher (`AI Active`, `AI Paused`, `Human`), and contact/bot context drawer.
- **Contacts (`/dashboard/contacts`)**: Searchable contact list with opt-in filtering, block/unblock toggles, and display name/notes management.
