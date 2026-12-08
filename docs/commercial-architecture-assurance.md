# Commercial architecture reinforcement and engineering assurance

## Scope and disposition

Baseline: `85fbe92`. This increment continued the existing application in place. It retained the React, Vite, Express and TypeScript stack, fixture-only startup, migration history and Git history. No production identity, institutional data, live provider, external integration, deployment, GitHub push, paid service or expense was used. The dependency advisory check queried public package metadata only; no application source was uploaded.

The result is suitable to move into product design and visual refinement while keeping hosted release blocked on the controls below. Further foundational engineering is **not required before design work**. Hosted release and institutional data use still require explicit owner and institutional approvals and validation against the selected managed services.

## Architecture assessment and changes

The product remains a modular monolith. Express routes compose Acuity-owned authorization and application services, a shared asynchronous database contract separates persistence from business logic, SQLite remains the local fixture adapter, PostgreSQL uses a bounded pool, and the provider interface remains fixture/mock-only. The authentication adapter supplies an identity; Acuity resolves tenant membership, roles, profile scope, tools and skills. Dynamic skills remain validated, versioned data and cannot execute uploaded code or grant capabilities.

This increment extracted usage accounting into `server/usage-ledger.ts`; recorded a current API inventory, architecture and accounting boundaries; fixed stale migration guidance about the already-removed blocking PostgreSQL bridge; and added a prioritized architecture backlog. Existing execution, evaluation, context isolation, workflow, lifecycle and tenant controls were preserved and exercised by regression tests.

## Confirmed defects and remediations

- Usage reporting stopped after 10,000 executions. The cutoff was removed and a 10,005-row aggregation regression verifies the whole tenant/actor result is included.
- Usage history previously retained a raw actor identifier. Ledger subjects now use a tenant-scoped HMAC pseudonym; offboarding tests confirm live execution data is removed while minimal metering evidence remains.
- Reconciliation needed stronger tenant event uniqueness, typed field validation, date validation, conflict handling and durable audit. Synthetic reconciliation now validates bounded values and enumerated reasons, rejects a repeated provider event across executions or with changed content, releases unresolved reservations once, and writes an audit event.
- Usage events needed an explicit immutable rate-card record. Rates and USD values are stored as integer microdollars, event IDs are idempotent, and PostgreSQL and SQLite mutation guards are tested. Reports distinguish provisional estimates, synthetic provider-reported usage and reservation balances from invoices or charges.
- The new module initially used TypeScript constructor parameter properties unsupported by Node 24's strip-only test runner. The constructor now uses ordinary fields; the direct Node test command passes.

Independent tenant, database, runtime, reliability, accounting, architecture and quality reviews found no reproduced cross-tenant escape or asynchronous transaction leak. Those reviews also drove the accounting fixes above. These findings do not prove security for an untested hosted configuration.

## Current security findings register

| Area | Local status | Remaining gate |
| --- | --- | --- |
| Identity, tenant membership and application authorization | Acuity resolves current tenant and role; forged headers, revocation and tenant boundaries are covered by tests | Hosted identity/session mapping and independent review |
| Async PostgreSQL transactions and pooled access | Same-client transaction affinity, bounds, timeout, concurrency and recovery tested | Managed database capacity, TLS and failure rehearsal |
| PostgreSQL integrity | Migration and rollback tests pass; migration 008 adds usage ledger and rate-card append-only triggers | Runtime role currently owns tables; triggers are not tamper-proof against that owner |
| Tenant foreign keys and RLS | Tenant predicates remain enforced in application code; RLS deferred because current standalone pooled reads and shared role do not supply trusted context consistently | Stage missing core tenant FKs; use a restricted runtime role; test trusted/unset/forged context before enabling RLS |
| Request and worker resource bounds | Durable write quotas, bounded pool, task limits and local overload handling tested | Read limits, SSE counters and worker topology are process-local; use shared hosted ingress/worker controls |
| Usage and cost accounting | Integer microdollar ledger, HMAC subject, reservations, release, rate cards and synthetic idempotent reconciliation tested | Provider invoices, late billing, external signed events, institutional retention and accounting custody need approval |
| Data lifecycle | Tenant export, retention, deletion, offboarding and scrubbed audit behavior covered | Institutional retention, legal hold, backup expiry and managed deletion evidence |
| Integration boundary | Provider/tool interfaces remain fixture-only and server-allowlisted | Approved credentials, egress, webhook signatures and durable outbox only when an integration is authorized |
| Supply chain and code analysis | Lockfile, license scan, advisory metadata and four local Semgrep rules checked | Broader SAST, independent penetration review and hosted CI remain unverified |

PostgreSQL owner privileges make the ledger triggers an application integrity safeguard, not a cryptographic or privileged-operator proof. Tenant RLS and additional core foreign keys are deliberately staged, not claimed complete.

## Database and query evidence

PostgreSQL migration validation passed concurrent migration, constraint and rollback checks. Transfer tests verify the new rate-card and ledger tables preserve fixture history and reject unsafe repeats. The populated keyset test queried 16,000 synthetic rows through `conversations_actor_sequence`; the captured plan used an index scan with about 0.19 ms planning and 0.03 ms execution in that disposable local run. These are local synthetic figures, not hosted capacity claims.

The old 10,000-execution report cap is removed. The migration 008 PostgreSQL usage ledger and SQLite migration 6 share event fields and reporting semantics. Local PostgreSQL startup requires a stable `ACUITY_USAGE_PSEUDONYM_SECRET` of at least 32 bytes so pseudonyms remain consistent across restarts. The SQLite fallback is synthetic-only.

## Performance, reliability and recovery

The bounded 30-minute local soak used three synthetic tenants, 3,000 execution records, 12 clients, five read paths and a 1.5-second think time. It completed 14,344 requests (7.97 requests/second) with zero errors. Latency was p50 3.18 ms, p95 13.63 ms, p99 19.42 ms and maximum 74.69 ms. RSS was 138.2 MB initially and 156.4 MB at completion (18.3 MB net growth; sampled range 103.4–163.5 MB); final heap was 19.0 MB. Event-loop delay p99 was 23.30 ms (60.56 ms maximum). SQLite queue ended with zero active, waiting or rejected operations. This is a bounded fixture workload on one local machine, not a multi-host or production capacity certification.

The PostgreSQL resilience check exercised 1,673 requests over five seconds at concurrency four; 260 requests were rejected during deliberately bounded overload. Accepted/rejected request behavior stayed responsive (p50 1.04 ms, p95 3.40 ms), the pool ended with zero waiters, and event-loop p99 was 12.64 ms. The harness also exercised worker termination and expired-lease recovery, transaction and connection draining, and snapshot restore. A 44-request delayed/saturation case used at most eight concurrent reads and completed with the pool drained. Rejections under the deliberately saturated cap are expected behavior, not successful application responses.

## Financial accounting verification

Admission records a provisional reservation transactionally. Known usage writes an estimated event with token counts and a stable rate-card hash. Success releases the reservation; failed or uncertain attempts retain an unresolved reservation until authorized reconciliation. The fixture-only reconciliation endpoint validates administrator access, tenant and execution scope, event uniqueness, reason and amount bounds, duplicate behavior and audit persistence. Fixture mode cannot create an invoice, payment, charge or live provider usage report. No real provider usage was generated.

## Agent runtime and context verification

Dynamic governed skills, version pinning, evaluation, context bounds, role checks and cross-tenant isolation were retained and rechecked. Unit/integration coverage includes skill import rejection cases, draft/approval/version lifecycle, evaluation suite persistence and export, per-conversation and per-institution context isolation, reference provenance, execution recovery, cancellation and workflow authorization. Browser coverage includes governed skill authoring and invocation, evaluation failure retention/export and lost-response retry without duplicate execution. No inference was sent to an AI service.

## Maintainability, static analysis and dependencies

The accounting responsibilities now live behind `UsageLedger`, and current architecture, API and metering records are linked from the project record. Larger `Store` and `createApp` modules remain; further extraction should follow concrete service boundaries and preserve the tested contracts.

The pinned container-based Semgrep script could not start because the local Docker daemon returned an I/O error. The same Semgrep 1.188.0 binary and four repository rules were run locally instead; the result is recorded below after final verification. License checking passed. The public dependency advisory scan checked 171 package names and returned zero advisories. The repository secret inventory reported no items requiring review. These checks are evidence for their configured scope and are not a security certification.

## Automated verification

Final local verification is recorded against the final commit below. It includes TypeScript/Vite production build, SQLite Node tests, SQLite browser scenarios, native PostgreSQL migration/store/reliability/transfer tests, PostgreSQL browser scenarios, security inventory, license scan, advisory scan and static rules. Nine PostgreSQL-only Node cases are expected to skip in the ordinary SQLite-only Node command; the dedicated PostgreSQL harness runs those checks against a disposable local PostgreSQL instance.

The repository was checked for whitespace errors and re-cloned locally to verify reproducible installation/build/test behavior from its committed lockfile. No source was transferred outside this machine.

## Remaining limitations, approvals and readiness

Local blockers: no confirmed local functional blocker remains for design work. The pinned Docker Semgrep wrapper was unavailable due to a local daemon I/O error; the local Semgrep binary ran the same rules.

Hosted requirements: restricted migration/runtime roles; staged tenant foreign keys and RLS decision; managed PostgreSQL TLS, pool sizing, restore and failure rehearsal; authentication/session mapping; public ingress and shared rate limiting; multi-instance worker/SSE controls; secret handling; monitoring and audit custody; and deployment-specific quality/security review.

Owner/institution approvals: commercial license, branding and private GitHub transfer; historical author metadata; institutional identity, privacy, data retention/deletion and backup expiry; any production references or integrations; provider, model and spending authorization; live inference and billing reconciliation.

GitHub transfer readiness: the local repository has preserved history and lockfile and is suitable for private transfer after owner approval of repository contents, licensing, branding and author metadata. No push was performed.

Replit readiness: architecture remains portable and Replit remains the intended first host. No Replit connection or deployment was made. The app's current local entry point is deliberately fixture-only and loopback-only; the hosted entry point and managed roles, identity, migration, secrets, ingress, budgets, restore and monitoring still need implementation and staging verification. This assignment did not require a new Replit-specific implementation decision.

## Final evidence

- Baseline commit: `85fbe92`.
- Final commit: recorded in the consolidated completion message and Git history.
- SQLite Node tests: 71 total, 62 passed, 9 expected PostgreSQL-only skips, zero failed.
- SQLite browser tests: 12 passed.
- Native PostgreSQL tests: 19 passed, zero failed.
- PostgreSQL browser tests: 12 passed.
- 30-minute fixture soak: 14,344 requests, zero errors, 18.3 MB net RSS growth; detailed metrics above.
- Advisory scan: 171 packages, zero advisories. License scan: passed. Security inventory: 301 historical blobs, 115 index entries and 121 working files, no review items.
- Semgrep: 48 TypeScript source files scanned with four configured local rules; zero findings (local Semgrep 1.188.0 binary; Docker wrapper unavailable).
- External activity: no live inference, institutional integration, source transfer, push, deployment, paid service or expense. Only public dependency advisory metadata was queried.
