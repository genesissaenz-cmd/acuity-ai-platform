# HTTP API inventory

This inventory describes the current same-origin `/api` routes from `server/app.ts`, `server/collection-routes.ts`, `server/lifecycle.ts` and `server/workflow.ts`. It is an internal V1 contract, not a versioned public API. JSON mutations require the local same-origin check and a JSON object. Request bodies are bounded to 12 KiB for execution admission and 96 KiB for other routes. Responses use `Cache-Control: no-store`; progress uses bounded server-sent events. Authentication/authorization is performed by the route middleware plus Acuity services. Exact tenant/actor scope is server-derived.

| Method and path | Purpose | Access boundary |
| --- | --- | --- |
| `GET /api/health` | Process liveness | No database dependency; fixture status only |
| `GET /api/ready` | Storage and initialization readiness | Returns 503 when dependencies are unavailable |
| `GET /api/diagnostics` | Pool and database counters | Authenticated institution administrator |
| `GET /api/bootstrap` | UI startup snapshot | Authenticated active member; tenant and actor scoped |
| `GET /api/governance` | Institution configuration | Authenticated management entitlement; optional tenant selection is reauthorized |
| `POST /api/governance/institutions/:id` | Save institution settings | Institution management authority |
| `POST /api/governance/framework/:key` | Assign framework function | Institution management authority |
| `POST /api/governance/domains/:id` | Save domain policy | Institution management authority |
| `POST /api/governance/members/:id` | Save/revoke membership | Reauthorized institution management scope |
| `POST /api/governance/assistants/:id` | Save assistant profile version | Institution administrator |
| `POST /api/governance/assistants/:id/activation` | Activate profile version | Institution administrator |
| `GET /api/runs` | Paged execution history | Tenant and actor/profile visibility; opaque scoped cursor |
| `GET /api/runs/:id` | Read one execution | Tenant, actor and current policy visibility |
| `GET /api/runs/:id/events` | Bounded execution progress | Same read policy; per-actor and process stream caps |
| `POST /api/runs` | Admit fixture execution | Current role, assistant, skill, tool, reference, budget and idempotency checks |
| `POST /api/runs/:id/cancel` | Request execution cancellation | Owner or permitted administrator; lease/state checked |
| `GET /api/conversations` | Paged conversations | Tenant and actor scoped |
| `GET /api/conversations/:id` | Conversation and first run page | Tenant and actor scoped |
| `GET /api/conversations/:id/runs` | Paged conversation executions | Tenant, actor and current policy scoped |
| `POST /api/conversations` | Create conversation | Current member and write quota |
| `POST /api/conversations/:id/rename` | Rename owned conversation | Owner and write quota |
| `POST /api/conversations/:id/archive` | Archive/restore owned conversation | Owner and write quota |
| `POST /api/conversations/:id/attachments` | Add bounded text attachment | Owner, conversation state and upload limit |
| `GET /api/conversations/:id/attachments/:attachment` | Read attachment | Owner and conversation visibility |
| `GET /api/references` | Paged approved references/history | Tenant, role, domain and profile visibility |
| `POST /api/references` | Create reference revision | Institution administrator |
| `POST /api/references/:id/revise` | Add immutable revision | Institution administrator |
| `POST /api/references/:id/:version/approve` | Approve exact revision | Institution administrator |
| `POST /api/references/:id/archive` | Archive current reference | Institution administrator |
| `GET /api/studio` | Skill records, reference history and audit | Institution administrator |
| `POST /api/studio/import` | Import validated skill Markdown/package | Administrator; bounded parsing, imports only as drafts |
| `POST /api/studio/validate` | Validate a skill draft | Institution administrator |
| `POST /api/studio/:id/:version/:action` | Govern skill version lifecycle | Administrator; action and version validated by service |
| `GET /api/studio/:id/:version/export` | Export Markdown skill | Institution administrator |
| `GET /api/studio/:id/:version/export.zip` | Export portable skill archive | Institution administrator |
| `GET /api/evaluations` | Evaluation overview | Authenticated evaluation visibility |
| `GET /api/evaluations/scenarios` | Paged scenarios | Tenant and role scoped |
| `POST /api/evaluations/scenarios` | Create scenario revision | Institution administrator |
| `POST /api/evaluations/scenarios/:id` | Revise scenario | Institution administrator; optimistic revision check |
| `POST /api/evaluations/marketing-pilot` | Install synthetic pilot scenarios | Institution administrator |
| `POST /api/evaluations/run` | Run selected suite in fixture mode | Administrator, bounded concurrency/work and fixture provider |
| `GET /api/evaluations/results` | Paged evaluation evidence | Tenant, role and scenario visibility |
| `POST /api/evaluations/results/:id/reviews` | Record a human review decision | Institution administrator; separate from deterministic assertions |
| `GET /api/usage/report` | Paged aggregate metering report | Institution administrator; no actual invoice data |
| `POST /api/usage/reconcile` | Idempotently reconcile a synthetic delayed-usage record and close its reservation | Fixture provider only, institution administrator; no charge or invoice creation |
| `GET /api/providers` | Provider readiness and capability display | Institution administrator; no connection test |
| `GET /api/governance/audit` | Paged institution audit history | Institution administrator |
| `GET /api/governance/members` | Paged member list | Institution administrator |
| `GET /api/lifecycle/retention` | Read tenant retention configuration | Institution administrator |
| `POST /api/lifecycle/retention` | Configure retention without default period | Institution administrator, explicit validation |
| `POST /api/lifecycle/retention/apply` | Apply due retention batch | Institution administrator, typed confirmation |
| `POST /api/lifecycle/conversations/:id/delete` | Delete conversation and derived contents | Owner, typed confirmation, active-run guard |
| `POST /api/lifecycle/conversations/:id/attachments/:attachment/delete` | Delete attachment and derived contents | Owner, typed confirmation, active-run guard |
| `POST /api/lifecycle/references/:id/delete` | Delete archived reference and derived content | Institution administrator, typed confirmation |
| `POST /api/lifecycle/export` | Export approved bounded collection | Institution administrator, typed confirmation and cursor |
| `POST /api/lifecycle/offboard` | Offboard institution and retain tombstone | Institution administrator, typed confirmation and no-live-run guard |
| `GET /api/campaigns` | List synthetic campaign workflows | Current workflow membership and tenant scope |
| `POST /api/campaigns` | Create synthetic campaign | Current workflow membership and write limit |
| `POST /api/campaigns/:id/draft` | Generate governed local draft | Current workflow membership, assistant and skill checks |
| `POST /api/campaigns/:id/:action` | Apply a campaign state action | Current workflow membership, explicit transition and approval rules |

## Compatibility and error behavior

Collection endpoints use bounded keyset pages and signed cursors bound to the authenticated scope and filters. Execution admission accepts a client request identifier for idempotency; reuse with a different request hash returns conflict. Domain services return validated JSON objects. Expected failures use `{ "error": "..." }` with HTTP status, while unexpected failures are normalized and correlation IDs are returned in `X-Request-ID`. The API currently has no external version prefix, generated OpenAPI document, schema compatibility promise, or public webhook contract. Before external institutional integration, publish an explicitly versioned contract with shared request/response schemas, stable error codes, idempotency and event ordering semantics.
