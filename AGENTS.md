# Acuity AI Platform

Within project guidance follow explicit project owner requirements first, then Acuity architecture, security and engineering standards, then `acuity-project-manager`, then applicable specialist skills, then general engineering guidance. Choose one primary skill per concern when sources overlap.

Read PROJECT.md at session start. Keep decisions, backlog, verification and debt synchronized with the application. Protect other Acuity projects. Use synthetic records in development. Keep credentials and application data outside Git. Scope every data access to the server-derived tenant. Keep tools allowlisted, read-only in V1, and independent of model output. Require runtime evidence before marking work complete.

## Standing architecture decision

Develop locally in Codex using the existing toolkit. Replit is the intended first hosted environment for the app, managed PostgreSQL, authentication infrastructure, and managed AI integrations. Keep the source portable and ready for eventual import from a private GitHub repository.

- Keep React, Vite, Express and TypeScript unless evidence warrants a change. Use Linux-compatible tooling, repository-relative assets, portable skill formats, lockfile-based setup, and reproducible commands.
- Keep environment-specific ports, origins, secrets, database URLs and provider settings at the configuration boundary. Keep model endpoints, identities, credentials and transport replaceable.
- Keep persistence and explicit migrations separate from application workflows. Preserve Acuity's tenant, permission, skill, tool and usage policies across adapters. Treat identity-provider authentication as distinct from Acuity authorization.
- Check official Replit documentation before making changes that materially affect hosting. Use managed capabilities where suitable and preserve automated fixture tests in local and hosted development environments.
- Keep work local and fixture-only until separately authorized. Deployment, external integrations, live inference, resource provisioning and spending each require explicit approval.

See [hosting and migration decision](migrations/README.md) for current implementation and release gates.

## Replit compatibility guardrails

- Keep `npm start` loopback-only and fixture-only. The separate `npm run start:hosted` entry requires production configuration, a real provider-verified identity adapter, explicit database target, restricted runtime/reporting logins, valid tenant-context secrets, and verified migration-009 security state. It must not fall back to fixture administrator identity or live AI.
- Never use Replit's automatic publish schema propagation as the only database migration path. Migration 009 requires functions, triggers, grants, role ownership and `pgcrypto`; verify these with `npm run postgres:preflight`, explicit `npm run migrate:postgres`, and `npm run postgres:verify` before a hosted app can be considered ready.
- Keep external database destinations exact-host allowlisted and use `sslmode=verify-full`. Replit-managed Helium is a separately selected private app connection documented as non-TLS; do not generalize this exception to external databases.
- Run write-capability probes only after explicit authorization against a dedicated disposable database using synthetic data. Keep `compat/replit-postgres` generic and independent from Acuity application code.
- Before closing a PostgreSQL or hosted-startup change, run `npm run test:postgres:strict`. The harness must provision its own temporary native PostgreSQL 16 cluster and reject all externally supplied database URLs before creating roles or changing credentials. It must verify data-directory ownership, the live server process/configuration and cluster marker; never run destructive setup against a shared cluster. The command must fail if required scenarios are missing, fail, are skipped, flaky, interrupted, or malformed.
- No Replit import, hosted project connection, deploy, service provisioning, paid AI call or expense is authorized by this configuration. Record documented platform support separately from local test evidence and actual hosted validation.

The consolidated V1 local controls use synthetic server-selected identities. Identity claims from a request cannot grant organization, role, assistant, knowledge, tool or skill access. Keep the fixtures and managed deployment adapters separate. Validate behavior with local SQLite and isolated PostgreSQL tests where applicable. See [trust boundaries](docs/security.md).

For the local release candidate, run browser acceptance on both SQLite and PostgreSQL before changing a shared repository or workflow. Treat the Framework deck as the source of the departmental registry and manager allocation. Keep engineering material out of the Knowledge Base.

## Security verification and release gates

- Exercise cross-tenant, cross-actor and stale-permission denials through the actual API and both storage engines. Treat local fixture identity and managed authentication as separate boundaries. Check authority inside the write transaction for consequential changes and before provider dispatch and result publication.
- Keep cancellation, job ownership, and workflows that reserve execution and change business state atomic. Use disposable synthetic databases to verify migration, repeated commands, process termination and concurrent users. Keep persistence stalls and recovery behavior in the readiness record.
- Before any transfer, review committed history, the staged snapshot, the working tree, confidential source material, the dependency lock and SBOM. Use public advisory metadata only for network-based dependency checks. Record findings and unverified controls. Run `npm run verify`, `npm run security:inventory`, the PostgreSQL tests, and the PostgreSQL browser suite before a release decision.
- Require separate approval for source transfer, hosted setup and live providers. Keep managed identity, ingress, tenant isolation, audit, retention, backup and restore, and live AI and budget validation as explicit pilot gates. See [pre-migration audit](docs/pre-migration-security-audit.md).

Use the asynchronous Database contract for application persistence. Keep each transaction on its acquired connection, await all repository work and policy predicates, and acquire sorted tenant coordination locks for state changes. Exercise delayed queries, pool exhaustion, interrupted connections, expired leases and lifecycle races on disposable databases before release. Destructive lifecycle actions require explicit confirmation and current authorization. Retention durations require an owner decision. Record performance conditions and errors with the measurements.

For commercial architecture work, keep the modular-monolith boundaries and trust decisions in `docs/architecture.md`. PostgreSQL migration 009 enables and forces tenant RLS on all identified tenant tables, uses a signed transaction-local context that expires after 60 seconds, and installs validated institution foreign keys. Keep app authorization as the primary boundary; the local context signer is application-held, so compromise of the application process can still issue valid scopes. PostgreSQL app startup must fail unless `DATABASE_URL` uses `acuity_runtime`, `ACUITY_REPORTING_DATABASE_URL` uses `acuity_reporting`, and both use the configured context secret. Verify policies and privileges again with actual managed credentials before any hosted data. Runtime, migration, ledger-writer, reporting, backup and recovery roles are documented in `migrations/README.md`; never run migrations from application startup. Usage metering is append-only to the application runtime, tenant-scoped, integer-microdollar and clearly distinguished from provider invoices; serialize and balance releases, reconcile outstanding reservations before offboarding, and preserve pseudonymized history under approved retention. Use `npm run soak:local` for SQLite and `npm run soak:postgres` with a disposable restricted-role database for synthetic load. Record workload, duration, host, dataset, errors and memory behavior; do not infer production capacity.
