# WhatsApp Messaging Engine

## End-to-End Message Pipeline

1. **Webhook Verification & Fast ACK**:
   - Meta calls `POST /api/v1/webhooks/meta/whatsapp` with `X-Hub-Signature-256`.
   - Signature is verified against `req.rawBody` using `META_WEBHOOK_APP_SECRET`.
   - Valid `whatsapp_business_account` payloads are recorded in `WebhookEvent` with deterministic deduplication IDs (`msg:{metaMessageId}` and `status:{metaMessageId}:{status}:{timestamp}`).
   - Events are queued asynchronously and the endpoint returns HTTP `200` immediately.

2. **Tenant, Credential & Bot Resolution**:
   - `WhatsAppTenantResolverService` matches `phone_number_id` (and `wabaId` fallback) to a connected `Tenant`, `WhatsAppAccount`, and verified `WhatsAppPhoneNumber`.
   - The tenant's encrypted Meta access token is decrypted in memory via `decryptCredential(..., CREDENTIAL_ENCRYPTION_KEY)` strictly within the resolved tenant boundary.
   - `resolveActiveBotForPhoneNumber` resolves the primary active `AIBot` (`status === 'active'`, `responseEnabled === true`) and `AIBotSettings`.
   - If no active bot is assigned (`NO_ACTIVE_BOT_FOR_PHONE`) or the bot is paused/disabled, the inbound message and contact are still saved to the inbox and the job finishes cleanly as `SKIPPED` (`NO_ACTIVE_BOT_POLICY`: `ignore` or `disabled`).

3. **Human Takeover & Rate Limiting**:
   - If `conversation.handlingMode` is `HUMAN_HANDLING` or `AI_PAUSED`, automated AI replies are skipped (`HANDLING_MODE_*`).
   - Per-conversation AI generation is bounded by `CONVERSATION_AI_RATE_LIMIT_MAX_PER_MINUTE` (default `12/min`) and daily tenant token quota (`AI_DAILY_TOKEN_LIMIT_PER_TENANT`).

4. **AI Generation & Fallback**:
   - `AIResponseService.generateWhatsAppReply` loads prior conversation turns (excluding the current inbound turn to prevent duplication), invokes optional `KnowledgeBaseContextProvider` hooks (Phase 6+ ready), and enforces `AI_GENERATION_TIMEOUT_MS` (default `25000ms`).
   - Transient retryable AI failures trigger worker retries (up to 3 attempts). On the final attempt, if `settings.fallbackEnabled` and `bot.fallbackMessage` are set, the fallback reply is sent safely.

5. **Official Meta Cloud API Dispatch**:
   - Outbound `ConversationMessage` (`deliveryStatus: 'PENDING'`) and `OutboundMessageAttempt` (`PENDING`) are persisted before calling `https://graph.facebook.com/{META_GRAPH_API_VERSION}/{phone_number_id}/messages`.
   - Duplicate outbound replies to the same `inReplyToMetaMessageId` are blocked.
   - On success, `metaMessageId` and `deliveryStatus: 'SENT'` are recorded; on failure, `deliveryStatus: 'FAILED'` and normalized `failureCode` are stored without leaking bearer tokens.

---

## Queue Architecture (BullMQ / Redis vs Fallback)

| Mode | Condition | Behavior |
| :--- | :--- | :--- |
| **BullMQ + Redis** | `REDIS_URL` set (`NODE_ENV !== 'test'`) | Persistent `whatsapp-inbound` and `whatsapp-status` queues with exponential backoff (`3` attempts) and configurable worker concurrency (`WHATSAPP_QUEUE_CONCURRENCY`). |
| **In-Process Async Fallback** | `REDIS_URL` empty/unset | Non-blocking `setImmediate` asynchronous dispatch with tracked promise lifecycle, retry loop for transient errors, and `waitForIdle()` drain support. |

Check active queue mode per tenant via `GET /api/v1/whatsapp/messaging/status`.
