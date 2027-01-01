# Workflow Node Reference (32 Nodes Across 7 Categories)

All 32 node types are registered in `apps/api/src/modules/automations/registry/node-registry.ts` and exposed dynamically to the frontend via `GET /api/v1/automations/node-types`.

---

## 1. Triggers (5 Nodes)

Every workflow must contain at least one Trigger node and no cycle edges pointing back into it.

| Node Type | Label | Outputs | Key Configuration |
| :--- | :--- | :--- | :--- |
| `trigger_inbound_message` | Inbound Message | `default` | `messageTypes` (`text`, `interactive`, `button`, `image`, etc.) |
| `trigger_keyword_match` | Keyword Match | `default` | `keywords` (list), `matchType` (`exact`, `contains`, `starts_with`, `regex`), `caseSensitive` |
| `trigger_new_contact` | New Contact | `default` | Fires only on a contact's very first inbound message |
| `trigger_button_reply` | Button / Interactive Reply | `default` | `buttonIds` (list of interactive button or list row IDs) |
| `trigger_schedule` | Scheduled / Cron Trigger | `default` | `cronExpression`, `timezone`, `targetTag` (requires Redis/BullMQ for production cron dispatch) |

---

## 2. Conditions & Branching (6 Nodes)

Condition nodes evaluate server-side against live context and route down the `true` or `false` output port.

| Node Type | Label | Outputs | Key Configuration |
| :--- | :--- | :--- | :--- |
| `condition_text` | Message Text Condition | `true`, `false` | `operator` (`contains`, `equals`, `starts_with`, `ends_with`, `regex`, `not_contains`), `value`, `caseSensitive` |
| `condition_contact_attribute` | Contact Attribute Condition | `true`, `false` | `attribute` (`optInStatus`, `blocked`, `hasTag`, `displayName`, `phoneNumber`), `operator`, `value` |
| `condition_time_window` | Business Hours / Time Window | `true`, `false` | `timezone`, `allowedDays`, `startHour`, `endHour` |
| `condition_intent` | AI Intent Classifier | `true`, `false` | `botId`, `targetIntent`, `candidateIntents` (list) — classifies message via tenant AI provider |
| `condition_conversation_status` | Conversation Status Check | `true`, `false` | `expectedStatus` (`open`, `closed`, `archived`), `expectedHandlingMode` (`AI_ACTIVE`, `AI_PAUSED`, `HUMAN_HANDLING`) |
| `condition_variable` | Workflow Variable Condition | `true`, `false` | `variableName`, `operator` (`equals`, `not_equals`, `contains`, `exists`, `gt`, `lt`), `value` |

---

## 3. WhatsApp Messages (4 Nodes)

All live sends check `Contact.blocked`, `Contact.optInStatus === 'opted_out'`, and Meta's 24-hour customer service window via `WhatsAppPolicyService`. In simulation (`testMode: true`), sends are captured into `outboundMessages` with `sentToWhatsApp: false`.

| Node Type | Label | Outputs | Key Configuration |
| :--- | :--- | :--- | :--- |
| `action_send_text` | Send WhatsApp Text | `default` | `messageBody` (supports `{{variables}}`; enforces 24h window) |
| `action_send_template` | Send Approved Template | `default` | `templateName`, `languageCode`, `bodyParameters` (allowed outside 24h window) |
| `action_send_interactive_buttons` | Send Interactive Buttons | `default` | `bodyText`, `footerText`, `buttons` (up to 3 `{ id, title }` reply buttons; enforces 24h window) |
| `action_send_interactive_list` | Send Interactive List | `default` | `bodyText`, `buttonText`, `sections` (`{ title, rows: [{ id, title, description }] }`; enforces 24h window) |

---

## 4. AI & Knowledge Base (4 Nodes)

| Node Type | Label | Outputs | Key Configuration |
| :--- | :--- | :--- | :--- |
| `action_ai_reply` | Generate AI Reply | `default` | `botId`, `promptOverride`, `useKnowledgeBase`, `autoSendReply` (stores reply in `{{ai.reply}}`) |
| `action_ai_summarize` | Summarize Conversation | `default` | `botId`, `messageLimit`, `outputVariable` (default stores in `{{ai.summary}}`) |
| `action_ai_extract` | Extract Structured Data | `default` | `botId`, `fields` (`[{ name, description }]`), populates `{{ai.extracted.<name>}}` & `{{variables.<name>}}` |
| `action_kb_search` | Search Knowledge Base | `default` | `knowledgeBaseId`, `queryTemplate`, `topK`, `similarityThreshold` (populates `{{kb.summary}}`, `{{kb.hitCount}}`, `{{kb.results}}`) |

---

## 5. Contacts & Variables (4 Nodes)

In Test/Simulation mode, contact updates mutate only the ephemeral simulation context and never write to the live database.

| Node Type | Label | Outputs | Key Configuration |
| :--- | :--- | :--- | :--- |
| `action_update_contact` | Update Contact | `default` | `displayName`, `optInStatus`, `notes` (templated) |
| `action_add_tag` | Add Contact Tag | `default` | `tag` (max 60 chars, idempotently merged into `Contact.tags`) |
| `action_remove_tag` | Remove Contact Tag | `default` | `tag` |
| `action_set_variable` | Set Workflow Variable | `default` | `variableName`, `valueTemplate` (stored in `{{variables.<name>}}`) |

---

## 6. Delays & Flow Control (4 Nodes)

| Node Type | Label | Outputs | Key Configuration |
| :--- | :--- | :--- | :--- |
| `flow_delay` | Delay / Wait Duration | `default` | `durationAmount`, `durationUnit` (`seconds`, `minutes`, `hours`, `days`). Pauses live execution as `WAITING` + writes `AutomationSchedule`; skips wait inline during Simulation. |
| `flow_wait_for_reply` | Wait for Customer Reply | `replied`, `timeout` | `timeoutMinutes`, `saveReplyToVariable`. Pauses live execution as `WAITING`; resumes along `replied` on the customer's next message (or `timeout` if scheduled timer expires). |
| `flow_branch_split` | Multi-Branch Router | `default`, `branch_1`..`branch_4` | `variablePath`, `cases` (`[{ handleId, operator, value }]`) for deterministic multi-way routing. |
| `flow_stop` | End Workflow | *(none)* | Cleanly terminates the current execution path as `COMPLETED`. |

---

## 7. Human Handover & Inbox (5 Nodes)

| Node Type | Label | Outputs | Key Configuration |
| :--- | :--- | :--- | :--- |
| `handover_assign_human` | Assign to Human Agent | `default` | `teamLabel`, `agentName`, `notifyMessage` — switches conversation to `HUMAN_HANDLING` & records internal system notice. |
| `handover_pause_ai` | Pause AI Auto-Reply | `default` | `reason` — switches conversation handling mode to `AI_PAUSED`. |
| `handover_resume_ai` | Resume AI Auto-Reply | `default` | Restores conversation handling mode to `AI_ACTIVE`. |
| `handover_internal_note` | Add Internal System Note | `default` | `noteTemplate` — posts `system_notice` visible only to workspace staff (never sent to customer). |
| `handover_close_conversation` | Close Conversation | `default` | `resolutionNote` — marks conversation status `closed`. |

---

## Safe Template Variables

Use `{{scope.path}}` or `{{scope.path | fallback value}}` inside supported message, query, tag, and variable fields:
- `{{contact.displayName}}`, `{{contact.phoneNumber}}`, `{{contact.optInStatus}}`, `{{contact.tags}}`, `{{contact.notes}}`
- `{{message.text}}`, `{{message.type}}`, `{{message.buttonId}}`
- `{{conversation.id}}`, `{{conversation.status}}`, `{{conversation.handlingMode}}`
- `{{kb.summary}}`, `{{kb.hitCount}}`
- `{{ai.reply}}`, `{{ai.summary}}`, `{{ai.intent}}`, `{{ai.extracted.<field>}}`
- `{{variables.<key>}}`
- `{{system.now}}`, `{{system.date}}`
