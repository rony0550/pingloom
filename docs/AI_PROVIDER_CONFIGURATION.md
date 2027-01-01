# AI Provider Configuration Guide

RelayDesk separates **platform-level AI provider credentials** from tenant workspaces so business customers can create and test bots without exposing API keys in browser code.

---

## 1. Supported AI Providers & Environment Variables

Add one or more provider API keys to your backend `.env` file (or production secret manager):

| Provider | Required Environment Variable | Optional Base URL Variable | Verified Models Registered |
| :--- | :--- | :--- | :--- |
| **Google Gemini** | `GEMINI_API_KEY` | `GEMINI_BASE_URL` | `gemini-4-hydrogen`, `gemini-3.5-flash-lite` |
| **OpenAI** | `OPENAI_API_KEY` | `OPENAI_BASE_URL` (default `https://api.openai.com/v1`) | `gpt-4o-mini`, `gpt-4.1-mini`, `gpt-4o` |
| **Anthropic Claude** | `ANTHROPIC_API_KEY` | `ANTHROPIC_BASE_URL` (default `https://api.anthropic.com/v1`) | `claude-3-5-haiku-latest`, `claude-3-7-sonnet-latest` |
| **OpenRouter** | `OPENROUTER_API_KEY` | `OPENROUTER_BASE_URL` (default `https://openrouter.ai/api/v1`) | `openai/gpt-4o-mini`, `anthropic/claude-3.5-sonnet`, `google/gemini-2.5-flash` |

### Rate Limits & Tenant Quotas

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `AI_RATE_LIMIT_MAX_PER_MINUTE` | `20` | Per-IP/user limit on `POST /api/v1/ai-bots/:botId/test` requests per minute |
| `AI_DAILY_TOKEN_LIMIT_PER_TENANT` | `250000` | Daily input + output token cap per workspace before returning `429 AI_DAILY_QUOTA_EXCEEDED` |

---

## 2. How Model Availability Works

1. `AIProviderService` inspects server environment variables (and any AES-256-GCM encrypted vault overrides stored via `setVaultProviderConfig`). Placeholder values (such as `MY_GEMINI_API_KEY` or strings shorter than 8 characters) are rejected as unconfigured.
2. `ModelRegistryService.getProviders()` reports `configured: true | false` and `missingConfigReason` **without returning API keys or masked key fragments**.
3. `ModelRegistryService.getAvailableModels()` returns models **only** for providers marked `configured: true`. When no provider key is set, `GET /api/v1/ai/models` returns `[]` and the dashboard prompts an administrator to configure server keys rather than simulating AI responses.

---

## 3. Model-Specific Runtime Notes

- **Gemini 4 Hydrogen (`gemini-4-hydrogen`)**: Executed through `@google/genai` Interactions API (`ai.interactions.create`) with `store: false` and `User-Agent: aistudio-build`. Temperature is intentionally omitted for `gemini-4-*` models (`supportsTemperature: false`), and the UI automatically disables temperature input when selected.
- **Gemini 3.5 Flash Lite / OpenAI / Anthropic / OpenRouter**: Respects the bot's configured `temperature` (clamped to model bounds) and `maxOutputTokens`.

---

## 4. Security & Logging Guarantees

- **No Client-Side Keys**: Never prefix AI keys with `VITE_` or `NEXT_PUBLIC_`. Browser routes only receive non-secret provider readiness summaries.
- **Encrypted Vault Ready**: `AIProviderService` encrypts dynamic provider keys with AES-256-GCM using `CREDENTIAL_ENCRYPTION_KEY`, and `/ai_provider_configs/{providerId}` in Firestore denies all client read/write traffic (`allow read, write: if false;`).
- **Log & Error Redaction**: `sanitizeProviderErrorMessage` and `redactForLog` strip `sk-*`, `AIza*`, `EAA*`, bearer headers, and API keys before any error is returned or logged.
