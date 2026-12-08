# Replit compatibility and hosted readiness

## Decision and status

This is targeted preparation for the intended first hosted environment. It does not establish production Replit compatibility: no Replit project was opened, no database or identity tenant was connected, no deployment or live inference was run, and no service was provisioned. All executable checks in this change are local, mocked, or read-only unless the operator explicitly enables the dedicated disposable-database probe.

| Capability | Current evidence | Status |
|---|---|---|
| Import from private GitHub | Replit documents importing existing public or private GitHub repositories. No import was performed. | Documented; requires owner-approved source transfer and actual import validation |
| Linux / Node | The repo declares Node `>=24.14 <25`, includes `.node-version`, and Replit config requests `nodejs-24`. Replit's official module definition currently pins Node 24.22.3. Build and tests ran on macOS Node 24.14.0. | The current module pin meets the declared minimum; verify the actual installed runtime after import |
| Build and package install | Lockfile, `npm ci`, TypeScript/Vite build scripts, and Replit build command are configured. | Locally verified after clean install; hosted build unverified |
| HTTP ports and ingress | Hosted entry binds `0.0.0.0`, validates an exact HTTPS origin, sets explicit proxy hops and exposes one configured port. | Locally unit-tested; Replit ingress and TLS termination require hosted validation |
| Replit-managed PostgreSQL | Replit documents Helium PostgreSQL 16, separate development and production databases, private app access, and no SSL for Helium. | Documented; Acuity roles, privileges, migrations, extension and application behavior require actual validation |
| External PostgreSQL | Target-specific runtime/reporting/migration URLs, exact host allowlist, `sslmode=verify-full`, and explicit operator confirmation are implemented. | Local URL/config tests passed; each provider and network path requires actual validation |
| Migration 009 | Existing role bootstrap and migration are preserved. New migration command checks PostgreSQL 16, restricted migrator identity, role membership, schema rights, lock, applied versions and verifier secret. A separate verifier checks runtime/reporting grants, forced RLS, functions and ledger triggers. | Code path implemented; local PostgreSQL execution depends on an available disposable PG 16+ fixture |
| Managed database publish migration | Replit documents table/column/index/constraint/view/enum/sequence/RLS propagation, but not functions, procedures, triggers or grants; role support is limited. Migration 009 depends on omitted objects. | Documented limitation; do not use as the sole Acuity migration path |
| Authentication | Replit Auth requires Replit accounts and Replit branding. Clerk Auth has separate app accounts, custom branding and managed sessions; its user store is distinct between development and production. The provider-independent issuer/subject-to-Acuity-membership boundary has local mock coverage. | Clerk Auth is the preferred Replit candidate; actual SDK adapter, OAuth/SSO, membership sync, suspension and revocation remain unverified |
| Managed AI | Replit documents provider-managed credentials and models, but does not document a stable gateway URL/protocol and credential variable in its public integration reference. A transport-neutral, mock-tested capability/config contract is prepared; existing live provider remains disabled. | Interface locally verified; managed gateway adapter and per-model behavior require authorized Replit validation |
| Deployment topology | The app has durable DB execution leases and recovery, but process-local stream admission and other runtime limits have not been proven across autoscaled instances. | Recommend one Reserved VM initially; hosted operation still unverified |
| Monitoring | Replit documents uptime, requests/status/duration, CPU/RAM and logs retained 30 days; uptime monitoring requires a paid plan. | Documented; available plan, alerts and controls require owner review |
| Backup and restore | Replit documents production PITR enabled by default with a 7-day window (up to 28 days for some plans) and scheduled snapshots with plan-dependent retention. Restores replace live data; code rollback is separate. | Documented; selected policy and an isolated restore rehearsal are required |
| Active Replit capability probe | A separate generic SQL/psql package contains only synthetic test objects and requires explicit authorization plus a database name identifying it as disposable. It was not uploaded or run. | Package prepared locally; actual Replit validation requires authorization |

## Agent import compatibility follow-up

The reported import screen's exact warning is not explained by public Replit documentation. The docs say General Agent works with any framework and GitHub imports automatically get General Agent. The warning is not evidence that React/Vite/Express/TypeScript is unsupported, and a repository-side cause cannot be confirmed without Replit's validator result.

The repository did have a concrete Run configuration defect: `.replit` named `package.json` as its entrypoint and had no top-level development `run` command. Replit documents that an entrypoint is executed if no `run` command exists. The project now opens on its Vite `index.html` and has an explicit `start:replit:dev` workflow. That workflow requires a Replit workspace, uses only the development database target, enforces the assigned `*.replit.dev` origin, and starts the same hosted code path that requires a real authentication adapter plus verified restricted runtime/reporting PostgreSQL roles. It does not expose the local fixture administrator. Missing setup fails closed; preview will not become ready until the separate dev database is migrated and identity and role credentials are configured.

The `.replit` port mapping remains internal 4173 to external 80, matching the server default. Its trusted proxy hop count is explicit. The package engine (`>=24.14 <25`), `.node-version` (`24.14.0`), lockfile and requested `nodejs-24` module agree. Replit's current official module definition pins Node 24.22.3, which meets the minimum; verify the actual installed version after import. Retry the import after the configuration changes are on the selected GitHub branch. If the warning persists, Replit's import diagnostics or support will be needed to identify the classifier result.

Documentation reviewed: [General Agent](https://docs.replit.com/features/agent/general-agent), [GitHub/provider import](https://docs.replit.com/build/import-from-providers), [app configuration](https://docs.replit.com/features/project-setup/configuration), [ports](https://docs.replit.com/features/project-setup/ports), and Replit's [Node.js 24 module registration and pin](https://github.com/replit/nixmodules/blob/main/flake.nix#L83-L94).

## What migration 009 requires

Keep `migrations/postgresql/bootstrap_roles.sql` and migration `009_privileges_rls_and_tenant_integrity.sql` unchanged in their security intent. The database must support:

- PostgreSQL 16 or later, transactional DDL, advisory transaction locks, RLS and `FORCE ROW LEVEL SECURITY`.
- An administrator login that can create the seven named Acuity roles, set their exact login/superuser/createdb/createrole/inherit/BYPASSRLS attributes, grant role membership with `SET` and `INHERIT` options, manage object ownership, revoke public grants, and install `pgcrypto`.
- A `public` schema in which `acuity_db_owner` can create objects and the dedicated owner can own tables and security-definer functions. The `acuity_ledger_writer` role must briefly receive and then lose schema `CREATE` during migration 009.
- `pgcrypto` (`hmac` and `digest` functions), PL/pgSQL, trigger creation, stable `SECURITY DEFINER` functions with fixed safe `search_path`, role memberships, and catalog visibility for inspection.
- Separate logins and credentials for `acuity_migrator`, `acuity_runtime`, and `acuity_reporting`. Only the dedicated backup role has `BYPASSRLS`; the app logins must not be superusers, role/database creators, RLS bypassers, or members of other roles.
- Transaction-local tenant context and transaction-scoped advisory locks. Do not switch this app to a session-state-dependent design for a transaction pooler. The app does not rely on session-level advisory locks, `SET` outside a transaction, `LISTEN/NOTIFY`, or prepared SQL statements.
- A configured database-side tenant context verifier, a verified migration ledger at versions 1–9, forced RLS and tenant policies on all 16 tenant tables, tenant-aware foreign keys, the usage append function, and enabled ledger immutability triggers.
- Backup and recovery identities with separately controlled credentials, adequate provider connection limits, encrypted backups, an agreed retention policy, and a tested restore path. Database catalog checks cannot prove backup/restore readiness.

If the provider cannot support any mandatory item, retain the PostgreSQL security model and use the documented external PostgreSQL fallback after a provider-specific test. Do not weaken roles, forced RLS, signed tenant context, immutable accounting, or ownership separation to fit a managed database.

## Reproducible procedure

1. On a dedicated disposable PG 16+ database, run the read-only local preflight with `ACUITY_PG_PREFLIGHT_MODE=fixture`, `ACUITY_PG_PREFLIGHT_URL` and optionally `ACUITY_PG_POOLING=direct|transaction`. It never writes objects. For any remote preflight, require the additional `ACUITY_PG_PREFLIGHT_ALLOW_REMOTE=READ_ONLY_ONLY` and an exact host allowlist. Do not provide production URLs during local work.
2. Test active role, RLS, function and trigger capability only on a dedicated disposable database. Require `ACUITY_PG_PREFLIGHT_ACTIVE=I_AUTHORIZE_DISPOSABLE_ONLY`, exact `ACUITY_PG_PREFLIGHT_EXPECTED_DATABASE_NAME` and `ACUITY_PG_PREFLIGHT_EXPECTED_DATABASE_OWNER` confirmations, current-user/database-owner equality, and an empty database with no user schemas or relations. The name convention is one guard among these checks. The test is one rollback-only transaction with synthetic rows.
3. As the dedicated database administrator, apply `migrations/postgresql/bootstrap_roles.sql` once. Confirm the database is dedicated first. Set distinct credentials through the host Secrets manager; never put passwords in SQL, Git, command output or logs.
4. Run explicit migrations as `acuity_migrator` with `ACUITY_PG_MIGRATION_MODE=fixture` locally. For a hosted target, name `ACUITY_DATABASE_TARGET`, set the provider mode, use only that target's migration URL, and explicitly set `ACUITY_PG_MIGRATION_CONFIRMATION=I_APPROVE_EXPLICIT_MIGRATION`. Migrations are transaction-locked and never run during normal app startup.
5. Apply the tenant-context verifier secret with the migration command, then run `npm run postgres:verify` using distinct migration, runtime and reporting URLs. This read-only check validates versions 1–9, PostgreSQL version, `pgcrypto`, role separation, verifier secret, application grants, RLS, security-definer functions and immutability triggers. It reports provider backup/restore as unverified.
6. Run the full PostgreSQL repository, HTTP, lifecycle, isolation and accounting suites using the restricted logins on the disposable database. Keep the SQLite and browser suites in the normal local verification. Record which database each route and test used.
7. For rollback, stop writes and restore a verified backup/PITR copy into an isolated database, then deploy the matching application version. Migrations are forward-only; do not improvise destructive down SQL. Verify tenant boundaries, ledger immutability, readiness and a synthetic end-to-end request before accepting traffic.

When production uses an external database, Replit documents that setting a custom `DATABASE_URL` connects Preview/Agent/Shell and published app to that same database, and that Replit will not manage its migrations. Prefer a separate runtime secret for production plus separate target URLs, and disable Replit's managed publish migrations if the app is configured to use an external production database. Never point Preview at production.

## Hosted runtime and identity

`npm start` remains the loopback-only fixture application. `npm run start:hosted` is a separate production-only entry. It requires an explicit `development`, `staging`, or `production` target, `0.0.0.0` binding, exact HTTPS public origin, validated proxy-hop count, a contained provider module, stable tenant-context/cursor/usage secrets, separate runtime and reporting database URLs, production role checks, and the identity provider's middleware and verifier. It refuses live AI mode and never substitutes the fixture administrator.

The identity module must verify the provider session/JWT using the official SDK, validate the exact issuer and subject, resolve the stable issuer/subject mapping to Acuity's internal actor ID, and resolve an active Acuity tenant membership. The `x-acuity-tenant` value is only a membership lookup hint; it is not role or tenant authority. Acuity's existing Governance layer independently checks membership and current roles. Replit Clerk Auth is the closest documented fit for custom institutional branding and independent accounts. Its tenant does not provide Acuity's organization membership model; Acuity must retain its own institution and role tables. Development accounts do not transfer to production. Confirm supported SSO providers, custom OAuth credentials, domain verification, user invitations, account suspension, revocation behavior, and retention with an owner before selecting the final provider.

The adapter receives the provider's Express middleware hook before body parsing, then verifies requests through `authenticate`. The mock unit test proves issuer rejection, inactive/revoked-session denial, stable pseudonymous actor mapping, membership-based tenant selection and failure of an unauthorized tenant. It does not verify a real Clerk session or provisioning flow.

## AI integration boundary

Replit's public guide documents managed OpenAI, Anthropic, Google, Grok and OpenRouter access, model names, provider-managed credentials and usage billed at public API prices to Replit credits. Availability depends on plan and organization controls; the public guide does not specify a stable endpoint, credential variable or complete model-level support for Acuity's JSON schema, tool calling, streaming, cancellation and usage response. OpenRouter's documented self-serve privacy defaults allow training and publication for free endpoints; Enterprise uses only ZDR endpoints, which reduces available models.

The new `server/provider-transport.ts` contract separates endpoint, model, credential reference, capabilities, structured output, allowlisted tool-call events, streaming, token usage, cancellation, normalized failures/retries and dated pricing metadata. Only mocked transport tests use it. No live managed or direct AI is created. A Replit adapter must be implemented only after the provider protocol and exact model capabilities are documented and owner-approved; every tool call remains untrusted until existing Acuity authorization approves it. Provider usage is not the same as a reconciled invoice, and Replit account-level usage may not be available through an app API.

## External database candidates (not selected)

| Candidate | Documented fit | Mandatory unresolved checks |
|---|---|---|
| Neon | PostgreSQL roles can be created with SQL and granted narrowly. Console/API/CLI-created roles default to the `neon_superuser` membership, which carries elevated rights; do not use that path for Acuity runtime logins. Neon documents pooled transaction mode separately from direct connections. | Validate `BYPASSRLS` backup role, owner changes, membership `SET` semantics, `pgcrypto`, triggers/functions, backups, direct/pooled connection behavior and restore using actual project credentials. |
| AWS RDS for PostgreSQL | The managed `rds_superuser` account can create roles, grants and available extensions; `pgcrypto` is documented among trusted extensions on supported versions. It is not a PostgreSQL superuser. | Verify whether the selected version/parameter setup permits every role attribute and ownership/extension operation, plus TLS CA validation, connection limits, backup retention, restore and migrations. |
| Supabase | PostgreSQL roles and RLS are supported. Direct connections and poolers are documented. The `service_role` bypasses RLS and must not be used as Acuity runtime. | Verify owner/migrator/ledger/recovery roles, extension grants, function/trigger ownership, transaction pool behavior, direct TLS validation and restore. Keep the Data API out of the request path unless separately authorized and reviewed. |

None was provisioned, paid for or selected. Current official provider references: [Neon role management](https://neon.com/docs/manage/roles), [RDS role capabilities](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Appendix.PostgreSQL.CommonDBATasks.Roles.rds_superuser.html), [RDS extensions](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Appendix.PostgreSQL.CommonDBATasks.Extensions.html), [Supabase roles](https://supabase.com/docs/guides/database/postgres/roles), and [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).

## Deployment and operating limits

Use a single Reserved VM instance first. Replit describes Autoscale as scaling out during requests and to zero while idle, while Reserved VM is one always-on machine. Acuity has durable database execution leases and recovery, but hosted multi-instance behavior, stream reconnection, in-process limits, termination/recovery timing, and provider connection counts have not been validated. A single instance keeps worker execution and server-sent events simple while the database remains the durable queue authority. Revisit Autoscale only after a hosted concurrency/termination/recovery test, and verify limits shared across instances.

The application exposes `/api/health` and `/api/ready`; hosted readiness validates the restricted runtime and reporting logins and critical schema controls before it binds. Shutdown stops job admission, drains HTTP connections, stops workers, waits for recovery work and closes both database pools. Redacted structured diagnostics log request IDs, methods, statuses, durations and counts only.

## Secret names

Put values only in Replit Secrets or the selected host's secret store. The application config consumes these names; local templates contain no values:

- Replit-managed runtime: `DATABASE_URL` (platform-managed and environment-specific).
- Runtime external PG: `ACUITY_DATABASE_URL_DEVELOPMENT`, `ACUITY_DATABASE_URL_STAGING`, `ACUITY_DATABASE_URL_PRODUCTION`.
- Reporting PG: `ACUITY_REPORTING_DATABASE_URL_DEVELOPMENT`, `ACUITY_REPORTING_DATABASE_URL_STAGING`, `ACUITY_REPORTING_DATABASE_URL_PRODUCTION`.
- Migration PG: `ACUITY_MIGRATION_DATABASE_URL_DEVELOPMENT`, `ACUITY_MIGRATION_DATABASE_URL_STAGING`, `ACUITY_MIGRATION_DATABASE_URL_PRODUCTION`.
- `ACUITY_DB_CONTEXT_SECRET`, `ACUITY_USAGE_PSEUDONYM_SECRET`, `ACUITY_CURSOR_SECRET`.
- `ACUITY_DATABASE_HOST_ALLOWLIST` (non-secret exact external host names), `ACUITY_PUBLIC_ORIGIN`, `ACUITY_TRUSTED_PROXY_HOPS`, `ACUITY_DATABASE_TARGET`, `ACUITY_DATABASE_PROVIDER`, `ACUITY_AUTH_PROVIDER_MODULE` (configuration).
- Future approved provider adapter: provider-specific credential secret and `ACUITY_AI_ENDPOINT_ALLOWLIST`; there is no active provider secret in this change.

Never make the runtime share migration, backup or recovery credentials. Separate every URL by environment and never place production URLs in local `.env` files.

## Import and validation checklist

Only after separate approvals:

1. Transfer the reviewed commit to the private GitHub repository, then import it to a new private Replit project. No source has been transferred by this task.
2. Verify `.replit` parsing, `node --version` satisfies `>=24.14 <25`, `npm ci`, build, test and 4173-to-80 port mapping. Keep the repository fixture entry loopback-only.
3. In a dedicated isolated Replit database/project, confirm role bootstrap, each role attribute, membership, schema owner grants, `pgcrypto`, functions, triggers, forced RLS, migration lock, signed context and runtime/reporting grants with the generic capability test and Acuity preflight. Do not rely on the publish schema-diff screen.
4. Run the explicit migration and read-only verification procedure, then actual restricted-role application and browser suites. Verify production and development use distinct DBs/secrets.
5. Add Clerk Auth only after owner approval. Implement and review the SDK adapter; test invitation, sign-in, sign-out, replay/revocation, suspended account, unknown issuer, subject changes and tenant membership selection with synthetic identities before any real account is invited.
6. Approve an AI provider/model, plan, data policy, output/tool/stream/usage behavior and spending caps separately. Mock first; run only a narrow live smoke after budget approval.
7. Choose one Reserved VM and a cost/region/domain plan. Test ingress, health probes, SSE, graceful termination, durable lease recovery, provider connection ceilings, redacted logs, alerts and backup restoration before institutional data.

Future recurring cost categories may include the Replit plan/compute or a fixed Reserved VM, managed AI usage billed per provider API price, external PostgreSQL compute/storage/backups if chosen, custom domain/DNS, and any non-Replit authentication service. Pricing and plan eligibility must be reviewed at authorization time; no amounts are estimated here because no plan/provider has been selected.

## Local PostgreSQL verification closeout

The previous closeout used five disposable databases in a temporary native PostgreSQL 16.16 cluster. The current harness improves isolation: `npm run test:postgres:strict` provisions and owns a fresh native PostgreSQL 16 cluster under a mode-0700 temporary directory, generates temporary credentials and a local test CA, binds only to loopback, and creates its five databases there. It verifies the live server's PostgreSQL version, owner role, process ID, data/config paths, port, loopback address and cluster identity against an on-disk random ownership marker before role bootstrap. It refuses externally supplied database URLs and removes only the owned cluster after stopping its server. No external database URL is accepted by strict regression setup.

The command applies and verifies migrations 001–009, checks restricted runtime/reporting privileges and security controls, runs the full application suite and dedicated PostgreSQL suite, then validates all 12 expected PostgreSQL browser scenario identities. It rejects missing, failed, skipped, flaky, interrupted, malformed, or incomplete results. `npm run test:postgres` uses the same owned cluster and runs the complete application and PostgreSQL regression suites without the browser stage. The standalone generic compatibility package remains separate and follows its own explicit authorization and empty-database checks.

The generic package can be run independently from the repository by extracting `compat/replit-postgres-compatibility.zip` in a blank isolated Replit project, adding `DATABASE_URL` to Replit Secrets, and running `./preflight.sh`. For the active test only, add `EXPECTED_DATABASE_NAME`, `EXPECTED_DATABASE_OWNER`, and `ACTIVE_TEST_AUTHORIZATION=I_AUTHORIZE_DISPOSABLE_ONLY` to Secrets after creating a new database owned by the expected test owner; then run `./active-test.sh`. No credentials belong in Shell command text. The package requires Node and `psql`; it does not publish or provision resources.

## Local verification closeout — 2026-12-08

- `npm run build` passed. `npm run test:postgres:strict` passed with 88 application tests, 10 PostgreSQL regression tests, and all 12 named PostgreSQL browser scenarios; no failures or skips. It verified PostgreSQL 16, the five owned test databases, migrations 001–009, and the runtime/reporting security checks. The standalone SQLite browser suite passed all 12 scenarios. The hosted-startup and strict-gate unit tests passed 14/14.
- A separate fresh native PostgreSQL 16 cluster was used to verify the generic compatibility package: read-only preflight completed, the active synthetic probe passed, and a deliberately restricted role was reported `unsupported`. The active probe left no `capability_probe` role or schema. Its output contained no connection credentials; the temporary cluster and its databases were removed.
- Local Semgrep Community Edition 1.188.0 ran the repository rules plus the pinned GitLab Node.js and MIT rule sets: 99 rules, 79 targets, zero findings, with no parse errors. The Docker wrapper remains unavailable because of the existing Colima container-store issue; Codex Security was not available in this session, so neither is reported as a completed scan.
- Dependency advisory check: 171 public packages, zero advisories. License inventory matched the committed inventory. Credential inventory produced three review candidates in test/setup files; all were synthetic examples or URLs assembled from temporary generated credentials, with no fixed usable credentials found. The separate clean-session skills review passed all nine project skills and permanent instructions; `.git` and `node_modules` were excluded from that review.

These are local fixture and disposable-cluster results only. No Replit project, hosted identity, live provider, production database, or Linux runtime was exercised.

Linux execution was not completed. An existing Colima Linux aarch64 VM is available, but it has no Node/npm installation and no cached container images. No packages or images were installed. Native macOS Node and PostgreSQL evidence does not establish Linux or Replit runtime compatibility. Keep Linux installation, build and startup validation in the authorized Replit test gate.
