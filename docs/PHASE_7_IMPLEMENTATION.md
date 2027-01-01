# Phase 7 — Visual WhatsApp Automation Workflow Builder

## Overview

Phase 7 introduces a visual drag-and-drop **WhatsApp Automation Workflow Builder** into RelayDesk, allowing each tenant workspace to build, validate, simulate, version, activate, pause, and audit multi-step automation flows without writing code.

The visual editor uses React Flow (`@xyflow/react`) on the frontend and executes exclusively inside the server-side workflow engine integrated with Phase 3 (Meta WhatsApp Cloud API), Phase 4 (AI Bots), Phase 5 (Messaging Engine, Conversations & Contacts), and Phase 6 (Knowledge Base RAG).

---

## Implemented Modules & Files

### Shared Contracts & Schema
- `packages/shared/src/index.ts` — All 32 `AUTOMATION_NODE_TYPES`, 7 `AUTOMATION_NODE_CATEGORIES`, trigger types, execution & schedule statuses, validation schemas (`CreateAutomationSchema`, `UpdateAutomationSchema`, `ValidateAutomationSchema`, `TestAutomationSchema`), and API types.
- `apps/api/prisma/schema.prisma` & `apps/api/prisma/migrations/202612180007_phase7_automations/migration.sql` — Relational models for `Automation`, `AutomationVersion`, `AutomationTrigger`, `AutomationExecution`, `AutomationNodeExecution`, and `AutomationSchedule`, plus `Contact.tags`.
- `firebase-blueprint.json` & `firestore.rules` — Firestore Enterprise schema and hardened tenant-isolated security rules.
- `apps/api/src/services/datastore.interface.ts` & `apps/api/src/services/firestoreRest.service.ts` — Persistence methods for automations, immutable versions, triggers, executions, node traces, and schedules.

### Backend Workflow Engine (`apps/api/src/modules/automations/`)
- `types/workflow.types.ts` — Node handler context, execution result, outbound trace, and dependency interfaces.
- `registry/node-registry.ts` — Registry of all 32 node descriptors + starter workflow factory.
- `nodes/*.nodes.ts` — 7 modular category files implementing all 32 node handlers (`triggers`, `conditions`, `messages`, `ai`, `contacts`, `delays`, `handover`).
- `services/workflow-variable.service.ts` — Safe `{{scope.path | fallback}}` interpolation engine blocking prototype access and secret leaks.
- `services/workflow-context.service.ts` — Live and simulation execution context builder.
- `services/workflow-validator.service.ts` — DAG cycle checker, trigger requirement, node config validation, and tenant ownership verification for phones, bots, and KBs.
- `services/workflow-publisher.service.ts` — SHA-256 checksummed immutable `AutomationVersion` publisher and `AutomationTrigger` synchronizer.
- `services/workflow-executor.service.ts` — Step-limited, timeout-bounded traversal engine with version-pinned resume and `runTestSimulation()`.
- `services/workflow-trigger.service.ts` — Deterministic trigger matching (WAITING reply resume, priority-ordered triggers, anti-loop guard) integrated into `WhatsAppMessageService`.
- `workers/automation.worker.ts` — BullMQ queues (`automation-trigger`, `automation-execution`, `automation-delay`, `automation-retry`) with honest Redis availability reporting.
- `automations.routes.ts` — 17 authenticated, tenant-isolated REST API endpoints mounted at `/api/v1/automations`.

### Frontend Builder & Execution Logs (`src/`)
- `src/components/automations/WorkflowNodeCard.tsx` — Category-colored custom React Flow nodes with dynamic ports (`default`, `true`/`false`, branch labels, `replied`/`timeout`).
- `src/components/automations/NodeLibrarySidebar.tsx` — Categorized searchable palette of all 32 nodes with click-to-add & drag-to-canvas support.
- `src/components/automations/NodeConfigPanel.tsx` — Dynamic property inspector loading tenant phones, AI bots, Knowledge Bases, variable syntax helpers, and safe config editors.
- `src/components/automations/TestWorkflowModal.tsx` — Interactive simulation runner displaying live trace (`testMode: true`, `sentToWhatsApp: false`), outbound message previews, and modified contact tags/variables.
- `src/pages/automations/AutomationsListPage.tsx` — Workflow list, status metrics, queue/Redis status banner, create modal, activate/pause/duplicate/archive actions.
- `src/pages/automations/AutomationEditorPage.tsx` — Full-height visual canvas editor (`/dashboard/automations/new` and `/dashboard/automations/:automationId/edit`) with Save, Validate, Publish, Activate/Pause, and Test actions.
- `src/pages/automations/AutomationExecutionsPage.tsx` — Run history, per-node execution trace timeline, WAITING schedule visibility, and manual cancellation.

---

## REST API Endpoints (`/api/v1/automations`)

| Method | Path | Role Required | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/node-types` | Any tenant member | Returns all 32 node descriptors and field schemas |
| `GET` | `/queue-status` | Any tenant member | Reports BullMQ/Redis readiness (`productionSchedulingActive`) & pending schedule count |
| `GET` | `/` | Any tenant member | Lists tenant automations with status/search filters and summary stats |
| `POST` | `/` | `owner`, `admin`, `manager` | Creates a new draft automation workflow |
| `GET` | `/:automationId` | Any tenant member | Fetches automation detail, version history, and live validation result |
| `PATCH` | `/:automationId` | `owner`, `admin`, `manager` | Updates metadata and/or draft canvas definition |
| `DELETE` | `/:automationId` | `owner`, `admin` | Soft-archives automation and deactivates active triggers |
| `POST` | `/:automationId/duplicate` | `owner`, `admin`, `manager` | Clones draft workflow into a new draft |
| `POST` | `/:automationId/validate` | Any tenant member | Runs full DAG, node config, and ownership validation |
| `POST` | `/:automationId/publish` | `owner`, `admin`, `manager` | Creates immutable `AutomationVersion` with SHA-256 checksum (optional `activate: true`) |
| `POST` | `/:automationId/activate` | `owner`, `admin`, `manager` | Validates and activates the workflow and syncs `AutomationTrigger` records |
| `POST` | `/:automationId/pause` | `owner`, `admin`, `manager` | Pauses automation and deactivates triggers without deleting history |
| `GET` | `/:automationId/versions` | Any tenant member | Lists immutable published versions |
| `POST` | `/:automationId/test` | `owner`, `admin`, `manager` | Runs server-side simulation (`testMode: true`, `sentToWhatsApp: false`) |
| `GET` | `/:automationId/executions` | Any tenant member | Lists paginated workflow executions |
| `GET` | `/:automationId/executions/:executionId` | Any tenant member | Fetches execution detail, `AutomationNodeExecution` trace, and pending schedules |
| `POST` | `/:automationId/executions/:executionId/cancel` | `owner`, `admin`, `manager` | Cancels `PENDING` / `RUNNING` / `WAITING` execution and its schedules |

---

## Configuration Environment Variables

- `AUTOMATION_MAX_STEPS` (default: `50`) — Maximum node transitions per execution to guarantee termination.
- `AUTOMATION_EXECUTION_TIMEOUT_MS` (default: `45000`) — Maximum synchronous execution wall-clock budget per invocation.
- `AUTOMATION_QUEUE_CONCURRENCY` (default: `5`) — BullMQ worker concurrency when `REDIS_URL` is configured.
