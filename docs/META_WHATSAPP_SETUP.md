# Meta WhatsApp Business Platform Setup Guide (Embedded Signup v4)

This guide explains how platform administrators configure **one central Meta Developer App** so thousands of independent RelayDesk workspaces can authorize their own WhatsApp Business Accounts (WABAs) via **Embedded Signup v4**.

> **Important Production & Compliance Distinction**
> - **Development / Test Mode**: You can test Embedded Signup v4, token exchange, and webhook verification immediately with Meta App Administrators/Developers/Testers and Meta test WhatsApp numbers.
> - **Production Multi-Tenant Customer Onboarding**: Onboarding arbitrary external businesses requires passing Meta **Business Verification**, **Tech Provider onboarding** (if onboarding third-party client WABAs), and **App Review** for **Advanced Access**. Approval is solely controlled by Meta and is not guaranteed by code configuration alone.

---

## 1. Create a Meta Developer Account

1. Sign in at [developers.facebook.com](https://developers.facebook.com/) with an active Meta account.
2. Complete two-factor authentication (2FA) and register as a Meta Developer.
3. Link a verified Meta Business Portfolio (Business Manager) under **Business Settings** so your app can later undergo Business Verification and Tech Provider onboarding.

## 2. Create the Central Meta Developer App

1. Open **My Apps -> Create App**.
2. Choose **Other** or **Business** app type (or select the **Connect with customers through WhatsApp** use case directly depending on the current Meta App Dashboard wizard).
3. Enter your SaaS app name (e.g., `RelayDesk`), contact email, and link your SaaS **Business Portfolio**.

## 3. Add WhatsApp Business Platform & Facebook Login for Business

1. Inside your Meta App Dashboard, add the **WhatsApp** product / use case.
2. Ensure **Facebook Login for Business** is added under **Products** (Embedded Signup v4 requires a Facebook Login for Business Configuration).
3. Under **App Settings -> Basic**, configure:
   - **Privacy Policy URL** and **Terms of Service URL**
   - **App Domains** (e.g., `localhost` for local testing and your production HTTPS domain)

## 4. Configure Embedded Signup v4 (`META_CONFIG_ID`)

Embedded Signup v2/v3 is deprecated; RelayDesk uses **Embedded Signup v4** (`extras.sessionInfoVersion: '3'`, `extras.version: 'v4'`, `response_type: 'code'`).

1. Open **Facebook Login for Business -> Configurations -> Create from template** (or **Create Configuration**).
2. Select the **WhatsApp Embedded Signup** template (or **WhatsApp Cloud API + Coexistence** if supporting existing WhatsApp Business App numbers).
3. Ensure **Login variation** is set for Embedded Signup (`WhatsApp Embedded Signup`) and **Access Token** uses **Authorization Code** (`response_type=code` compatibility).
4. Grant the required permissions in the configuration:
   - `whatsapp_business_management`
   - `whatsapp_business_messaging`
   - `business_management` (when managing portfolio-owned WABAs)
5. Under **Facebook Login for Business -> Settings**, add your allowed HTTPS origin and callback/redirect domains:
   - `https://<your-app-domain>/dashboard/whatsapp-accounts`
   - `https://ais-dev-kim4gcjr4hq43vrg2ollrk-812054076576.asia-southeast1.run.app/dashboard/whatsapp-accounts` (for AI Studio preview)
   - `http://localhost:3000/dashboard/whatsapp-accounts` (if allowed by Meta for local testing; Meta requires HTTPS for production origins)
6. Save the configuration and copy the **Configuration ID** (`META_CONFIG_ID`).

## 5. Gather Your Central Meta Credentials

Locate and set these environment variables on the backend server only (never expose secrets to `VITE_*` browser variables):

| Environment Variable | Where to Find It | Visibility |
| :--- | :--- | :--- |
| `META_APP_ID` | App Dashboard -> App Settings -> Basic -> **App ID** | Safe to share via `/api/v1/whatsapp/embedded-signup/config` |
| `META_APP_SECRET` | App Dashboard -> App Settings -> Basic -> **App Secret** | **Server secret only** (used for OAuth `code` exchange) |
| `META_CONFIG_ID` | Facebook Login for Business -> Configurations -> **Config ID** | Safe to share via `/api/v1/whatsapp/embedded-signup/config` |
| `META_GRAPH_API_VERSION` | Default `v21.0` (or newer Meta Graph API release) | Public config |
| `META_REDIRECT_URI` | Optional; omit or leave empty for JS SDK `FB.login` popup flow, or set if using redirect URI matching | Public config |
| `META_WEBHOOK_VERIFY_TOKEN` | Random high-entropy string you generate (e.g. 32+ chars) and paste into Meta Webhook setup | **Server secret only** |
| `META_WEBHOOK_APP_SECRET` | Usually identical to `META_APP_SECRET`; used to verify `X-Hub-Signature-256` HMAC signatures | **Server secret only** |
| `CREDENTIAL_ENCRYPTION_KEY` | 64 hex chars (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) | **Server secret only** (encrypts tenant tokens with AES-256-GCM) |

## 6. Configure the Central Webhook Endpoint

RelayDesk routes all incoming Meta webhook deliveries through a single central webhook route and resolves the target tenant by verified `wabaId` / `phoneNumberId`.

1. Open **WhatsApp -> Configuration -> Webhook** in the Meta App Dashboard.
2. Click **Edit** and set:
   - **Callback URL**: `https://<your-public-https-domain>/api/v1/webhooks/meta/whatsapp`
   - **Verify Token**: the exact `META_WEBHOOK_VERIFY_TOKEN` stored in your server environment
3. Click **Verify and Save** (Meta sends a `GET` request with `hub.mode=subscribe`, `hub.verify_token`, and `hub.challenge`, which RelayDesk verifies in constant time).
4. Subscribe to webhook fields:
   - `messages` (inbound customer messages and delivery status updates)
   - `account_update` (WABA review / ban / verification status changes)
   - `phone_number_name_update` (display name approval events)
   - `phone_number_quality_update` (quality rating shifts)
   - `message_template_status_update` (template approval/rejection events)
   - `security` / `account_alerts` (optional diagnostic alerts)

> Note: RelayDesk automatically calls `POST /{wabaId}/subscribed_apps` during Embedded Signup completion so each newly connected tenant WABA delivers webhooks to your central app webhook URL.

## 7. Permissions, App Review, Advanced Access & Tech Provider Status

| Requirement | Purpose |
| :--- | :--- |
| `whatsapp_business_management` | Read WABAs, read phone numbers, register Cloud API phone numbers, manage app webhook subscriptions |
| `whatsapp_business_messaging` | Required for Cloud API phone registration and messaging eligibility (messaging pipelines are reserved for Phase 4+) |
| `business_management` | Resolve Business Portfolio metadata when customers create or select WABAs |
| **App Review & Advanced Access** | Standard Access works only for app team members and test assets. Submit screencasts and step-by-step instructions in **App Review -> Permissions and Features** to obtain Advanced Access for external businesses. |
| **Meta Business Verification** | Required on your SaaS Business Portfolio before Meta grants Advanced Access or Live Mode for Tech Providers. |
| **Tech Provider Onboarding** | Complete Meta's Tech Provider verification inside App Dashboard -> WhatsApp -> Onboarding if onboarding independent customer businesses at scale. |

## 8. Production Readiness Checklist

- [ ] App switched from **Development Mode** to **Live Mode** only after Business Verification and App Review succeed.
- [ ] HTTPS enforced everywhere (Meta Embedded Signup SDK and Webhooks require HTTPS endpoints).
- [ ] `META_APP_SECRET`, `META_WEBHOOK_APP_SECRET`, `META_WEBHOOK_VERIFY_TOKEN`, and `CREDENTIAL_ENCRYPTION_KEY` stored strictly in server secrets/secret manager—never committed to Git or prefixed with `VITE_`.
- [ ] Central webhook URL verified (`GET /api/v1/webhooks/meta/whatsapp`) and `X-Hub-Signature-256` verification confirmed (`POST`).
- [ ] Encrypted credential key rotation policy documented (`encryptionKeyVersion`).
- [ ] Customer-facing phone registration tested with a 6-digit two-step verification PIN.
