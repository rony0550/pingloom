# WhatsApp Messaging Policy & 24-Hour Customer Service Window

## 1. 24-Hour Customer Service Window

Per Meta WhatsApp Cloud API rules:
- When a customer sends an **inbound message**, RelayDesk sets:
  - `conversation.lastInboundMessageAt = inboundMessageTimestamp`
  - `conversation.serviceWindowExpiresAt = inboundMessageTimestamp + 24 hours`
- Delivery receipts (`SENT`, `DELIVERED`, `READ`), failed status events, and outbound agent/bot messages **do not** extend the 24-hour window.
- **Free-form text messages** (`POST /api/v1/conversations/:id/messages` with `type: 'text'`) are allowed only while `serviceWindowExpiresAt > now`.
- Once expired, free-form text sends return HTTP `409` with error code `META_TEMPLATE_REQUIRED`.
- **Approved template messages** (`type: 'template'`) are permitted outside the 24-hour window so agents can re-engage customers compliantly.

---

## 2. Contact Opt-In & Blocklist Controls

- Contacts have `optInStatus` (`opted_in`, `unknown`, `opted_out`) and `blockedAt` (`timestamp | null`).
- If `contact.blockedAt !== null`:
  - Automated AI replies are skipped (`CONTACT_BLOCKED`).
  - Manual text and template sends are blocked (`403 CONTACT_BLOCKED`).
- If `contact.optInStatus === 'opted_out'`:
  - Automated AI replies are skipped (`CONTACT_OPTED_OUT`).
  - Manual text and template sends are blocked (`403 CONTACT_OPTED_OUT`).

---

## 3. Conversation Handling Modes

| Mode | Behavior |
| :--- | :--- |
| `AI_ACTIVE` | Active primary AI bot automatically replies to supported inbound customer messages. |
| `AI_PAUSED` | Inbound messages are saved and unread counters increment, but AI auto-reply is paused. |
| `HUMAN_HANDLING` | Human agent takeover mode; AI auto-replies remain disabled until switched back to `AI_ACTIVE`. |
