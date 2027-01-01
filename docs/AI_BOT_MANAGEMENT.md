# AI Bot Management Guide

This guide explains how workspace owners, admins, and managers configure and test multi-tenant AI bots in **RelayDesk** (`/dashboard/ai-bots`).

---

## 1. Bot Lifecycle States

| Status | Meaning | Eligible for Live Inbound Routing? |
| :--- | :--- | :--- |
| **Draft** (`draft`) | Newly created or duplicated bot under configuration. | No — can be tested in Playground. |
| **Active** (`active`) | Validated bot with a connected WhatsApp phone assignment and configured AI provider. | Yes (Foundation pipeline ready). |
| **Paused** (`paused`) | Temporarily disabled without losing prompt, settings, or phone links. | No — frees the phone slot so another bot can activate if needed. |
| **Archived** (`archived`) | Soft-deleted bot (`DELETE /api/v1/ai-bots/:botId`). All active phone links are deactivated while `AIBotUsage` records are preserved. | No. |

---

## 2. Creating & Configuring an AI Bot

Navigate to **Dashboard -> AI Bots -> Create AI Bot** (`/dashboard/ai-bots/new`):

1. **Identity**: Choose a display name, optional description, and bot role (`Customer Support`, `Sales Assistant`, `Lead Generation`, `Appointment Assistant`, `General Assistant`, or `Custom`).
2. **AI Provider & Model**: Pick from providers configured on the server (`GET /api/v1/ai/providers`). Only verified available models are selectable (`GET /api/v1/ai/models`).
3. **WhatsApp Phone Number (Optional on creation)**: Assign an eligible connected phone number from your workspace (`/api/v1/ai-bots/available-phones`), or leave unassigned while drafting.
4. **System Prompt & Messages**: Enter a minimum 10-character system prompt (up to 12,000 chars), plus welcome and fallback messages.

New bots always start in **`draft`** status.

---

## 3. Bot Workspace Editor Tabs (`/dashboard/ai-bots/:botId`)

- **Identity & WhatsApp Phone**: Update name, role, provider/model, temperature (where supported), max output tokens, and assign/unassign connected tenant WhatsApp phone numbers.
- **System Prompt Editor**: Dedicated large monospace editor with live character count, reset-to-template option, and editable fallback/welcome guidance.
- **Bot Settings (`AIBotSettings`)**:
  - Response language & automatic customer language detection (`detectUserLanguage`).
  - Conversation memory toggle & bounded history turns (`1`–`50`, default `10`).
  - Response delay (`0`–`30` seconds) and typing indicator toggle.
  - Welcome message & fallback message enablement toggles.
  - Maximum WhatsApp response length (`50`–`4096` characters).
- **Playground Test Mode**: Send test messages with multi-turn local history directly against the real configured AI provider. Each run displays latency, token consumption, estimated cost, and a clear indicator confirming `Test Mode (Not sent to WhatsApp)`.
- **Usage & Tokens**: Inspect per-bot request counts, success/failure totals, input/output tokens, estimated USD cost, and recent usage records.

---

## 4. WhatsApp Phone Assignment & Activation Rules

1. **Tenant Ownership**: You can only assign WhatsApp phone numbers belonging to your own workspace whose parent WhatsApp Business Account is connected (`connected` or `action_required`, not `disconnected` or `expired`).
2. **Activation Requirements**:
   - At least one active WhatsApp phone number must be assigned (`409 BOT_PHONE_REQUIRED` otherwise).
   - System prompt must be at least 10 characters.
   - Selected AI provider & model must be configured on the server (`503 AI_PROVIDER_NOT_CONFIGURED` otherwise).
3. **One Active Primary Bot Per Phone Number**: Two bots cannot be `active` simultaneously as primary on the same WhatsApp phone number (`409 BOT_PHONE_CONFLICT`). Pause the currently active bot or unassign the number before activating another bot on that line.
4. **Auto-Pause on Unassign**: Unassigning the last remaining phone number from an `active` bot automatically transitions the bot to `paused`.
