# Security closeout and infrastructure hardening

This is the historical closeout record for commit `2ffa8e3`. Its “Remaining limitations by severity” section reflects that earlier state; the current status of pagination, sustained performance and accounting is superseded by [commercial architecture assurance](commercial-architecture-assurance.md).

Baseline commit is `04a34e5`. This increment preserves the local fixture-only entry point and the React, Vite, Express and TypeScript stack. The original audit remains the historical evidence record. This report records the changes and limitations of the closeout increment.

## PostgreSQL architecture

HTTP repositories now return promises on both database engines. PostgreSQL uses node-postgres directly, with six connections by default, at most 24 queued acquisitions, a 1.2-second acquisition deadline, 2-second statement and lock deadlines, and an 8-second transaction deadline. Configuration validates bounded values. Transactions retain one client through AsyncLocalStorage, reject nested transactions and reject work that escapes a completed transaction. Failed network connections are destroyed. SQL statements remain parameterized.

Tenant advisory locks coordinate membership and catalog mutation, job admission and state transitions, and lifecycle actions. Independent tenants can transact on different connections. Sorted multi-tenant lock keys prevent lock-order inversions during permitted fixture management. SQLite uses one serialized asynchronous adapter around its native handle and preserves the same business services. The former blocking worker and Atomics bridge have been removed.

The pool exposes active, idle, queued and rejected counters through a protected diagnostics endpoint. Public liveness has no database dependency. Readiness checks storage and returns 503 on failure. Startup and recovery are awaited, polling avoids overlapping requests, and shutdown stops admission, aborts and awaits local workers, closes HTTP connections and drains storage.

Production managed database destination, service identity, TLS, deployment connection budgets and failover remain hosted validation requirements. Current fixture database configuration only accepts loopback.

## Updated findings register

| Finding | Local disposition | Remaining validation |
| --- | --- | --- |
| AC-01 identity and institution scope | Preserved with asynchronous membership resolution and transaction-time authority checks | Hosted identity mapping and session controls |
| AC-02 database destination | Loopback parser applies before asynchronous pool construction | Approved managed destination and TLS |
| AC-03 source and profile provenance | Awaited policy predicates, exact revisions, historical eligibility and transaction-time publication checks | Authorized live model evaluation |
| AC-04 cancellation and leases | Database-clock leases, atomic transitions and periodic renewal on pooled connections | Multi-host orchestration and managed failure behavior |
| AC-05 blocking database bridge | Replaced by asynchronous repositories with bounded transaction-affine pooling | Hosted pool sizing and capacity |
| AC-06 execution linkage | Campaign linkage remains inside execution admission transaction | Remote side-effect idempotency before integrations |
| AC-07 mutation integrity | Awaited mutation and audit operations commit together | Protected centralized audit custody |
| AC-08 browser state | Existing retry and attachment guards preserved through async service migration | Browser coverage recorded with final evidence |
| AC-09 usage and quota | Explicit UTC boundaries, tenant admission coordination and bounded report pages | Real provider billing reconciliation |
| AC-10 resource bounds | Scoped signed pagination, durable write quotas and bounded request concurrency | Distributed read limits and managed ingress |
| AC-11 repository and rights | License inventory, secret checks and pinned manual CI prepared | Owner confidentiality, commercial license, branding and author-metadata approvals |
| AC-12 operations and lifecycle | Explicit content deletion, retention configuration, bounded exports, offboarding, metrics and logs | Institutional retention decision, backup expiry and managed monitoring |

## Data lifecycle

Owners can delete an attachment or conversation after explicit confirmation. Tenant administrators can delete archived references, configure retention without a default institutional duration, apply that policy, export authorized tenant collections in bounded pages, and offboard an institution. Affected active runs block destructive actions. Erasure removes affected snapshots and derived history content while retaining minimal usage and audit evidence. An inactive institution tombstone prevents fixture initialization from reintroducing offboarded records. Backups are outside the application's data store. Offboarding and retention must include separately authorized backup expiry, legal record holds and deletion verification in managed storage.

No institutional retention period is chosen by the implementation. Import of sensitive institutional material remains subject to approval.

## Observability and trust boundaries

Requests receive server-generated correlation IDs. Structured events contain allowlisted identifiers, methods, status and duration. Headers, request bodies, query values, provider requests and reference text are excluded from diagnostic events. Tenant audit tables remain scoped application evidence and need managed access protection and external custody before hosting.

The browser sends untrusted input through origin, JSON, request admission and membership boundaries. Services intersect membership with skill, assistant, tool and reference scope. Async repositories enforce tenant and actor keys, and write transactions coordinate policy and state. Read-only tools and a reserved-domain mock provider produce bounded results. Lifecycle actions operate behind current authorization and explicit confirmation. External inference and integration transports remain disconnected.

## Readiness and approvals

Private GitHub transfer remains blocked on owner approval of institutional framework data, brand artwork, internal document links, confidentiality throughout history, commercial license disposition and author metadata. No history rewrite or push was performed.

A Replit pilot remains blocked on managed authentication and revocation, public ingress and cookies, production database roles and TLS, deployed tenant isolation, protected audit monitoring, backup and restoration rehearsal, institutional data lifecycle approval, and separately authorized provider destinations, credentials, live evaluations and spending. Local tests cannot establish those outcomes.

## Local measurements and limits

The native PostgreSQL resilience test uses a disposable schema, two pool connections, one queued acquisition, a 150 ms acquisition timeout and 700 ms statement timeout. It seeds 600 synthetic conversations across two tenants. EXPLAIN selects the `conversations_actor_sequence` index for tenant and actor conversation paging. A 400 ms delayed query leaves the HTTP health endpoint responsive. Excess acquisitions reject, a timed-out transaction rolls back, and termination of an active backend is followed by a successful fresh query.

A bounded five-second run uses four readiness clients with 10 ms think time. The measured run issued 1,583 requests, or 316.6 requests per second. Median latency was 2.23 ms, p95 was 3.74 ms, maximum was 18.47 ms, and event-loop p99 delay was 11.82 ms. There were 188 unavailable responses under the deliberately constrained pool. The pool ended with zero active clients, two idle clients and zero waiting clients. RSS rose by approximately 79 MB over the short process-local measurement. This measures short-run allocation and does not establish a memory leak or steady-state memory requirement.

The two-tenant admission/read/upload regression timed 44 requests. Median was 3.3 ms and p95 was 19 ms in the final recorded run. The prior synchronous audit run recorded 6.3 ms median and 14.8 ms p95 for its 44-request workload. These short local runs have different conditions and do not support a throughput or production capacity comparison. Event-loop isolation from intentionally slow database work is established by the new dedicated regression.

The transaction deadline bounds the application callback. Statement and lock timeouts independently bound SQL work. Waiting to acquire tenant locks and rolling back or committing can add to total elapsed time. Managed ingress deadlines and graceful failure under host or network loss still need hosted validation.

## Supply chain and analysis

See [provider boundary](provider-boundary.md), [supply-chain review](supply-chain.md) and [dependency license inventory](dependency-licenses.tsv). The provider tests use reserved mock destinations, bounded payloads, abort handling and capability validation. Native Semgrep Community Edition 1.188.0 was run with network access denied against four repository rules and reported zero findings. Coverage is specific to those rules. The pinned manual CI workflow is prepared, and execution on GitHub remains unverified. A local Docker daemon metadata error prevented testing that workflow's container wrapper. Public dependency metadata contained zero matching advisories for 171 package names. The existing commercial license declaration has been preserved for owner review.

Data lifecycle operation details and backup expiry obligations are recorded in [data lifecycle](data-lifecycle.md). Process-local read rate limits require shared ingress enforcement across hosted replicas. Write counters live in the database and coordinate independently of browser sessions or HTTP processes. Pool queue limits also bound readiness traffic under saturation. Metrics and audit are local interfaces awaiting an approved managed monitoring destination.

## Final verification record

The SQLite application suite passed 61 tests with eight PostgreSQL-only cases skipped when no disposable database URL was supplied. The native PostgreSQL combined suite passed 17 tests, including collection paging, cross-session mutation quotas, lifecycle actions, migrations, admission races, interrupted workers, pool exhaustion, connection recovery and performance checks. The two browser suites passed 12 tests each on SQLite and PostgreSQL, covering all 14 application modules at desktop, tablet and mobile widths and typed lifecycle confirmation.

Independent reviews produced permanent regressions for a quota reduction while admission waits and for authorization changing between optimistic output inspection and transactional publication. Both pass. Repository analysis and negative tests preserve the original audit safeguards while using asynchronous repositories.

A separate paging plan test with 16,000 synthetic conversations used `conversations_actor_sequence`, returned at most 30 rows, and recorded 0.159 ms planning and 0.036 ms execution in the recorded run. Measurements vary with local contention. The sustained-load evidence above records a representative completed run. It includes deliberate overload errors, and those errors are part of the observed outcome.

The final implementation commit and clean-checkout verification are identified in the project record and delivery message. Managed CI, long-duration soak behavior, managed database downtime and hosted controls retain unverified status.

The shared browser-test server uses explicit synthetic automation write budgets of 600 actor and 1,200 tenant mutation requests per minute, plus read-inclusive budgets of 2,000 actor, 4,000 tenant and 6,000 process weighted requests per minute because the complete suite drives repeated administrator mutations through one identity. Application defaults remain 120 and 400. Dedicated negative quota tests use lower explicit budgets and verify rejection across sessions and endpoints. Initial full browser runs hit the default write budget on the final campaign case, and the test workload configuration was then recorded explicitly.

## Remaining limitations by severity

- High before hosting, unverified hosted authentication, ingress, managed database privileges and tenant isolation must pass the recorded pilot gates.
- Medium, read-rate enforcement is process-local and follows identity authentication. Managed ingress must provide shared limits and protect the authentication boundary across replicas.
- Medium, the bounded five-second stress run measured storage-unavailable responses and RSS growth under a deliberately tiny pool. A sustained soak, sizing and managed failure rehearsal remain necessary.
- Medium, usage grouping bounds aggregation to 10,000 execution records and pages the groups. Its sequence watermark excludes new records, while in-flight settlement can change their amounts. Settled records are required for reconciled reporting.
- Medium, operational logs and audit data await protected managed custody and backup expiry enforcement. Content removal from the live database does not remove historic backups.
- Low, title substring searches can scan matching owner or tenant records. The supplied index-plan checks cover ordered paging. Broader representative query tuning remains open.

Catalog admission now bounds managed references, revisions, skill versions and assistant versions. Paging cursors require a shared deployment-managed signing secret of at least 32 bytes for consistent use across processes. Fixture-generated keys expire at process restart. These limits are application controls and need institution-approved operational settings before hosting.

**Git and reproducibility.** The baseline is `04a34e5`, and the verified implementation is `2ffa8e3`. A fresh local clone of that implementation installed offline from the lockfile with package scripts disabled and passed the build, 61 application checks and 12 SQLite browser scenarios. The final documentation closeout commit contains this evidence and a whitespace-only SQL translator cleanup. No source transfer or deployment was performed. The repository scanner reported zero signature matches across 298 historical blobs and 115 index and working files before the final evidence update.
