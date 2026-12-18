# Project record

## Status

Sandbox V1 implements seven sections and three Marketing skills. The initial data set is synthetic. The feasibility study, approved platform branding and approved institutional content were unavailable in the inspected project locations. The full seven-domain institutional framework remains product context.

## Decisions

- Use TypeScript throughout. React and Vite build the SPA, Express provides same-origin HTTP, and SQLite supplies transactional local persistence through Node 24. Keep the storage boundary replaceable for PostgreSQL.
- Separate Codex skills in `.agents/skills` from versioned application packages in `skills`. Runtime routing is deterministic. The bounded workflow chains selected skills in registry order and exposes only a read-only knowledge lookup. Tenant and role checks derive from server identity. User prompts and references are treated as untrusted model inputs.
- Provide fixture and OpenAI adapters with a common result and metering contract. Bound provider context, timeout, output and concurrent execution. Reserve estimated live cost transactionally before dispatch. Record invocations, duration, outcome and model-returned token usage when available.
- Separate local and future production environment templates. Keep secrets, build output, and databases out of Git.

## Provisional design standards

Use a navy sidebar, cobalt actions, neutral surfaces, system sans-serif type, and a compact responsive grid. Keep one primary action visible near each task. Use visible labels, strong focus indicators, textual statuses and native controls. Reserve synthetic/live labels for places where they change interpretation. Branding is provisional.

## Toolkit

| Area | Discoverable skills |
| --- | --- |
| Coordination and skill creation | `acuity-project-manager`, `skill-creator` |
| Verification and methodology | `superpowers:verification-before-completion`, `playwright` |
| Architecture | `mattpocock-skills:codebase-design`, `mattpocock-skills:domain-modeling` |
| API and engineering | `agent-skills:api-and-interface-design`, `agent-skills:security-and-hardening` |
| Design and web implementation | `ui-ux-pro-max`, `frontend-design`, `build-web-apps:frontend-app-builder`, `impeccable` |
| Handoff | `figma:figma-spec` |
| React, composition and accessibility | `build-web-apps:react-best-practices`, `vercel-composition-patterns`, `web-design-guidelines` |
| AI runtime and API | `agent-skills:context-engineering`, `openai-docs`, `openai-developers:agents` |
| Integrations and data | `mcp-builder`, `build-web-apps:supabase-postgres-best-practices` |
| Security and diagnostics | `security-best-practices`, `audit-context-building:audit-context-building`, `sentry:sentry-get-started` when authorized |

## Next work

1. Obtain approved institutional references and run a live smoke test with an authorized API project and explicit budget.
2. Integrate institutional identity, provision tenants, and move production storage to PostgreSQL with auditable isolation.
3. Add an approved read-only research integration with traceable citations, permission checks and separate tool cost controls.
4. Add governance for knowledge and skill versions, automated task quality evaluations, and retention controls.

## Known limitations

The demo identity is shared by browsers that can reach the loopback process. Knowledge ingestion uses synthetic seed records. No external research or publishing is enabled. The list and usage views cover up to 100 recent executions for the current actor. Failed requests can have unknown provider usage. Activity and usage require refresh after actions from another browser window.

## Verified milestone

- Initialized a local Git repository and validated the Codex manager skill and all three application skill packages.
- TypeScript check and Vite build passed. Six runtime tests passed, covering discovery, chaining, tenant and role boundaries, persistent audit history, invalid requests, mocked OpenAI usage, and concurrency and budget limits.
- Two Chrome Playwright tests passed, covering all seven sections, a three-skill task, source attribution, reload persistence, mobile navigation, keyboard focus and failure feedback. Reviewed the rendered desktop and mobile screenshots and ran the Impeccable detector with zero findings.
- Verified that the local server serves the fixture environment. Live OpenAI calls were not made. npm audit reported zero known vulnerabilities at verification time.

## V1.1 decisions and scope

- Retain React/Vite, Express, TypeScript and SQLite. Keep catalog storage, tool/retrieval dispatch, runtime execution and provider transport behind separate modules. The schema adds tenant-owned governance tables and actor-owned conversations without rewriting V1 execution rows.
- Skill lifecycle is draft → approved → active. Active is a pointer to an immutable approved version. Prior approved versions remain available for rollback. Repository packages are baselines and tenant-managed overrides are authoritative once edited. Reference revisions are immutable and the latest approved revision for an associated reference ID is used at runtime. Execution traces retain the versioned source text used for that run.
- Use the supplied gears asset in the sidebar. Keep the existing provisional palette and reduce the overview banner to a compact runtime summary. The asset alone does not establish an official platform brand standard.
- V1.1 always starts in fixture mode. A separate OpenAI adapter accepts only an explicitly injected transport. Tests inject local mocks. The provider readiness screen displays presence as a boolean and leaves connection status disconnected. No live connections, model calls or paid services were used.
- The fixed demo identity remains local-only. The external integration registry records boundaries and disconnected status. No feasibility study or approved institutional reference material was supplied for this sprint. Consult the prior V1 record for the original search scope.

## V1.1 outstanding work

1. Before live integration, obtain explicit authorization and approved data handling requirements, then follow the readiness checklist in README.
2. Introduce institutional authentication, account provisioning, staff/tenant administration, retention, and a PostgreSQL adapter before deployment.
3. Evaluate conversation attachments and a safe import/review workflow for more file formats. Current text import belongs to Knowledge Base.
4. Add an approved read-only external integration, larger-scale retrieval, and streaming transport only when a concrete use case and authorization exist.

## V1.1 verification

- TypeScript/Vite build, 11 runtime tests and 3 Chrome Playwright tests passed.
- Browser lifecycle covered importing and approving a reference, creating and validating a Parent-domain skill with authorized roles, testing it with local tools, approving and activating, invoking it in a conversation, revising it and rolling back. Also verified conversation rename/reopen and follow-up context, result download, mobile navigation, error feedback and persisted sidebar collapse.
- Runtime coverage included cross-tenant and cross-actor denial, approval and role restrictions, immutable versions, duplicate suppression, cancellation, concurrent reservation and budget enforcement, and offline adapter success, malformed responses, invalid tool and usage data, authorization errors, throttling, timeout and retry outcomes.
- Playwright started the real entry point with a deliberately conflicting mode setting and no key. Fixture execution still worked and Provider Readiness reported the disabled live mode. Desktop and mobile renders were reviewed. Impeccable reported zero detector findings.
- The live local smoke check on port 4173 returned seven domains, three active baseline skills and a disconnected provider.

## V1.2 study and architecture decisions

The [Acuity Agentic AI Comprehensive Feasibility Study, December 1, 2026](https://docs.google.com/document/d/1TPM4KvUSFIvANOMedLb9s6OLWPReKLko34kepVj9pOg/edit) was read through the authorized Google Drive connector. It recommends a shared multi-tenant platform, role-scoped workspaces, modular provider adapters, and a synthetic-first rollout starting in marketing and enrollment. It calls for least-privilege tools, tenant and field controls, audit trails, egress restrictions, spending limits, and human approval for consequential actions. It also separates proposed evaluation targets from measured pilot evidence. This sprint uses fixture-only execution, read-only tools, role-checked access, audit records, and offline evaluation. Consequential transactions remain a future governed workflow.

V1.1 already registered new skills dynamically, but marketing fixture responses and automatic fallback were tied to built-in names. Planning now resolves approved exact versions and dependencies separately from execution, and examples and fallback routing live in package metadata. Versioned instructions and the planned sequence are stored with new executions. Adapter requests separate the current task and structured skill from bounded same-conversation excerpts, approved reference snippets and earlier outputs. The server identity controls retrieval and is kept out of provider inputs.

The local queue persists transitions and preserves completed sections on a later step failure. Startup recovers interrupted executions for a single worker per SQLite file. SQLite stays in place, and planning, context assembly, execution, job admission and lab storage remain separately replaceable. The lab stores scenario revisions and result snapshots, and retains deterministic evidence separately from any future model assessment or attributed human review.

## V1.2 remaining work

- Obtain provider, data and budget authorization before implementing a live transport or running a provider smoke test. Validate model quality, billing and production behavior separately.
- Replace the synthetic identity before deployment. Verify institutional user/tenant/field access, supported storage rollback and restore, security monitoring, retention and release approval against the study.
- Design streaming and worker leasing before running multiple processes against a shared database. Model-assisted assessment, human review workflows, semantic retrieval and summarization remain deferred.

## V1.2 verification

- Build, 17 runtime tests and four Chrome Playwright tests passed. The new fixture tests covered immutable plan snapshots, exact dependencies and administrator approval, queue deduplication, timeouts, recovery, concurrent budget enforcement, and failures at every position of a three-step workflow.
- Synthetic multi-tenant tests checked scoped references, conversation isolation, access to executions and evaluations, and administrator-only evaluation management. Evaluation tests persisted scenario revisions, compared two exact skill versions, and retained both passing and failing assertions.
- The mocked OpenAI adapter exercised output schema checks, usage and cached-token decoding, error normalization and one bounded retry. Chrome ran the fixture app with a conflicting live-mode setting, created and invoked a Parent-domain skill through Studio, verified scenario suite/export and reviewed mobile rendering. Impeccable reported no detector findings.
- No live AI provider requests were made. Readiness still shows disconnected. The study was read through the authorized Google Drive connector only.

## Standing hosting decision

Codex remains the development environment. Replit is the initial hosting target for the application, managed PostgreSQL, authentication and managed AI integrations, with future import from private GitHub. Continue local fixture work on the existing stack. The hosting decision, remaining adapter work and migration plan are recorded in [hosting and migrations](migrations/README.md).

Portability increment verified with 19 runtime tests, TypeScript checking without emit, and four Chrome tests against the existing frontend build and an isolated fixture server. SQLite migration tested against a legacy database. The PostgreSQL baseline and future adapter await PostgreSQL validation. The original local app stayed up throughout verification.

## V1.2 acceptance review and closeout

Reviewed at `08817de`.

| Criterion | Baseline | Final evidence |
| --- | --- | --- |
| Register and invoke a new institutional skill | Implemented | Browser creates and invokes a Parent-domain skill, revises it, then activates its earlier version. Runtime tests cover exact dependencies, role and approval gates, and retained instructions. |
| Create, run, retain, and compare evaluation scenarios | Partial | Existing suite and retention now include tenant-scoped history pagination and filtering, retained version comparison for the same scenario revision, and explicit reporting of work deferred by capacity. |
| Context and institutional isolation | Partial | Bounded retrieval and tenant/actor scoping existed. Admission now captures the conversation and approved reference revision inputs for the execution. Evaluation citations use the recorded tool provenance. |
| Partial failures, cancellation, concurrency and budgets | Partial | Existing server protections are retained. The Workspace now reuses its request identifier after a lost response instead of creating another execution. |
| Skill, tool, knowledge, evaluation and usage access | Implemented | Added scoped history, reference snapshot and usage isolation regressions to the existing permission tests. |
| Preserve V1.1 and keep inference offline | Implemented | Application lifecycle browser tests and mock transport checks remain in the suite. No provider or external integrations were activated. |

The PostgreSQL repository adapter and migration validation remain a prioritized hosting prerequisite. Production identity, multi-worker execution, streaming, semantic retrieval, model-assisted evaluation and a human review workflow remain outside this fixture milestone.

Closeout checks passed: build, 22 runtime tests, five Chrome tests, and Impeccable detector. The browser exercised a deliberately lost response and showed one execution, and compared a passing and failing assertion against two exact Parent-domain skill versions. The fixture milestone has no outstanding functional acceptance criterion. Retry keys are retained in the Workspace until page reload, and local recovery still requires a single worker per SQLite database.

## Consolidated V1 implementation

The prior feasibility study and approved skills-first architecture remain the institutional baseline. All seven domains carry the specified totals of 82 functions and 30 proposed positions. Exact individual names and authoritative operational rules were not provided for this implementation.

- Institutions, role-bearing memberships, domain configuration and versioned assistant profiles are managed in the local Control Center. Workspace admission and step execution enforce active institution, member, role, profile, skill, reference and tool scope. Institutions, users and assistant profiles have transactional execution limits. Reporting groups local execution records by user, profile, domain, skill, provider, model, execution or UTC day within the current tenant.
- Studio imports bounded single-file Agent Skills packages as drafts and provides version comparison, approval, activation, retirement and rollback. Knowledge supports role scoping and reversible archives. Representative packages cover audience and keyword analysis, outreach, attribution, parent onboarding and administrative reporting. The Workspace supports search, archive/restore and request recovery across reloads without storing the task body in session storage.
- Assistant evaluations retain the exact profile and skill versions. Human decisions and rationales are recorded separately from deterministic assertions. The marketing workflow completes governed local drafting, human approval, referral issuance, mock inquiry and enrollment, deterministic attribution and reporting. See [workflow notes](docs/workflow.md).
- Validated three migrations, the execution and quota repository, concurrent admission, tenant constraints, and historical fixture transfer/rollback against disposable local PostgreSQL 16. Remaining app repositories and deployment selection still use SQLite and require the next portability increment.
- Prioritized next work: complete PostgreSQL app wiring and repeat full repository contract tests, integrate authorized institutional identity and private deployment, then validate approved providers and external contracts. ZIP or asset bundle imports, workspace attachments, detailed institutional function names, configurable role definitions, production worker leases and model-quality or streaming validation remain open. No live inference, paid infrastructure, or production data was used.

Consolidated verification: 32 application tests, eight Chrome Playwright tests, and four native PostgreSQL 16 tests passed. The production asset build and TypeScript checks passed. Desktop, mobile and tablet-size checks exercised the established responsive app. The test suite covered direct backend denial of forged roles and tenants, revocation, domain disablement, unauthorized tool actions, duplicate submissions across reload, and non-execution of instructions embedded in references. No third-party security or regulatory certification is claimed.

## Final local release candidate

- Added a shared PostgreSQL-backed HTTP path while retaining SQLite. Verified workload behavior with the same Chromium tests on both engines. PostgreSQL tests exercise worker termination, cross-worker cancellation and database-level snapshot restoration.
- The domain registry is transcribed from the local Acuity Seven Domain Framework presentation. It displays all 82 named functions, seven named manager role groups and 30 allocated positions, and supports institution-specific member and assistant associations.
- Added replaceable authentication, production fixture guards, scoped text attachments, bounded ZIP skill packages, fixture task progress events and a ten-scenario Marketing Assistant pilot.
- See [release evidence and gates](docs/release-candidate.md), [security checks](docs/security.md), and the [Replit handoff](migrations/README.md). The fixture bridge uses one PostgreSQL connection per HTTP process. A hosted throughput review, real production identity, managed backup/export validation and authorized provider testing remain open.

Release verification on December 7, 2026: 36 application tests, 11 Chromium tests on SQLite, 11 Chromium tests on PostgreSQL, and six native PostgreSQL tests passed. The clean local clone installed from the lockfile offline, passed the application suite and build, seeded a new database, and answered readiness and governance HTTP checks. The visual matrix covered 14 modules at desktop, tablet and mobile widths. A targeted Git history scan returned no matches for common dedicated private-key and service-token signatures.

## Pre-migration security audit — December 7, 2026

Audited `73ac069` and implemented the corrective changes in `f47aaf8`. The [security audit](docs/pre-migration-security-audit.md) contains the HTTP surface, threat model, standards matrix, findings, regression evidence, public advisory results, and [SBOM](docs/security-sbom.cdx.json). The local fixture passes 43 application tests, 11 browser tests on each database, and six native PostgreSQL integration tests. Two new authorization tests also failed when run against the baseline, confirming the original behavior.

The prioritized backlog is:

1. Obtain owner authorization for institutional information, branding, repository licensing, private source transfer and historical author metadata. Keep transfer blocked pending the review.
2. Replace synchronous PostgreSQL bridge calls with asynchronous, bounded, transaction-affine repository operations. Validate pool behavior, database role separation and migration/restore against disposable databases before managed infrastructure.
3. Validate managed identity and session revocation, HTTPS ingress, production tenant and field isolation, rate limiting, monitoring and security log custody. Set approved retention and deletion rules.
4. Authorize provider, model and spending separately. Validate egress constraints, provider response and estimated versus billed usage, live evaluation and human review for consequential actions. Preserve the fixture and test modes.

## Security closeout and commercial infrastructure hardening

Continued from `04a34e5`. Application repositories now use asynchronous storage, a bounded PostgreSQL pool and connection-scoped tenant transactions. The blocking PostgreSQL worker bridge is removed. SQLite shares the same service logic through a serialized asynchronous adapter. Added signed scoped collection cursors, durable mutation quotas, request backpressure, explicit lifecycle confirmation and retention configuration, bounded institutional exports, offboarding tombstones, correlation logs, diagnostics and connection recovery checks.

See [security closeout](docs/security-closeout.md) for findings AC-01 through AC-12, actual performance conditions, license and analysis records, and release gates. Private transfer continues to require owner confidentiality, branding, framework, license and author metadata approval. Hosted identity, ingress, database service permissions and TLS, backup expiry and restore, monitoring custody, sensitive-data policy and separately authorized live providers remain open.

Closeout implementation commit `2ffa8e3` passed the build, 61 SQLite/application checks, 17 disposable native PostgreSQL checks and 12 browser scenarios on each database. Eight PostgreSQL-only cases skip in the default SQLite command and are exercised with the dedicated database variables. A fresh local clone installed from the lockfile offline with scripts disabled and repeated the complete build, application and SQLite browser verification. The documentation closeout commit is the final recorded head.

## Commercial architecture assurance increment from `85fbe92`

This assignment adds [architecture and trust-boundary records](docs/architecture.md), a [current HTTP API inventory](docs/api-inventory.md), and a [usage accounting boundary](docs/usage-accounting.md). PostgreSQL migration 008 and SQLite migration 6 add an append-only microdollar usage ledger with tenant-scoped HMAC subject pseudonyms, idempotent event keys, rate-card hashes, reservation/release/usage/provider-reported event separation and synthetic-only reconciliation. The former 10,000 execution reporting cutoff is removed; aggregate reports state the provisional basis and distinguish reported usage from invoice or charge data. Offboarding preserves minimal tenant metering evidence while the HMAC subject avoids storing a raw user ID.

The local application still rejects production startup. Selecting PostgreSQL locally now requires a stable 32-byte `ACUITY_USAGE_PSEUDONYM_SECRET`; the SQLite fixture-only fallback is not suitable for institutional data. The PostgreSQL runtime/migration role still owns the tables and can defeat append-only triggers. Before hosted data, split migration and runtime roles, scope grants, test RLS with trusted tenant context, and stage missing core tenant foreign keys against historical rows and transfer order. These are explicit architecture gates rather than claimed completed controls.

Independent tenant, database, runtime, reliability, accounting, quality/operations and architecture reviews found no reproduced cross-tenant escape or async transaction leak. They confirmed and drove fixes for usage cutoff, idempotency scope, malformed reconciliation inputs, HMAC pseudonymization, durable reconciliation audit, ledger transfer/immutability, and consistent reporting. Structural refactors of the large `Store` and `createApp` modules remain candidates only when isolated against existing service contracts.

`npm run soak:local` is a bounded, configurable three-tenant synthetic read workload with 3,000 execution history records by default, 12 clients, 1.5-second think-time, 30-minute maximum duration, bounded 100,000-sample latency reservoir, event-loop delay, CPU and memory capture, and SQLite queue metrics. It supports deliberate overload through zero think-time and configured concurrency, where 429 errors are expected. PostgreSQL indexing evidence remains the separate 16,000-row keyset test. See [commercial architecture assurance](docs/commercial-architecture-assurance.md) for the final run measurements, verification, unresolved gates and recommendation.

### Prioritized architecture backlog

1. Before institutional data, stage missing tenant foreign keys after orphan and transfer review; split migration/runtime roles; prove tenant-context coverage and evaluate RLS with deployed credentials.
2. Complete a local migration-role/runtime-role privilege rehearsal and repeat pool, restore, and failure tests with the final managed PostgreSQL configuration.
3. Obtain owner and institution approval for licensing, branding, private repository transfer, historical author metadata, identity/session mapping, retention, deletion, backups, audit custody and privacy terms.
4. Authorize the model, provider endpoint and spend separately; implement approved external usage/billing reconciliation and quality evaluation only after provider authorization.
5. Validate managed ingress and distributed read/SSE limits, multi-instance workers, observability, recovery, capacity and operational runbooks in an approved staging environment.
6. Defer broader `Store` and `createApp` decomposition until a concrete change can be isolated behind the existing tested service and repository contracts.

## Final database integrity and defense-in-depth closeout — December 8, 2026

This section supersedes the database-role and tenant-isolation backlog above for the local V1.2 scope. Starting commit: `df7c13a87b439ac0420a5107f7cb3c67b450fcb1`.

- Added PostgreSQL role bootstrap and migration 009: separate owner, migrator, runtime, reporting, backup and recovery identities; role normalization and membership validation; least-privilege grants; forced tenant RLS; signed, expiring transaction-local tenant context; and missing tenant foreign keys. The usage ledger is append-only for runtime access through a bounded `SECURITY DEFINER` writer; release and reservation updates serialize under per-tenant and per-execution locks. Lifecycle offboarding rejects unreconciled outstanding reservations.
- The PostgreSQL application now requires a checked `acuity_runtime` login plus a separate read-only `acuity_reporting` connection. Startup rejects unexpected role attributes, memberships and schema/database creation privileges. `.env.example`, startup configuration and migration documentation describe both credentials and migration setup.
- Regression coverage verifies forged, missing and expired tenant scopes, cross-tenant reads and invalid relationships, role escalation, read-only reporting and backup, recovery membership, ledger mutation and idempotency conflicts, over-release, and concurrent release races. Application behavior remains fixture-only; no external integrations or live inference were used.
- Dedicated PostgreSQL 16 verification passed 20/20 database tests and 12/12 browser scenarios using restricted runtime and reporting logins. The standard `npm run verify` passed the build, 62 application tests (10 PostgreSQL-only tests skipped in the SQLite default command and run in the dedicated PostgreSQL harness), and 12/12 SQLite browser scenarios. A no-hardlinks fresh clone installed 126 packages from the cache with `npm ci --offline --ignore-scripts` (zero dependency audit findings), then passed the same verification and the 20/20 PostgreSQL database tests. The pinned local Semgrep engine evaluated 99 rules across 66 targets with zero findings; the secret inventory reported no findings. Independent security review reported no remaining actionable integrity defect in scope.
- Full local PostgreSQL soak: 30 minutes, 12 synthetic clients, three tenants, 1,000 execution records and 250 conversations per tenant, 1.5-second think time; 14,264 requests at 7.92 requests/second, 410 fixture executions, 304 reconciliations, 106 cancellations, 156 reference writes, and zero errors. Latency p50/p95/p99/max was 9.30/54.20/94.19/234.97 ms. RSS sampled 134.6–249.9 MB (initial 142.0 MB, final 185.2 MB); heap sampled 20.6–90.8 MB (initial 31.1 MB, final 31.2 MB). Event-loop delay p50/p95/p99/max was 21.05/21.81/22.12/107.94 ms. Pool waiters and rejected acquisitions stayed at zero; PostgreSQL backend CPU averaged 7.53% and peaked at 40.2%. Environment: Node 24.14.0, 10 logical CPUs, 16 GiB RAM, PostgreSQL 16.16 (`max_connections=100`, `shared_buffers=128MB`, `work_mem=4MB`, `synchronous_commit=on`). This is a local fixture soak, not a hosted capacity claim.
- The Docker-based security wrapper could not run because the local Docker metadata database returned an I/O error. Its pinned upstream rules ran successfully through the installed local Semgrep engine instead; repeat Docker execution when the local container runtime is healthy. Replit-managed role behavior, hosted backup/restore, and migration permissions remain unverified. Replit may not provide the `SECURITY DEFINER` function, trigger, grant or role controls used here; the hosted database must be checked before migration or institutional data.
- Remaining owner actions: approve institutional data/privacy/retention terms, identity mapping, licensing/branding and private repository transfer; verify Replit's actual database privileges, migration and restore behavior; and separately authorize any provider or spending. No deployment, external-system connection, paid service or live AI inference was performed.

## Replit compatibility and hosted readiness increment — December 8, 2026

Starting commit: `715ff7b9a76110c8893236a21084cc922504f7b5`. Added the [Replit readiness assessment](docs/replit-readiness.md), dedicated hosted startup/configuration, strict managed/external PostgreSQL URL profiles, issuer-verified authentication adapter contract, mocked AI transport contract, read-only database preflight and post-migration security verifier, explicitly gated disposable probe, generic non-proprietary compatibility package, Replit project files, migration instructions and persistent project guardrails. Normal app startup remains fixture-only; migrations never run on app startup. No Replit, identity, provider, external database or paid service was connected; nothing was deployed or transferred.

Local verification on Node 24.14.0: offline clean `npm ci --offline --ignore-scripts` installed 126 packages with zero reported vulnerabilities; TypeScript/Vite production build passed; `npm run verify` passed build, 68 application tests (11 PostgreSQL-dependent skips) and all 12 Chromium browser tests; all six hosted-readiness mock/HTTP tests passed. The PostgreSQL suite reported 10 skips because no local URL was configured. `.replit` TOML and portable shell syntax parsed, and `git diff --check` passed. The preflight, active disposable probe, PostgreSQL migration/verification suites and PostgreSQL browser regressions could not execute because `ACUITY_LOCAL_POSTGRES_URL` is not configured and the Docker daemon failed with an I/O error while preparing a local PostgreSQL 16 container. The preflight correctly refused to run without an explicit target URL. Linux execution and actual Replit module/runtime behavior remain unverified.

Current gates: install and exercise the generic capability package in an authorized isolated Replit test project; verify role-creation privileges, migration 009 objects, pgcrypto, triggers, forced RLS, grants, TLS and connection pooling against actual hosted credentials; run PostgreSQL and browser regressions on a disposable PostgreSQL 16 instance; implement and validate an owner-approved Clerk adapter; confirm managed AI protocol/model behavior before writing an adapter; then rehearse backup restore, ingress and graceful shutdown in an authorized staging deployment. The safest initial topology remains one Reserved VM. No production compatibility claim is made.

## Replit compatibility verification closeout — December 8, 2026

Continued from `d008f6d208c8d8c7a22c2bdc7258f383ec2436fc`. Recreated native PostgreSQL 16.16 without Docker in an isolated temporary data directory, bound only to loopback, with five distinct synthetic test databases. `npm run test:postgres:strict` passed the complete application suite (83/83, zero skips), dedicated PostgreSQL regression suite (10/10, zero skips), and PostgreSQL browser suite (12/12, zero skips). It validates all five database bootstraps, migration versions 001–009, runtime/reporting roles, forced RLS, tenant context, SECURITY DEFINER functions, and ledger privileges/triggers before running tests. The strict command requires explicit disposable-database confirmation and fails on missing databases or skipped tests.

The explicit external-profile migration command applied `[1,2,3,4,5,6,7,8,9]` to a newly created local database over TLS with `sslmode=verify-full`; `npm run postgres:verify` passed role separation, migration history, pgcrypto, runtime/reporting privilege checks, RLS, tenant context, and append-only ledger controls. Backup restoration remains reported unverified because local SQL cannot verify provider backup policy. Hosted-start tests passed with restricted runtime/reporting roles and a synthetic issuer/session: valid identity reached protected application data, invalid/missing identity was denied, readiness and HTTPS headers passed, startup refused missing forced RLS before listening, startup refused missing configuration, and SIGTERM drained and stopped successfully.

The standalone generic package at `compat/replit-postgres` and independent archive `compat/replit-postgres-compatibility.zip` were inspected for organization data, proprietary source and credentials. Its read-only preflight distinguished full-role capability from a deliberately restricted login; active checks passed on a fresh database and reported role creation unsupported on the restricted one. Both active probes rolled back all temporary objects and extensions. Guards refused an existing migrated application database. Credential-output scans were clean.

Linux execution remains unverified: the available Docker engine failed on its containerd metadata store; it was not repaired. No Replit project was connected, no source was transferred or deployed, and no AI inference or paid infrastructure was used. The authorized Replit test gate and required permissions/expense categories are detailed in [docs/replit-readiness.md](docs/replit-readiness.md).

## Isolated Render and Clerk adaptation — December 8, 2026

Prepared in local branch `codex/render-hosted-adapter` from the existing private repository. Added a Clerk Express verifier, Clerk React sign-in and organization selection, a separate Render-internal PostgreSQL TLS profile, and a Render deployment guide. Clerk `orgId` and `userId` are only identity keys; Acuity database membership and roles remain authoritative. Local fixture startup and the existing Replit profile remain separate. No source was pushed, no Render service or database was changed, no Clerk instance was connected, and no deployment was performed.

Open gates: build/type check and security-focused regressions; validate Render PostgreSQL 16 role, `pgcrypto`, ownership, function, trigger, forced RLS and TLS behavior against a disposable database; configure a Clerk test instance with exact allowed origins and organization policy; define an owner-reviewed first-institution/administrator provisioning procedure; and run staging on a separate Render service before production. These controls are unverified and must not be described as production-ready.

## Spatial interface refinement

The integrated spatial shell uses the [Acuity interface system](docs/interface-system.md) for typography, material hierarchy and operational controls. See that guide for the local verification record and remaining visual and release gates.

## Local public research prototype — December 17, 2026

Continued the existing `design/spatial-creative-engineering` checkout; preserved pre-existing uncommitted graphics/design work. Owner-authorized public research and local Ollama inference are a scoped exception to the earlier fixture-only research status. Added an in-memory local-only research router and existing-shell page: SearXNG public-query candidates, bounded robots-aware static capture, structured DOM evidence and exact mailto targets, local `qwen3.5:4b` schema output with thinking off, code field validation and human review/export. The normal workspace provider remains fixture-only; hosted entry points do not install the research router. No authorization logic, database schema, production configuration, profile persistence, map integration, push or deployment changed.

Build passed; 10 research regressions passed; full runtime suite: 96 passed, 12 PostgreSQL-dependent tests skipped, no failures; all 38 existing Chrome tests passed on disposable SQLite. Manual Chrome research flow and final HTTP diagnostics/search/selected capture/local inference/review were exercised on port 4193 with a separate synthetic SQLite file. Real HTTP denials returned 403 for foreign Origin and 400 for unselected loopback targets/excess candidates. The final live leadership capture returned one supported Mike Osthimer proposal with exact card mailto evidence; the same site had a failed `/about` fetch. Build retains existing chunk/directive warnings; browser console has shell data-image CSP blocks and a missing favicon response. PostgreSQL strict/browser, hosted identity and release certification were not exercised.

Five fresh public HTML fixtures include source/retrieval metadata and 54 annotated unique names; the earlier evaluation snapshots were unavailable. Offline capture/validation supports 53/54 names and blocks all 54 deliberately fabricated email claims. Actual five-page local Qwen output, revalidated with final field rules: Faith 3/3 annotated names; Calvary 7/7; RiverLakes 18/18 with one withheld role; FUMC 0/10 with three withheld fields; CAPK Foundation 3/16 with 26 withheld fields. Total 31/54 names supported, 23 missed, 30 fields withheld. These are measured small-sample results, not production recall. Saved five-page responses were revalidated after final parser/validation refinements; all five inferences were not repeated after those refinements. Final HTTP workflow was repeated.

See `docs/local-research.md` for limits/commands and the chat's `outputs/research-audit.md` for raw evidence and screenshots. Next work: improve bounded card-focused inference and FUMC line structure, calibrate missed-record detection and DOM association, add controlled-network tests for timeout/size/robots variants, and repeat the five-site model benchmark before expanding coverage. JavaScript-only records, OCR/PDFs, external CSS visibility, IPv6-only sites, multi-user research jobs and durable task dashboards remain unsupported. Human review is required; general/individual contacts stay separate and unsupported fields stay blank.

Local security inventory scanned 821 historical blobs, 324 index entries and 667 working files. It reported 13 machine-path flags and four credential-URL review flags (three existing test files plus the deliberately invalid synthetic `user:pass@example.org` research URL test). It is not a clean release gate. No actual local-service credential was read, added or emitted. Source transfer remains unauthorized.

## Research capture recovery and interface correction — December 17, 2026

Addressed owner-reported three-selection limit, long invisible capture, lost state on reload, “Research busy,” unstyled controls and absent primary navigation. Research is now a primary destination (and in mobile Explore), uses existing interface tokens/shared controls with compact candidate and evidence tables, loads up to ten public search pages and accepts up to 50 selected sites sequentially. New searches can run alongside a capture. The route returns 202 immediately, retains current capture/query/progress/results in local memory, exposes revision/session-aware polling and supports cancellation with partial evidence. Per-site failure isolation, abort propagation to public fetch/local inference, 90-second crawl budgets, a 30-minute session budget and shutdown cancellation replace the global busy boolean. No permanent profiles, database/schema changes, hosted inference, authorization changes, push or deployment.

The recovery test first failed with state HTTP 404, then passed. Build passed; research regressions 13/13; full suite 99 passed, 12 PostgreSQL-dependent skips, no failures; all 38 existing Chrome tests passed after the main change, followed by all 11 focused navigation tests after the header adjustment. Later session/query refinements passed unit/build and live HTTP checks. Real SearXNG returned 20 candidates then 40 distinct URLs with page two. Real five-site Chrome capture survived reload with the same ID and cancelled successfully. Real cancellation during Qwen extraction retained three captured pages, allowed another search and a later capture completed. The final Calvary capture returned 202 in 5 ms and one supported contact; extraction recall limitations remain, and the prior five-page model benchmark was not rerun. Desktop header bounds checked from 1001–1920 px; 390 px mobile had no document overflow and exposed Research in Explore. Report/screenshots/raw states are in the chat's `outputs/research-recovery-audit.md`.

Current scope: session state survives page reload but clears on server restart; a new capture replaces the previous batch, so export first. Fifty sites per capture, ten search pages, four pages per site, static HTML and model time budgets remain explicit local limits. No complete directory or complete staff coverage claim. PostgreSQL/hosted release gates remain unverified for this increment. Existing shell favicon/CSP console findings remain.

## Research queue growth, source filtering and evidence quality — December 17, 2026

Removed the fixed 50-site goal cap, ten-search-page cap and application truncation of returned SearXNG page results. Candidates can be appended across searches to a retained, deduplicated queue while it runs; prior evidence is retained. One sequential worker preserves pacing. Thirty-minute processing windows pause unfinished work and can be resumed. Source filters distinguish website candidates (not confirmed official sites), directories, social profiles, posts/videos and documents, with text/domain filtering and website grouping. Documents remain unsupported. No durable task/profile persistence, authorization/schema or production configuration change.

Improved static staff-line boundaries, footer/organization separation, exact phone/mailto evidence and card-heading name ownership. Local Qwen now receives small batches with a retry for unmatched recognized staff cards. Code withholds unsupported/conflicting identity, role, email and other fields; coverage and missing emails are explicit. Partial validated model batches survive interruption. No contact is represented as factually verified or deliverable solely from a page match.

Build passed; research regressions 21/21; full suite 107 passed with 12 PostgreSQL-dependent skips, zero failures. Tests cover 75 sites plus a 76th appended across searches, preservation/deduplication, active appends, pause/resume, source types and strengthened evidence boundaries. Initial browser run had 37 passes and one transient graphics entering-state failure during local inference; no renderer/test changes, then full rerun 38/38 passed. Cause unconfirmed. Chrome source filtering was exercised against real SearXNG results (20 total: 16 website candidates, three directory entries and one social profile); text filtering worked. Actual queue HTTP accepted two sites, appended a third to the same job, then cancelled before extraction; not a claim of three successful live captures.

Completed five-fixture small-batch model run, revalidated against final parser/name/role rules: 54/54 annotated names supported (honorific-normalized), 30 person records without evidence-matched email and 31 fields withheld. This is snapshot name recall, not full contact correctness or deliverability. A redundant final model rerun was stopped after Faith and Calvary to avoid prolonged extra compute; no complete second run is claimed. Raw first-run input/output and final revalidation remain in the chat outputs, with `research-expansion-quality-audit.md`. Human review, incomplete search/classification, static-only capture, per-operation budgets, local-memory limits and export-before-server-restart remain explicit. No hosted inference, public exposure, push or deployment.

## Discovery contact buttons

The five-site local session contained both staff mailto links and correct Qwen proposals. Standalone anchors lacked personal scope. Validation blanked both names and emails. The extractor now joins a matching button label with its enclosing individual heading and preserves both elements. Shared group buttons stay unattributed. Missing named targets trigger a bounded offline Chrome iframe using the existing Playwright dependency. Inline scripts may populate attributes. The browser inspects handler source without clicking. External scripts, network-dependent handlers and opaque listeners may leave destinations unreadable. No mail client activation. Build and application tests passed with 108 passes and 12 skips. The Discovery fixture covers static and dynamic destinations, office isolation and unreadable buttons.

Follow-up structured-data review parsed the saved Discovery “/our-staff” Next.js RSC hydration payload without executing page scripts. It associates Brennan LaMar, Jessenia Marines, Kevin Earnest, and Nic Gagliardi with explicit card button addresses. Two distinct Robert Marines cards contain different addresses; both source records are retained while validation blanks both emails as ambiguous. The new structured-page-data parser retains the exact button URL/label, named heading, role, RSC path, source URL, and retrieval time. Explicit JSON-LD Organization/Person email fields are supported. Unmatched page-data email buttons remain as unresolved evidence and never enter model candidates. Fixture regression and local saved-capture inference passed; Qwen returned all six addresses. Focused research suite passed 23/23 and build passed. The rerun used saved fetched HTML, not a fresh live fetch. Audit and raw before/after inference output are in the chat workspace outputs.
