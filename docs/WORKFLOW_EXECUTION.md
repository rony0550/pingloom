# Workflow Execution Lifecycle & Validation

## 1. Authoring & Graph Validation

Before saving a publishable version or activating an automation, `WorkflowValidatorService` verifies:
1. **Structural Integrity**: At least one Trigger node exists (`MISSING_TRIGGER_NODE`), no duplicate node/edge IDs, and every edge connects existing nodes (`INVALID_EDGE_ENDPOINT`).
2. **DAG Enforcement**: Topological DFS cycle detection rejects cyclic graphs (`CYCLE_DETECTED`) so no workflow can loop endlessly.
3. **Node Config Schemas**: Validates required fields per node type (e.g. interactive button counts `<= 3`, template names, positive delay durations, non-empty variable names).
4. **Tenant Resource Ownership**: Verifies that every referenced `whatsappPhoneNumberId`, `botId`, and `knowledgeBaseId` belongs to the active tenant (`BOT_NOT_OWNED`, `KNOWLEDGE_BASE_NOT_OWNED`, `PHONE_NOT_OWNED`).

---

## 2. Publishing & Version Pinning

- `POST /api/v1/automations/:automationId/publish` validates `draftDefinition`, computes a canonical SHA-256 `checksum`, and writes an immutable `AutomationVersion` (`v1`, `v2`, ...).
- `POST /api/v1/automations/:automationId/activate` publishes if needed, validates the active version, sets `status = 'active'`, and rebuilds `AutomationTrigger` rows.
- Every `AutomationExecution` stores `versionId` at start time. If an admin edits the draft or publishes `v2` while a customer is paused at `flow_wait_for_reply` or `flow_delay` on `v1`, resuming that execution continues using `v1` deterministically.

---

## 3. Inbound Webhook Evaluation Order

When `WhatsAppMessageService.processInboundMessage` receives an inbound customer message:
1. **Resume Pending Wait**: `WorkflowTriggerService` first checks for a `WAITING` execution on that conversation waiting on `flow_wait_for_reply`. If found, the execution resumes along the `replied` handle with the new inbound message attached.
2. **Active Trigger Matching**: Otherwise, active `AutomationTrigger` records for the tenant (scoped to matching `whatsappPhoneNumberId` or workspace-wide) are evaluated by ascending `priority` against `trigger_new_contact`, `trigger_button_reply`, `trigger_keyword_match`, and `trigger_inbound_message`.
3. **No Duplicate Bot Reply**: If a triggered workflow sends at least one customer-facing reply or changes `Conversation.handlingMode` away from `AI_ACTIVE` (e.g. `handover_assign_human`), Phase 5's standalone bot auto-reply is suppressed so the customer never receives a duplicate response.

---

## 4. Safety Guards During Execution

- **Step Limit (`AUTOMATION_MAX_STEPS`, default `50`)**: Halts overly long executions with `MAX_STEPS_EXCEEDED`.
- **Execution Timeout (`AUTOMATION_EXECUTION_TIMEOUT_MS`, default `45000`)**: Fails runs exceeding the time budget cleanly (`EXECUTION_TIMEOUT`).
- **Simulation Mode (`POST /api/v1/automations/:automationId/test`)**: Runs real condition evaluation, KB RAG search, and AI generation against draft definitions, while skipping live WhatsApp API sends (`sentToWhatsApp: false`), persisting zero contact/conversation/tag mutations, and fast-forwarding `flow_delay` / `flow_wait_for_reply` into trace previews.
