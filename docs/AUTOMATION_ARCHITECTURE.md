# Automation Architecture

## High-Level Design

RelayDesk separates **workflow authoring** (visual draft editing on the frontend), **workflow publishing** (immutable snapshots with SHA-256 checksums), and **workflow execution** (deterministic server-side DAG traversal).

```text
Meta Webhook (POST /api/v1/webhooks/meta/whatsapp)
  └── WhatsAppWebhookService (HMAC verify, dedupe, store event)
        └── WhatsAppQueueService -> WhatsAppMessageService
              ├── 1. Upsert Contact & Conversation, persist inbound message
              ├── 2. WorkflowTriggerService.handleInboundMessage(...)
              │     ├── Priority A: Resume WAITING execution on conversation
              │     └── Priority B: Match active AutomationTrigger by phone & priority
              └── 3. If no workflow replied or paused AI -> Phase 5 AI Bot auto-reply
```

---

## Data Model

All records carry `tenantId` and are strictly scoped at both the service layer and Firestore rules layer:

1. **`Automation`** (`automations/{id}`): Stores workflow name, status (`draft` | `active` | `paused` | `archived`), `whatsappPhoneNumberId` scope, evaluation `priority`, `draftDefinition`, `activeVersionId`, `latestVersionNumber`, and run counters.
2. **`AutomationVersion`** (`automation_versions/{id}`): Immutable snapshot of `definition` taken on publish, hashed via SHA-256 (`checksum`). Running and `WAITING` executions pin `versionId` so subsequent draft edits or v2 publishes never corrupt in-flight customer journeys.
3. **`AutomationTrigger`** (`automation_triggers/{id}`): Normalized active routing entries generated from the published version on activation (`triggerType`, `whatsappPhoneNumberId`, `keywords`, `matchType`, `caseSensitive`, `buttonIds`, `priority`).
4. **`AutomationExecution`** (`automation_executions/{id}`): Tracks an execution run (`PENDING`, `RUNNING`, `WAITING`, `COMPLETED`, `FAILED`, `CANCELLED`, `TIMED_OUT`), pinned `versionId`, `currentNodeId`, serialized `contextSnapshot` (variables, KB hits, AI output), `stepCount`, and `errorCode`.
5. **`AutomationNodeExecution`** (`automation_node_executions/{id}`): Ordered per-node audit trail containing `nodeId`, `nodeType`, `status`, `selectedBranch`, `durationMs`, `inputSummary`, `outputSummary`, and error info.
6. **`AutomationSchedule`** (`automation_schedules/{id}`): Scheduled continuation records created by `flow_delay` and `flow_wait_for_reply`, with `scheduledFor`, `queueJobId`, `status`, and `deferredReason`.

---

## BullMQ Queues & Honest Scheduling

`AutomationWorker` (`apps/api/src/modules/automations/workers/automation.worker.ts`) configures 4 BullMQ queues when `REDIS_URL` is set:
- `automation-trigger`
- `automation-execution`
- `automation-delay`
- `automation-retry`

When `REDIS_URL` is empty, `getQueueStatus()` reports:
- `redisConfigured: false`
- `productionSchedulingActive: false`
- `deferredReason: 'REDIS_UNAVAILABLE'`

Pending `AutomationSchedule` documents remain persisted in the database with `deferredReason: 'REDIS_UNAVAILABLE'` rather than faking timed background delivery via `setTimeout`.
