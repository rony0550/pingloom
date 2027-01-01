# Webhook Processing & Delivery Status Lifecycle

## Security & Deduplication

1. **Challenge Verification (`GET /api/v1/webhooks/meta/whatsapp`)**:
   - Validates `hub.mode === 'subscribe'` and timing-safe match against `META_WEBHOOK_VERIFY_TOKEN`, returning `hub.challenge` as `text/plain`.

2. **HMAC-SHA256 Verification (`POST /api/v1/webhooks/meta/whatsapp`)**:
   - Express captures `req.rawBody` before JSON parsing.
   - Computes `sha256` HMAC using `META_WEBHOOK_APP_SECRET` and checks `x-hub-signature-256` via `crypto.timingSafeEqual`.
   - Invalid or missing signatures are rejected with HTTP `401 INVALID_WEBHOOK_SIGNATURE`.

3. **Event Idempotency**:
   - Inbound message events use deterministic ID `msg:{wamid}`.
   - Status callback events use `status:{wamid}:{status}:{timestamp}`.
   - `MessageProcessingJob` additionally enforces per `(tenantId, metaMessageId)` idempotency so retried or duplicate Meta deliveries never double-send replies.

---

## Supported Inbound Message Types

| Meta `type` | Persistence Type | AI Auto-Reply Behavior |
| :--- | :--- | :--- |
| `text` | `text` | Processed by active AI bot |
| `interactive` | `interactive` | Button/list title extracted & processed by AI bot |
| `button` | `button` | Quick-reply text extracted & processed by AI bot |
| `image`, `video`, `audio`, `document` | `image`/`video`/`audio`/`document` | Persisted with caption/filename summary; AI text reply skipped (`UNSUPPORTED_MEDIA_AUTO_REPLY`) |
| `location`, `contacts` | `location`/`contacts` | Persisted cleanly; AI text reply skipped |
| Any unrecognized type | `unsupported` | Persisted safely as `[Unsupported WhatsApp message type: ...]`; never crashes worker |

---

## Monotonic Delivery Status Transitions

Meta webhook `statuses[]` callbacks advance outbound message state monotonically:

- Progression rank: `PENDING (1) -> SENT (2) -> DELIVERED (3) -> READ (4)`.
- Delayed out-of-order `sent` or `delivered` callbacks arriving after `read` **never** overwrite `READ`.
- `FAILED` (`0`) updates messages that are `PENDING` or `SENT`, and never overwrites `DELIVERED` or `READ`.
- Delivery status webhooks **never** refresh `lastInboundMessageAt` or `serviceWindowExpiresAt`.
