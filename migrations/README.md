# Codex development and Replit hosting

**Standing decision, December 4, 2026.** Develop and verify locally with Codex. Keep the existing React, Vite, Express and TypeScript stack portable on Linux. Replit is the intended first hosted environment for the app, managed PostgreSQL, authentication and managed AI integrations. The eventual import source is a private GitHub repository with the lockfile, migration history and portable skill packages checked in.

The local entry point remains loopback-only and fixture-only. A hosted entry point will need to bind to the configured internal port on a non-loopback interface, accept only its configured public origin and use a production identity adapter. Keep Replit authentication responsible for verified identity and sessions. Acuity owns mapping from issuer and subject to organization membership and role, authorization for every operation, skill and tool policy, and usage limits. Use a managed provider adapter at the transport boundary after authorization, with model, endpoint and credentials supplied by the environment. Preserve the fixture adapter and independent spend controls.

## Database migration and verification

- SQLite is the default. Set `ACUITY_STORAGE=postgres` and a loopback `DATABASE_URL` to run the same HTTP application and services against PostgreSQL. Application startup never runs PostgreSQL DDL. Apply migrations explicitly with the separate migration login before starting the app.
- PostgreSQL migrations preserve tenant and actor keys, historical JSON payloads and insertion order. They add tenant-scoped evaluation and institution foreign keys. Admission is transactional. The HTTP runtime persists a bounded owner lease with each job, lets peer workers request cancellation, and fails expired jobs with their retained partial results.
- The fixture transfer reads an existing SQLite file in a snapshot and inserts only allowlisted application tables into an empty PostgreSQL target under one transaction. An unknown table or column, an occupied target, or a failing constraint prevents partial imports. The command prints counts without historical contents.
- Local validation used a disposable native PostgreSQL 16 process on loopback with synthetic fixtures. It exercised the real HTTP app, migrations, constraints, concurrent admission, cross-worker cancellation and process termination, historical SQLite fixture transfer and rollback, and PostgreSQL database-level snapshot restore. The tests use an isolated database or temporary schemas.

## Role provisioning and migration order

Migration 009 depends on separate database roles. Run `migrations/postgresql/bootstrap_roles.sql` once as the dedicated database administrator on an Acuity-only database. It creates these roles without passwords, transfers known Acuity objects in `public` to the NOLOGIN owner, provisions `pgcrypto`, and grants only the required role membership. Confirm the database is dedicated before running it; it changes ownership of the named Acuity objects. Set login passwords through the hosting secret manager, never in SQL files or source control.

| Role | Login | Purpose and privileges |
|---|---:|---|
| `acuity_db_owner` | No | Owns application objects; explicit maintenance policy. Only migrator/recovery can `SET ROLE`. |
| `acuity_migrator` | Yes | Migration client; no inherited owner rights, but may `SET ROLE acuity_db_owner` for an explicit migration. |
| `acuity_runtime` | Yes | HTTP app. CRUD on tenant app tables subject to forced RLS; no DDL, role changes, RLS bypass, direct ledger writes, or rate-card writes. |
| `acuity_ledger_writer` | No | Owns only the security-definer append function; has tenant-scoped SELECT/INSERT on the ledger and INSERT on rate cards, with the function as the sole runtime entry point. |
| `acuity_reporting` | Yes | Read-only, RLS-bound queries; scoped context must still be signed. |
| `acuity_backup` | Yes | Read-only backup login with `BYPASSRLS`, kept separate and limited to approved backup custody. |
| `acuity_recovery` | Yes | Explicit recovery login that may `SET ROLE acuity_db_owner`; keep its secret unavailable to app instances. |

1. Run `bootstrap_roles.sql` as the administrator on an empty dedicated database before initial migration. Use the same role bootstrap when preparing the disposable database for local tests.
2. Set distinct passwords for migrator, runtime, reporting, backup and recovery credentials in the host secret manager. Test passwords in `scripts/postgres-test-setup.ts` are synthetic and valid only for disposable loopback fixtures.
3. Run `npm run migrate:postgres` with `ACUITY_MIGRATION_DATABASE_URL` pointing to the migrator login and `ACUITY_DB_CONTEXT_SECRET` set to a stable random value of at least 32 bytes. Migration 009 stores the verifier key in the owner-only `acuity_private` schema.
4. Start the HTTP application with `ACUITY_STORAGE=postgres`, `DATABASE_URL` pointing to `acuity_runtime`, and `ACUITY_REPORTING_DATABASE_URL` pointing to `acuity_reporting` on the same database. The usage-report endpoint uses this separate read-only pool. Configure the same `ACUITY_DB_CONTEXT_SECRET` for both pools, plus the stable usage pseudonym secret and cursor secret. Startup verifies both role identities and rejects superuser, RLS-bypass, role-membership, or schema/database-creation privileges. Never grant owner or migrator credentials to the running application.
5. Backup is the only role that intentionally bypasses RLS and requires tightly controlled credentials, audit and restore rehearsal.

For a local role-based run, use an isolated loopback PostgreSQL database with the role bootstrap applied:

```sh
npm run test:postgres
npm run migrate:postgres
npm run postgres:fixtures -- transfer-fixtures /path/to/synthetic.sqlite
ACUITY_SOAK_STORAGE=postgres DATABASE_URL=... ACUITY_DB_CONTEXT_SECRET=... ACUITY_USAGE_PSEUDONYM_SECRET=... npm run soak:postgres
```

The Playwright suite defaults to SQLite. To run the same HTTP/browser scenarios against PostgreSQL, point both browser URLs at the migrated disposable database and supply fixture-only secrets:

```sh
ACUITY_BROWSER_POSTGRES_URL=postgresql://acuity_runtime@127.0.0.1:5432/acuity_fixture \
ACUITY_BROWSER_REPORTING_POSTGRES_URL=postgresql://acuity_reporting@127.0.0.1:5432/acuity_fixture \
ACUITY_DB_CONTEXT_SECRET=... ACUITY_USAGE_PSEUDONYM_SECRET=... ACUITY_CURSOR_SECRET=... npm run test:browser
```

The test harness applies migrations via an actual `acuity_migrator` login and runs application and HTTP tests via `acuity_runtime`. The disposable-schema helpers still need an administrator connection to create and drop isolated test schemas and seed synthetic roots. The test suite reports a skip without the local URL. Keep synthetic snapshots outside Git. Production data imports require a reviewed source, schema and tenant mapping, row counts and restore rehearsal.

The HTTP adapter uses asynchronous PostgreSQL pooling with bounded acquisition, queue, statement, transaction and shutdown behavior. Transaction work stays on one client; standalone statements use short transactions to set and clear signed transaction-local tenant scope. SQLite preserves the same service contract through its serialized asynchronous adapter. The local entry point rejects production mode and non-loopback database hosts. Hosted pool sizing, role provisioning and failure behavior still require validation against the selected managed database and connection budget.

### Replit-specific migration limitation

Replit currently documents that its publish-time schema propagation applies tables, columns, indexes, constraints, views and RLS policies through `drizzle-kit`, but does not copy database functions, procedures, triggers or grants and has limited role support ([Replit publishing model](https://docs.replit.com/features/data-and-storage/development-and-production)). Migration 009 relies on security-definer functions, immutable-ledger triggers, ownership and role grants. Do not rely on automatic development-to-production schema propagation for this security model. A separate hosted migration procedure, managed role capability check, `pgcrypto` check and post-migration privilege/RLS test are required before any hosted database or real data. Development and production `DATABASE_URL` values are separately supplied by Replit ([Replit database overview](https://docs.replit.com/features/data-and-storage/sql-database)), but we have not verified role creation, `BYPASSRLS`, extension setup, trigger/function migration, backups or credentials against a Replit database.

## Replit handoff checklist

These actions require workspace access and explicit approval. None are performed by local startup.

1. Import the verified commit from private GitHub, select the supported Node runtime, and run `npm ci`, `npm test`, `npm run build` and browser verification against a fixture environment.
2. Agree on the publishing type, region and privacy terms. Configure the intended public origin and health probes only after the deployment guard and production adapter are ready. [Ports](https://docs.replit.com/features/project-setup/ports)
3. Provision separate development and production PostgreSQL databases. Store the connection string as a secret and exercise all repositories and versioned migrations with a limited application role. Rehearse backup, isolated restore, and roll back to a verified code and database pair. [Managed database](https://docs.replit.com/features/data-and-storage/sql-database)
4. Configure institutional authentication. Verify identity-to-membership mapping, invitation, suspension and revocation against tenant policy. Keep all other credentials in environment secrets. [Authentication](https://docs.replit.com/pt/references/auth-and-identity/authentication)
5. Obtain privacy and contractual approval for institutional references, operators and data retention before importing material. Authorize each external connector separately with scoped credentials, verified schemas and synthetic smoke tests.
6. Approve managed AI integration and spending separately. Verify supported endpoint, model and usage metadata, keep authorization fail-closed, configure tenant and application caps, and run a narrowly authorized live smoke test. [Managed AI integrations](https://docs.replit.com/features/integrations/replit-ai-integrations)
7. Turn on operational monitoring, redacted logging, alerts, and recovery tests. Get release sign-off for the first controlled deployment, then verify health, authentication, billing safeguards and selective rollback.

[Replit project import](https://docs.replit.com/pt/build/welcome)

### Hosted verification commands

Use the procedure in [Replit compatibility and hosted readiness](../docs/replit-readiness.md). `npm run postgres:preflight` is read-only; hosted targets require an explicit read-only opt-in and exact database host allowlist. The separate active test requires a rollback-only disposable database and explicit authorization. `npm run migrate:postgres` is a deliberate operator command, checks PG 16+, migration-role identity/attributes/membership and owner schema rights, serializes migrations with a transaction lock, and verifies migration history and tenant-context secret. It never runs at application startup. `npm run postgres:verify` uses migration, runtime and reporting connections to verify installed versions, pgcrypto, the context secret, runtime/reporting grants, forced RLS, security-definer functions and immutable ledger triggers. Backup and restore remain a separate provider test.

`compat/replit-postgres` is a separate generic PostgreSQL probe without proprietary source or schema. Its read-only check reports pass/fail/unverified capabilities; its active check requires explicit opt-in, exact database and owner confirmation, current database ownership, and an empty target. It refuses existing application databases even if their name contains a disposable marker. See its README for independent Replit test-project instructions and the ZIP archive at `compat/replit-postgres-compatibility.zip`.

For complete local database regression, use `npm run test:postgres:strict`. The harness creates a private temporary native PostgreSQL 16 cluster in a mode-0700 directory, generates short-lived credentials and a test CA, verifies the active server against its owned data directory and marker, then creates five synthetic databases and applies migrations 001–009. It rejects externally supplied database URLs before any database connection and removes only the cluster directory it created after safely stopping its own server. The gate rejects missing, skipped, failed, flaky, interrupted, malformed, or identity-mismatched mandatory test results. Hosted provider capability probes remain separate and explicitly authorized.
