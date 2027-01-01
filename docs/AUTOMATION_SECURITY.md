# Automation Security & Compliance Controls

## 1. Multi-Tenant Isolation & RBAC

- Every automation route requires Firebase ID token authentication (`requireAuth`) and verified tenant membership (`requireTenant`).
- `Automation`, `AutomationVersion`, `AutomationTrigger`, `AutomationExecution`, `AutomationNodeExecution`, and `AutomationSchedule` queries always filter by `tenantId`, and cross-tenant access returns `404 Not Found`.
- Write and execution-control endpoints enforce role checks:
  - Create / Edit / Duplicate / Publish / Activate / Pause / Test / Cancel: `owner`, `admin`, `manager` (`agent` users receive `403 Forbidden`).
  - Archive / Delete: `owner`, `admin`.
- `firestore.rules` mirrors these checks for all Phase 7 collections (`automations`, `automation_versions`, `automation_triggers`, `automation_executions`, `automation_node_executions`, `automation_schedules`).

---

## 2. Resource Ownership Validation

`WorkflowValidatorService` explicitly rejects workflows referencing a `whatsappPhoneNumberId`, `botId`, or `knowledgeBaseId` outside the caller's tenant (`PHONE_NOT_OWNED`, `BOT_NOT_OWNED`, `KNOWLEDGE_BASE_NOT_OWNED`), preventing cross-tenant data or quota usage.

---

## 3. Safe Variable Interpolation Engine

`apps/api/src/modules/automations/services/workflow-variable.service.ts` uses strict regex token extraction (`{{scope.key | fallback}}`) rather than `eval()`, `new Function()`, or arbitrary JavaScript expressions:
- **Allowed root scopes**: `contact`, `message`, `conversation`, `bot`, `kb`, `ai`, `variables`, `system` (non-secret subset only).
- **Blocked keys & tokens**: `__proto__`, `constructor`, `prototype`, `process`, `env`, `accessToken`, `encryptedAccessToken`, `apiKey`, `secret`, `password`, `privateKey`, `token`.
- Any disallowed scope, prototype key, or secret property resolves safely to the fallback value or an empty string.

---

## 4. Meta Messaging Policy & Audit Redaction

- Outbound automation nodes (`action_send_text`, `action_send_interactive_buttons`, `action_send_interactive_list`, `action_ai_reply`) call `WhatsAppPolicyService.assertCanSend()` before hitting the Meta Cloud API:
  - Blocked or opted-out contacts are refused (`CONTACT_BLOCKED`, `CONTACT_OPTED_OUT`).
  - Free-form text/interactive nodes outside Meta's 24-hour customer service window fail cleanly with `META_TEMPLATE_REQUIRED`; only `action_send_template` is permitted outside the window.
- `WorkflowContextService` builds sanitized snapshots (`toSanitizedSnapshot`) that exclude decrypted Meta tokens, AI provider API keys, or internal server credentials before persisting `contextSnapshot` on `AutomationExecution` or returning traces via the API.
