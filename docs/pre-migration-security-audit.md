# Acuity AI pre-migration security audit

**Scope.** December 7, 2026. Baseline `73ac069`. The application under review is the local React, Vite, Express and TypeScript fixture with SQLite and a native loopback PostgreSQL test path. Review included independent first-pass and verification-pass source reviewers, regression tests, browser checks and bounded synthetic PostgreSQL traffic. Only public standards and public package-advisory metadata went to third-party sites. No source transfer, hosted testing or live providers were used.

## Executive summary

The primary locally reproducible defects affected administrator scope, database destination validation, disclosure after policy changes, and execution state under cancellation. The fixes add transactional privilege and execution checks, exact source revision and history validation, explicit loopback connection rules, and reliable retry and attachment handling. Private GitHub transfer and a Replit pilot have separate gates. Transfer remains blocked pending the owner’s confidentiality and licensing review. A hosted pilot remains blocked on the hosted controls and persistence work described below.

## Surface and data flow

```mermaid
flowchart LR
    B[Browser and supplied JSON or text files] --> E[Express loopback and origin boundary]
    E --> A[Verified principal or server-selected fixture identity]
    A --> G[Acuity membership and capability policy]
    G --> R[Routes and scoped repositories]
    R --> D[(Local SQLite)]
    R --> P[PostgreSQL worker and transaction connection]
    P --> Q[(Disposable loopback PostgreSQL)]
    G --> J[Execution admission and lease worker]
    J --> T[Read-only tools and scoped context]
    T --> F[Deterministic fixture provider]
    F --> J
    J --> R
    R --> B
    G --> W[Human review and synthetic campaign actions]
    W --> R
```

The untrusted inputs are browser fields and headers, imported text and ZIPs, reference bodies, provider results, and any future authenticated identity claims from a managed adapter. Assets are tenant and membership policy, actor-owned conversations and attachments, approved knowledge revisions, versioned skills and profiles, execution and usage snapshots, evaluation evidence, referral state, and audit records. The operating system account and disposable database credentials are privileged. Fixture operators are allowed to administer synthetic institutions only where explicitly enrolled as administrators, and may provision new synthetic institutions.

| HTTP surface | Operations and effective scope |
| --- | --- |
| Edge and diagnostics | Express host check and security headers, API no-store, same-origin JSON mutations, 12 KB run and 96 KB general JSON parsers. Public loopback `GET /api/health` and `/api/ready` disclose status and mode. Unmatched API returns 404. Static `dist` assets and GET application fallback stay behind the host check. |
| Discovery | `GET /api/bootstrap` returns effective skills, tools, knowledge, assistants and the actor’s runs and conversation summaries. Integration entries are descriptive metadata. |
| Governance | `GET /api/governance`; `POST /api/governance/institutions/:id`, `/framework/:key`, `/domains/:id`, `/members/:id`, `/assistants/:id`, `/assistants/:id/activation`. Admin authority and tenant scope are resolved in Acuity. Only the explicit local privilege can select another synthetic institution. |
| Workspace | `POST /api/conversations`, `/:id/rename`, `/:id/archive`, `/:id/attachments` beneath that path; `GET /api/conversations/:id` and `/:id/attachments/:attachment`. Ownership is tenant plus actor. Lists use attachment summaries. |
| Execution | `POST /api/runs`, `GET /api/runs/:id`, `GET /api/runs/:id/events`, `POST /api/runs/:id/cancel`. Request keys, previous turn, conversation, attachments, skill, assistant and server policy are checked. Streams expose state only and are capped at four per actor and 32 per process. |
| Studio and knowledge | `GET /api/studio`, `/studio/:id/:version/export`, `/studio/:id/:version/export.zip`; `POST /api/studio/import`, `/studio/validate`, `/studio/:id/:version/:action` (save, approve, activate, deactivate, retire, test). `POST /api/references`, `/references/:id/revise`, `/references/:id/archive`, `/references/:id/:version/approve`. Writes, full exports and Studio previews are administrator-scoped. |
| Evaluation and metering | `GET /api/evaluations`, `/api/providers`, `/api/usage/report`; `POST /api/evaluations/marketing-pilot`, `/scenarios`, `/scenarios/:id`, `/results/:id/reviews`, `/run` beneath that path. Evaluations use fixture execution and expose version evidence and reviewer decisions to tenant administrators. |
| Marketing workflow | `GET/POST /api/marketing-workflows`; `POST /api/marketing-workflows/:id/draft`, `/:id/:action` (review, referral, inquiry, enrollment). Scoped records with admin review and deterministic synthetic event identifiers. No webhook receiver, callback delivery, or external connector executes. |

Persistence includes tenant institutions, tenant-member and assistant keys, tenant catalog and evaluation records, tenant-plus-actor runs, cancellation and conversations, tenant-scope campaign identifiers and audit rows. SQLite opens local files using Node’s native SQLite runtime. PostgreSQL uses numbered SQL migrations and an isolated driver worker. The standalone async repository is exercised during migration verification. HTTP-owned leases stay outside its write and recovery paths. The startup and periodic recovery workers share the current execution store. The optional migration CLI transfers fixture records into an empty, disposable loopback destination. No WebRTC, GraphQL, payment flow, externally callable tool registry, identity-token exchange, or filesystem extraction is present.

## Threat model

| Threat and abuse case | Control and outstanding evidence |
| --- | --- |
| An authenticated operator or forged client identity crosses an institutional boundary | Fixture privilege derived server-side, target admin membership, explicit tenant and actor keys. Production identity mapping and managed database role validation remain open. |
| A user replays data after losing profile, reference, tool or domain access | Current exact reference version and profile checks before use, including derived conversation history. Studio exports and admin audit are intentionally privileged within the tenant. Legacy unversioned sources fail closed for non-admins. |
| Untrusted document, package, or model output tries to expand execution authority | Only known read-only tools run, approval stays server-side, runtime ignores provider tool directives, bounded ZIP accepts one text skill document. Live behavior and egress need separate authorization and evaluation. |
| A participant duplicates spend, work, or a referral through retry or concurrency | Actor-scoped execution IDs, atomic budget admission and campaign linkage, revision guards, stable synthetic event IDs and server review. No durable external action executor exists. |
| An interrupted or stale worker publishes after losing execution ownership | Database-clock leases, periodic and pre-dispatch renewal, transactional cancellation and recovery, owner checks. Hosted orchestration and availability under database stalls remain unverified. |
| Hostile requests consume server resources or expose logs | Body, archive, context, suite, concurrency, stream and time bounds. Generic errors and minimal state stream. Shared ingress limits, tenant data pagination and tamper-resistant operational logging remain open. |
| A supply-chain change imports malicious scripts, leaked credentials or confidential assets | Lockfile integrity and provenance checks, staged/history inventory, SBOM, explicitly local fixture data. Rights, confidential content, and external CI governance need owner review. |

## Findings register

| ID and original severity | Baseline source and impact | Corrective evidence and remaining risk |
| --- | --- | --- |
| AC-01 High | `server/governance.ts:152–168` and `server/app.ts:29–35`. A user ID matching the fixture operator could mutate another institution. The exported app accepted an implicit identity in production and seeded data for injected identities. | Fixture entitlement and target active admin membership are required inside the write transaction. Hosted construction requires an explicit authenticator and does not seed. Release tests exercise forged headers, injected fixture claims and unseeded production stores. Hosted issuer/subject and session enforcement are unverified. |
| AC-02 High | `server/index.ts:17–23`, `scripts/postgres-fixtures.ts:10–15`. A driver query parameter could replace the checked loopback authority. | `server/db/local-url.ts` enforces effective loopback TCP configuration at startup, the bridge, test entry and CLI. The parser regression covers destination overrides without opening a connection. Managed PostgreSQL needs its own reviewed configuration. |
| AC-03 High | `server/governance.ts:298–303`, `server/jobs.ts:79–86`. Reference IDs were reused across revisions, historical context could carry superseded text, profile eligibility was omitted on some disclosures, and pre-admitted work could continue after a skill was deactivated. | Exact source and assistant provenance, transitive context eligibility, current policy before and after provider execution, and fresh context fallback for long histories. Negative tests pass after the fix. Superseded and unversioned versions remain in the admin audit record. |
| AC-04 High | `server/store.ts:98–130`, `server/jobs.ts:55–78`, `server/runtime.ts:66–90`. Completion could win after a peer had accepted cancellation. An expired lease could publish or race recovery. | Database clock, renewable lease, dispatch fence, atomic cancel/complete and fresh recovery read. Regressions cover expiry, late output, concurrent workers and process termination. A blocked application event loop still limits timely delivery. |
| AC-05 High before hosting | `server/db/postgres-bridge.ts`, `server/db/postgres-worker.ts`. Synchronous requests can block the HTTP process for up to 15 seconds and a global lock serializes transactions. | The loopback worker has bounded driver timeouts and drops failed transaction connections. The compatibility repository shares the admission lock and cannot modify HTTP-owned leases. The async pooled repository migration is **open** and blocks hosting. A larger pool cannot remove synchronous event-loop blocking. |
| AC-06 Medium | `server/workflow.ts:151–160`, `server/jobs.ts`. Concurrent draft requests could leave an unlinked run. A final store read failure could leave the returned promise unsettled. | Execution reservation and campaign linkage now commit together, and the final read participates in the promise chain. Workflow and database suites verify the ordinary entry points. Future real side effects need a durable outbox and remote idempotency keys. |
| AC-07 Medium | `server/evaluation.ts:104–128`, `server/governance.ts:192–225`, `server/catalog.ts:171–284`. Concurrent edits and stale admin checks could lose revision or audit integrity. Role/status arrays could be persisted. | Evaluation transactions serialize installation and reject stale UI revisions. Governance rechecks authority and writes audit changes together. Catalog writes recheck admin after acquiring the write lock. Tests cover concurrent edits, invalid roles and invalid framework identifiers. |
| AC-08 Medium | `src/main.tsx:158–238,326–339`, `server/app.ts:216–236`. Reload left progress stale, stale previews could cross conversations, and equivalent attachment sets changed the execution key. | Restored polling and cancel state, retained retry fingerprint, guarded preview responses and canonical attachment sets. Browser loss-and-retry test and reordered attachment regression pass. |
| AC-09 Medium | `server/store.ts:73–84`, `server/usage-report.ts`. A timezone-dependent cutoff and optional actor payload could distort quota. Grouped totals could be read as additive. | Explicit UTC interval and relational actor key. Reports flag overlapping groups. Financial settlement and billing remain outside the fixture. |
| AC-10 Medium | `server/app.ts:173–200` exposed unbounded progress streams. `server/skill-archive.ts:24–46` did not verify an optional wrapper matches the imported identity. | Bounded streams with close cleanup, arrays rejected on JSON API, and the ZIP wrapper matches the parsed name. ZIP, oversized requests, origin, attachment and state stream tests pass. Shared ingress backpressure remains a hosted requirement. |
| AC-11 Medium | `.gitignore`, `package.json`, `server/institutional-framework.ts` and the brand asset. Database filename patterns were incomplete, and rights to transfer proprietary material are not established by the manifest license. | Default ignores extend to database files and sidecars. Git inventory and CycloneDX SBOM are reproducible. Owner approval of the institutional framework, design assets, internal document links and repository license remains required. |
| AC-12 Medium | Conversation and catalog listings, local audit and observability, provider transport and data lifecycle. Exposure grows with storage size or hosted access. | Existing caps cover execution admission, context, evaluations and some lists. Pagination across all long-lived collections, audited retention and deletion, provider egress and transport limits, and centralized security logging retain open verification status. |

## Verification matrix

The matrix tracks applicable control families and observed evidence for a Level 2 target. Higher-assurance controls were sampled where tenant isolation, secrets or audit integrity made them relevant. Individual requirements without evidence remain unverified.

| Standard and applicable controls | Result and evidence |
| --- | --- |
| ASVS 5.0.0 V1.1–V1.5, V2.2–V2.4, V3.2–V3.7, V4 | Verified selected local encoding, prepared SQL, bounded JSON, origin and headers, React text rendering, retry and API business validation. Deficiency in collection-wide pagination and distributed rate control. Cookie configuration waits for managed sessions. |
| ASVS V5.1–V5.4 | Verified filename, ownership, permitted formats, expansion, count and read boundaries. File content stays in the scoped database; malware and active document formats are outside the current formats. |
| ASVS V6–V10 | Local fixture auth fails closed in production, and current tenant membership and object authorization have negative tests. Password storage, MFA issuance and identity federation implementations are outside this application. Hosted session expiration, signing-key lifecycle and IdP mapping remain unverified. |
| ASVS V11–V14 | Verified use of standard UUID/hash functionality, loopback-only configuration and key absence in mock outputs. Hosted TLS, encryption at rest, secrets rotation and privacy lifecycle remain unverified. |
| ASVS V15.2–V15.4, V16.2–V16.5 | Verified selected dependency, diagnostic redaction, defensive coding and database concurrency controls. Deficiencies remain in async database handling, independent security log protection and hosted alerting. |
| ASVS V17 | Inapplicable. No WebRTC. |
| OWASP API1, API2, API3, API5 | Scoped IDs, stable identity boundary, minimized run and attachment representations, admin and role denials verified locally. Hosted authentication remains open. |
| OWASP API4, API6 | Bounded execution, transports and campaign transitions verified locally. Broader read-rate and sustained-load controls remain open. |
| OWASP API7–API10 | Loopback destination checks, API and version inventory, closed integration adapters and bounded fixture behavior verified. Hosted provider egress, outbound data limits and third-party credentials remain unverified. |
| OWASP LLM01, LLM02, LLM03, LLM08, LLM10 | Deterministic tests verify source, data and tool boundaries, bounded snapshots, text rendering and absence of model-driven state changes. Live model disclosure, instruction following and output tests are deferred. |
| OWASP LLM04, LLM05, LLM06, LLM07, LLM09 | Dependency, import, usage limits and fixture review are covered. Training and embedding/vector store controls are inapplicable to this release. Live abuse, output quality and billing reconciliation remain deferred. |
| OWASP ASI01–ASI06, ASI08–ASI10 | Approved plans, bounded chaining, profile restrictions, import restrictions, provenance, cancellation and human campaign review exercised locally. Live adversarial evaluation and cross-process fault handling remain open. |
| OWASP ASI07 | Inapplicable. No inter-agent message exchange or autonomous delegation runtime. |
| NIST SSDF 1.1 PO, PS, PW, RV | Role boundaries, asset/source protection, explicit threat model, dependency inventory, code review, test gates and remediation recorded. Enforced GitHub protections, artifact provenance and coordinated vulnerability response remain open. |

[OWASP ASVS 5.0.0](https://asvs.owasp.org/) · [ASVS chapter index](https://cheatsheetseries.owasp.org/IndexASVS.html) · [OWASP API Security Top 10](https://api-security.owasp.org/) · [OWASP LLM Top 10 2026](https://genai.owasp.org/top-10-for-llm-applications-2026/) · [OWASP Agentic Top 10 2026](https://genai.owasp.org/top-10-for-agentic-applications-2026/) · [NIST SSDF](https://csrc.nist.gov/projects/ssdf)

## Dependency, history and privacy evidence

- The lockfile inventory contains 171 package names with public npm tarballs and integrity records. Direct runtime packages are Express, React, React DOM, Lucide, PostgreSQL, YAML, yauzl and yazl. Build and test dependencies include TypeScript, type packages, Vite and Playwright. Platform-distributed binaries and optional macOS `fsevents` matter for reproducibility. A lockfile review found `fsevents` as the only declared install-script package. No new dependency was needed. Public npm advisory check on December 7, 2026 returned zero matching advisories. It sent public package names and versions to the npm bulk advisory endpoint. Advisory coverage is time-bound and does not verify licenses or build provenance. [CycloneDX 1.5 SBOM](security-sbom.cdx.json)
- The local scanner checks Git history, the index and unignored workspace paths. Signatures cover common secrets, credential-bearing URLs, key and database containers, and machine-specific paths. The pre-commit scan returned no matching signatures. Results require human review and are limited to the implemented patterns. Source review found intended internal material and an unresolved ISC manifest declaration. No external scanner received repository contents.
- SQLite uses private default local file permissions. PostgreSQL validation used disposable loopback schemas and temporary databases. Human review, audit and historical provenance are retained by design. Archiving removes active use while preserving historical records. The current application has no automatic purge, per-attachment deletion, tenant erasure, backup retention or institutional records export controls. Authorize data classification, retention periods, deletion propagation, backup expiry and access to audit logs before importing sensitive information. Keep credentials, raw identity tokens and provider payloads out of operational logs.

## Hosted gate and operation

| Gate | Decision and next verification |
| --- | --- |
| Local fixture candidate | Local evidence covers functionality, security regressions, migrations and representative access boundaries. Test counts and final commit are recorded below. |
| Private GitHub transfer | **Blocked** until an authorized owner approves confidentiality and licensing disposition for the full history and release candidate. Use private visibility, least-privilege GitHub permissions, protected primary branch, reviewed changes, required checks and controlled secret scanning. |
| Replit pilot | **Blocked** on asynchronous storage/backpressure, managed identity, trusted ingress and origins, cookie/session/audit controls, DB identity and tenant checks through deployed HTTP, managed database backups and restore, data approval and separately authorized provider and spend validation. No local test is evidence of hosted behavior. [Replit publishing](https://docs.replit.com/learn/projects-and-artifacts/replit-deployments) |

Portable commands are `npm run verify`, `npm run security:inventory`, `npm run security:advisories` (public metadata only), and `ACUITY_LOCAL_POSTGRES_URL=… npm run test:postgres` against disposable loopback PostgreSQL. Set `ACUITY_BROWSER_POSTGRES_URL` to a separate disposable loopback database for the browser suite. Use the lockfile and supported Node 24.14. TypeScript build plus review and the deterministic negative suites serve as the current static and behavioral checks. General-purpose SAST was unverified. Future CI should use pinned tooling, only synthetic secrets and isolated services, and no publish step.

Before managed migration, test read-only snapshot/export with checksums, apply migrations in a disposable restore, validate row counts, keys, revisions and tenancy, and verify rollback and retention against the managed database. Preserve a verified pre-migration snapshot. Rehearse failover, connection loss, timeout, least-privilege service roles and restoring into a separate database. Use an explicit provider egress allowlist, redirects denied, monitored use, bounded credentials and spending, rate-card reconciliation, and adverse live-test cases for retrieved instructions, history disclosure, unauthorized tool/write requests, source attribution, false institutional claims and review overrides. Authorize that work separately.

## Reproduction and measured results

- TypeScript and Vite build passed on Node 24.14.0 with npm 11.9.0. Vite reported two upstream Lucide module directive warnings. Application suite passed **43/43** tests. Two selected regression tests were run against an isolated archive of `73ac069`. The baseline disclosed a historical reference when the test expected 404, and completed an in-flight result when the test expected it to fail after policy deactivation. Both tests passed with the correction.
- Chromium passed **11/11 on SQLite** and **11/11 on PostgreSQL**. The release suite checks all 14 modules at 390, 820 and 1440 pixels for visible module content, horizontal overflow and page errors. Additional paths cover keyboard/menu focus, API error feedback, interrupted-response retry, Workspace, Studio, governance, Evaluation and Marketing. Automated checks do not establish complete accessibility conformance or behavior in other browsers.
- A fresh local checkout of the application commit installed from the lockfile offline with lifecycle scripts disabled, built successfully, and repeated all **43 application** and **11 SQLite browser** tests.
- Native disposable PostgreSQL passed **6/6** integration tests. Evidence includes five applied SQL migrations, repeated migrations, transaction rollback, tenant relationships, historical SQLite transfer, tenant and actor quotas, same-actor duplicate campaign requests, cancellation by a second process, process termination and recovery, plus native database snapshot restore. Production backup tooling and disaster recovery are still unverified.
- The bounded PostgreSQL HTTP workload timed **44 requests** across two synthetic tenants, with eight concurrent reads per batch, two accepted 2,400-character UTF-8 attachments, a saturated tenant denied with 429, and a different tenant completing a run. Observed median was **6.3 ms**, with **14.8 ms p95** and **14.9 ms maximum**. The measured mix was 40 readiness/bootstrap calls, two upload requests and two admission requests. Measurements include local HTTP client and database work and do not represent sustained throughput, realistic data volume, network ingress or managed PostgreSQL. No soak test, memory-growth profiling or complete query-plan study was performed.
- Repository history contains local commit author/committer metadata. Review its exposure with the owner alongside proprietary materials. The existing Git history was preserved.

**Commits.** Baseline `73ac069`. Verified application changes `f47aaf8`. The documentation commit containing this report is the final local audit head.
