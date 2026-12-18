# Application architecture and trust boundaries

## Current architecture inventory

```text
React + Vite UI
  └── same-origin JSON/SSE routes (Express)
      ├── authentication provider → Acuity membership and policy resolution
      ├── application services: governance, catalog, evaluation, workflow, lifecycle
      ├── execution: planner → context assembler → authorized tools → skill runtime → provider interface
      ├── repositories: Store, catalog/governance/lab services → async Database contract
      └── infrastructure adapters: SQLite fixture, PostgreSQL pool, fixture provider, mock-only provider transport
```

The core remains a modular monolith. HTTP routes compose application services; persistence is asynchronous and parameterized behind `Database`. Domain and role checks are Acuity-owned. The identity adapter supplies a verified principal, not permissions. The fixture provider is deterministic and tools are server-allowlisted. Skill Markdown and knowledge are untrusted inputs. Provider-specific request/response handling stays in `server/provider.ts`.

## Tenant and database invariants

- Derive tenant and actor from the authenticated principal and current Acuity membership. Never accept authority from browser claims, skill text, reference content, or provider output.
- Every read and write must carry a tenant predicate; actor-owned records also require actor scope. Recheck mutable authority in the transaction that publishes consequential state.
- Use tenant-scoped transaction coordination for multi-record state transitions. Acquire multiple tenant locks in sorted order. Keep provider and other network work outside database transactions.
- PostgreSQL transactions retain a single client; escaped asynchronous work after completion must fail. Pool, queue, statement, lock and callback deadlines remain bounded.
- Add schema constraints only after checking existing data, transfer order and both storage adapters. Schema constraints complement application authorization; they do not replace it.

Migration 009 enables and forces RLS on every tenant-owned table: institutions, lifecycle policies, institution members, assistant profiles, marketing workflows, executions, execution cancellations, knowledge, studio skills, studio references, conversations, audit rows, evaluation scenarios/results, request quotas and usage ledger. It adds an owner maintenance policy and a tenant policy for the application roles. Shared immutable `usage_rate_cards` and the migration ledger are excluded: rate cards are globally shared reference data, while runtime has no migration-ledger access. RLS is defense in depth; application authorization and tenant predicates remain required.

Tenant scope is established by the authenticated application boundary through transaction-local context on the same pooled client. The application signs a canonical tenant list and time-bound nonce with `ACUITY_DB_CONTEXT_SECRET`; the database verifies it against an owner-only secret row before RLS accepts it and rejects signatures older than 60 seconds or more than 5 seconds in the future. Standalone queries run in a short transaction; multi-statement work stays on one transaction client. No tenant GUC survives commit or rollback. An arbitrary GUC or invalid signature grants no rows. Because the running application holds the signing secret, a fully compromised application process can sign another tenant context; RLS does not protect against that compromise or a database owner/superuser.

Migration 009 adds institution foreign keys for executions, knowledge, skills, references, conversations, audit, evaluation scenarios, quotas and usage ledger. Existing institution foreign keys cover lifecycle policies, members, assistant profiles and marketing workflows. Existing composite keys protect evaluation-result/scenario and cancellation/execution relationships. `usage_ledger` deliberately does not reference executions because lifecycle removal preserves accounting evidence; it references the retained institution tombstone instead. Rate cards are intentionally shared. JSON-embedded references and actor relationships still rely on application validation and remain candidates for normalization before institutional data.

`migrations/postgresql/bootstrap_roles.sql` defines a NOLOGIN schema owner, separate migrator and restricted runtime logins, a non-login ledger writer, read-only reporting, a RLS-bypassing read-only backup login, and an owner-capable recovery login. Bootstrap normalizes existing role attributes and rejects unexpected role memberships. Production role passwords are supplied through the host secret manager. Startup fails closed unless `DATABASE_URL` uses `acuity_runtime`, `ACUITY_REPORTING_DATABASE_URL` uses `acuity_reporting`, and a tenant signing secret is present. The usage-report API opens its own read-only reporting pool; ordinary application access uses the restricted runtime pool. Runtime cannot create or alter schemas, escalate roles, bypass RLS, write rate cards, or mutate/delete/truncate ledger rows. A narrow security-definer append function validates event semantics, pseudonymous subject format, execution existence and rate-card hashes; tenant and execution advisory locks serialize accounting changes, and the application verifies conflicting duplicate keys before treating them as idempotent. The recovery function exposes active tenant IDs only so startup can scope normal recovery; this is a deliberate cross-tenant metadata exception and does not expose tenant records. These privileges were exercised locally using the actual `acuity_runtime`, `acuity_migrator`, `acuity_reporting`, backup and recovery logins, not only owner connections.

Hosted verification remains open. Replit documents that publishing schema changes copies tables, indexes, constraints, views and RLS policies but does not copy functions, procedures, triggers or grants, with limited role support ([database publishing model](https://docs.replit.com/features/data-and-storage/development-and-production)). Migration 009 relies on database functions, triggers, ownership changes and grants, so its objects must be applied and verified explicitly in the selected managed PostgreSQL environment before production. Replit's per-app connection URL and separate development/production database configuration fit environment-based settings ([database overview](https://docs.replit.com/features/data-and-storage/sql-database)), but do not demonstrate this role model or extension support.

## Process and deployment boundaries

Local SQLite serializes its single handle. PostgreSQL has bounded asynchronous pooling and persistent execution leases. HTTP read-rate buckets, open SSE stream counters and worker admission are process-local; write quotas are database-backed. Multi-process hosting must use managed ingress limits and a deliberate shared worker/lease topology. Do not add Redis or a hosted queue without an evidenced need and approval.

Hosted authentication, public ingress, database role separation/TLS, backup and restore, audit custody, shared limits, and provider egress remain external readiness gates. Fixture configuration must remain fail-closed. No live provider connection is authorized by configuration alone.

## Replit compatibility boundary

`server/index.ts` stays loopback-only, fixture-oriented and cannot start in production. `server/hosted.ts` binds `0.0.0.0`, validates a selected development/staging/production target, exact public HTTPS origin, bounded proxy trust, target-specific database URLs, an exact external-host allowlist, and a provider-verified identity module. Replit workspace preview has its own `server/replit-development.ts` entry point: it is limited to Replit's development target and assigned `*.replit.dev` origin, and reuses the restricted hosted runtime, auth adapter and runtime/reporting PostgreSQL checks. It never starts fixture authentication. The normal managed database mode remains deployment-only; external PostgreSQL requires `sslmode=verify-full`. Runtime and reporting stay separate; migration, backup and recovery credentials never enter normal app pools.

Migration 009 remains the source of truth for PostgreSQL security state. Replit's documented publish migration does not copy functions, triggers or grants and supports roles only in a limited way, so hosted schema propagation cannot replace the explicit migration path. The read-only preflight, rollback-only disposable active probe, explicit migration command and post-migration verifier are documented in [Replit readiness](replit-readiness.md). No actual Replit role/bootstrap, runtime version, network, auth or restore validation has occurred.

The future managed-AI interface is in `server/provider-transport.ts`; the supported capability contract is not a statement about Replit gateway behavior. Endpoint, exact hostname, model, credential reference, structured output, tool calls, streaming, cancellation, normalized error/retry and dated pricing fields are adapter inputs. Mock tests only run. Existing Acuity policy remains the authority for every tool call and cost reservation; live inference stays disabled.

## Extension rules

- A new provider implements the neutral result/usage contract and declares capabilities; vendor transport and error handling stay inside its adapter.
- A new skill is data plus a validated versioned package. It does not execute uploaded code or grant tools. Tool permissions come from server policy.
- A new integration starts with a versioned contract, scoped credential boundary, idempotency key, signed webhook validation where relevant, durable event record/outbox for consequential effects, and explicit duplicate/retry/reconciliation behavior. No production contract is inferred from a fixture.
- New database work needs forward migrations, rollback/restore evidence, tenant and actor negative tests, transfer behavior, query-plan evidence when it adds list queries, and a documented owner for data retention.
- New financial work needs append-only events, idempotency, integer currency units, immutable rate-card identifiers, reservation/release behavior, reconciliation cases and clear labels separating estimates from invoiced charges.

## Local public research experiment

The owner-authorized local research path is separate from the skill execution/provider/persistence pipeline. `server/index.ts` installs an in-memory router after existing API identity, quotas and origin enforcement. Hosted entry points do not install it. Public subject/area strings go to loopback SearXNG; selected public HTTP pages pass DNS/IP, robots, pacing, size, time and same-site bounds. `parse5` produces card/row/list/heading evidence; only those bounded public blocks reach loopback Ollama `qwen3.5:4b` with thinking disabled and JSON-schema output. TypeScript validates both schema and field evidence before review. No database profile or production-data import occurs. The normal workspace provider and its hosted release gates are unchanged. See [local research contract](local-research.md) for limits and actual verification scope.
