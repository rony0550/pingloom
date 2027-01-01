# Phase 8 — Complete Contact Management & CRM System

RelayDesk Phase 8 upgrades the contact directory into a multi-tenant WhatsApp CRM integrated with Phase 5 Messaging Compliance, Phase 7 Visual Automation Workflows, Cloud Firestore persistence (`firestore.rules` + `firebase-blueprint.json`), and PostgreSQL/Prisma relational schemas (`202612180008_phase8_crm`).

---

## Core Architecture

1. **Tenant Isolation & RBAC**:
   - Every contact, tag, custom field, pipeline stage config, dynamic segment, note, timeline activity, consent record, and CSV import job is scoped strictly to `req.tenant.id` verified via `requireAuth` + `requireTenant`.
   - Write operations enforce workspace roles (`owner`, `admin`, `manager`, `agent`) via `requireRole(...)`. Destructive actions (hard contact deletion, tag/field/segment deletion, CSV import, pipeline stage customization) require `owner`, `admin`, or `manager`.

2. **Phone Normalization & Duplicate Prevention**:
   - Phones are normalized with `normalizePhoneNumber` (trimmed whitespace/punctuation, `00` converted to `+`, E.164-aligned digits) with derived `waId` and uniqueness enforced per tenant (`409 DUPLICATE_CONTACT_PHONE`).

3. **WhatsApp Messaging Compliance Independence**:
   - `optInStatus` (`unknown`, `opted_in`, `opted_out`, `suppressed`), `blockedAt`, and `ContactConsent` records remain strictly decoupled from CRM `leadStatus` (`NEW`, `CONTACTED`, `QUALIFIED`, `PROPOSAL`, `WON`, `LOST`) and `tags`.
   - Updating a contact's lead stage or tags never overrides `opted_out`, `suppressed`, or `blockedAt`. `WhatsAppPolicyService` continues enforcing opt-out/block rules and the 24-hour Meta customer service window before any Cloud API dispatch.

4. **Phase 7 Automation Integration & Recursion Guard**:
   - Added 5 CRM triggers (`trigger_contact_created`, `trigger_contact_updated`, `trigger_contact_tag_added`, `trigger_contact_tag_removed`, `trigger_lead_status_changed`) and 4 new CRM actions (`action_create_contact`, `action_update_lead_status`, `action_update_custom_field`, `action_assign_agent`), alongside upgraded `action_update_contact`, `action_add_tag`, and `action_remove_tag` (41 total workflow node types).
   - Safe template interpolation supports `{{contact.name}}`, `{{contact.phone}}`, `{{contact.email}}`, `{{contact.companyName}}`, `{{contact.source}}`, `{{contact.location}}`, `{{contact.lead_status}}`, `{{contact.leadStatus}}`, and `{{contact.custom.<fieldKey>}}`.
   - `CrmService` enforces `MAX_CRM_AUTOMATION_RECURSION_DEPTH = 2` so cyclical automation chains halt safely.

5. **OWASP-Safe CSV Import & Export**:
   - Dry-run preview (`dryRun: true`) computes created/updated/skipped/failed row counts before mutating contacts.
   - Row-level validation tracks errors per row in `ContactImportJob` / `ContactImportRow`.
   - CSV export (`GET /api/v1/contacts/export`) prefixes values beginning with `=`, `+`, `-`, or `@` (or leading whitespace followed by those characters) with `'` to prevent spreadsheet formula injection.

---

## REST API Endpoints (Mounted under `/api/v1` and `/api`)

| Method | Path | Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/contacts` | Member | Paginated directory with search, leadStatus, tags, source, optInStatus, assignedAgentId, archived, and sort filters |
| `GET` | `/contacts/stats` | Member | Aggregated contact counters (total, active, optedIn, optedOut, blocked, archived, byLeadStatus) |
| `POST` | `/contacts` | Agent+ | Create CRM contact with phone normalization & custom field validation |
| `POST` | `/contacts/import` | Manager+ | Dry-run preview or execution of CSV bulk import (`skip`, `update`, `new_only`) |
| `GET` | `/contacts/import/:jobId` | Member | Fetch CSV import job status & row-level diagnostics |
| `GET` | `/contacts/export` | Member | Formula-safe CSV export matching filters or selected IDs |
| `GET` | `/contacts/:contactId` | Member | Unified CRM profile bundle (`contact`, `tags`, `customFieldDefinitions`, `notes`, `activities`, `conversations`, `consent`) |
| `PATCH` | `/contacts/:contactId` | Agent+ | Update basic/CRM fields, owner assignment, tags, and custom fields |
| `DELETE` | `/contacts/:contactId` | Manager+ | Permanently delete contact |
| `POST` | `/contacts/:contactId/archive` | Agent+ | Archive contact without deleting WhatsApp conversation history |
| `POST` | `/contacts/:contactId/restore` | Agent+ | Restore archived contact |
| `POST` | `/contacts/:contactId/tags` | Agent+ | Assign existing tag IDs or auto-create/assign tag names |
| `DELETE` | `/contacts/:contactId/tags/:tagId` | Agent+ | Remove tag from contact |
| `PATCH` | `/contacts/:contactId/lead-status` | Agent+ | Move contact across CRM pipeline stages |
| `PATCH` | `/contacts/:contactId/consent` | Agent+ | Record explicit WhatsApp opt-in / opt-out / suppression / block state |
| `GET` | `/contacts/:contactId/activities` | Member | List chronological CRM activity events |
| `GET` | `/contacts/:contactId/notes` | Member | List internal team notes |
| `POST` | `/contacts/:contactId/notes` | Agent+ | Add internal team note |
| `GET/POST/PATCH/DELETE` | `/contact-tags` | Agent+ / Manager+ (DEL) | Tenant tag taxonomy with color & live contact counts |
| `GET/POST/PATCH/DELETE` | `/contact-custom-fields` | Manager+ | Typed custom field schema builder (`text`, `number`, `date`, `boolean`, `single_select`, `multi_select`, `url`, `email`) |
| `GET` / `PUT/PATCH /statuses` | `/contact-pipeline` | Member / Manager+ | Kanban pipeline columns & customizable stage labels/colors |
| `GET/POST/PATCH/DELETE` + `/:id/contacts` | `/contact-segments` | Agent+ / Manager+ (DEL) | Dynamic `AND`/`OR` audience segments & live member preview |

---

## Frontend CRM Routes

- `/dashboard/contacts` — Contact directory, multi-filters, bulk actions, Create modal, CSV Import modal & Export
- `/dashboard/contacts/:contactId` — Full CRM customer profile, custom fields, consent panel, notes, conversations & chronological timeline
- `/dashboard/contacts/tags` — Tag management console
- `/dashboard/contacts/custom-fields` — Custom field builder
- `/dashboard/contacts/pipeline` — Drag-free accessible lead status Kanban board & stage customizer
- `/dashboard/contacts/segments` — Dynamic audience segment builder & preview
