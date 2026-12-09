# Render deployment profile

This profile keeps `npm start` local, loopback-only, and fixture-only. Render must use `npm run start:render`, which delegates to the existing production-only hosted entry point. That entry point refuses to run until Clerk identity and the restricted PostgreSQL schema are configured.

## Render service settings

For a separate staging service based on this branch:

- Runtime: Node, using the committed `.node-version`.
- Build command: `npm ci && npm run build`.
- Start command: `npm run start:render`.
- Health check path: `/api/ready`.
- Bind address and port: the hosted entry point uses `0.0.0.0` and Render's `PORT` (Render defaults web services to port `10000`).
- Connect a staging database in the same Render workspace and region. Use its internal hostname; set the service's exact `ACUITY_PUBLIC_ORIGIN` to its HTTPS hostname.

Render requires web services to bind to `0.0.0.0` and recommends using `PORT`; its managed Postgres internal endpoints are reachable from services in the same region. Render's managed Postgres TLS certificate cannot be checked with `verify-full`, so the new `render-internal` profile requires `sslmode=require` (encrypted traffic) and an exact host allowlist. External database endpoints continue to use the separate `external` mode with `sslmode=verify-full`. Sources: [Render web services](https://render.com/docs/web-services), [Render Postgres connections](https://render.com/docs/postgresql-creating-connecting).

## Required environment

Use [`.env.render.example`](../.env.render.example) as a key-name checklist only. Put values in Render's environment settings and secrets; do not commit them. Set the following before the first staging build:

- `NODE_ENV=production`, `ACUITY_DATABASE_TARGET=staging`, `ACUITY_DATABASE_PROVIDER=render-internal`, `ACUITY_PUBLIC_ORIGIN`, and the exact `ACUITY_DATABASE_HOST_ALLOWLIST`.
- `ACUITY_AUTH_PROVIDER_MODULE=providers/clerk-auth.ts`, `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `VITE_ACUITY_CLERK_AUTH=true`, and `VITE_CLERK_PUBLISHABLE_KEY`. The Vite-prefixed publishable key is public and is embedded in the browser build; the Clerk secret key stays server-side. Use keys from the same Clerk instance.
- `ACUITY_DATABASE_URL_STAGING`, `ACUITY_REPORTING_DATABASE_URL_STAGING`, and `ACUITY_MIGRATION_DATABASE_URL_STAGING` with distinct `acuity_runtime`, `acuity_reporting`, and `acuity_migrator` credentials. Each URL must use the Render internal hostname and `?sslmode=require`.
- Stable `ACUITY_DB_CONTEXT_SECRET`, `ACUITY_USAGE_PSEUDONYM_SECRET`, and `ACUITY_CURSOR_SECRET` values, each at least 32 bytes.
- `ACUITY_PROVIDER_MODE=fixture`. This profile does not enable live AI.

Set `ACUITY_TRUSTED_PROXY_HOPS` to the number of trusted Render proxy hops confirmed for the service, then verify HTTPS detection and the health endpoint in staging.

## Clerk and Acuity membership

The browser uses Clerk's React sign-in and organization switcher; the Express middleware verifies Clerk sessions. The backend accepts the verified Clerk `orgId` as the tenant key and `userId` as the actor key. Acuity's existing governance layer then requires an active `institutions` row for that organization and an active `institution_members` row for that exact user. Roles remain in Acuity's database; Clerk organization roles do not grant Acuity permissions.

In Clerk, use the production instance only for production, set the allowed origin to the exact Render/custom domain, enable Organizations, and restrict organization creation and invitations to authorized administrators. The Clerk organization ID must equal the Acuity tenant ID. Before granting access, provision the institution and each approved Clerk user ID through an owner-reviewed database provisioning procedure. This repository does not auto-create institutions or grant a first administrator on sign-in.

## PostgreSQL setup order

The service does not run migrations on startup. Validate Render's PostgreSQL 16+ role and extension capabilities on a dedicated disposable staging database before using real data:

1. Run the read-only `npm run postgres:preflight` against the internal endpoint with `ACUITY_PG_PREFLIGHT_MODE=render-internal`, `ACUITY_PG_PREFLIGHT_ALLOW_REMOTE=READ_ONLY_ONLY`, and an exact `ACUITY_PG_PREFLIGHT_HOST_ALLOWLIST`.
2. Run the rollback-only active capability probe only against a new disposable database after setting its explicit confirmation and exact database/owner checks. Do not point it at staging or production data.
3. As the database administrator, apply `migrations/postgresql/bootstrap_roles.sql` to the dedicated database. Set separate role credentials in Render secrets.
4. From a Render Shell in the same region, run the migration command with `ACUITY_PG_MIGRATION_MODE=render-internal`, `ACUITY_DATABASE_TARGET=staging`, and the required `ACUITY_PG_MIGRATION_CONFIRMATION=I_APPROVE_EXPLICIT_MIGRATION`. It uses only the migrator URL and never runs as part of app startup.
5. Run `npm run postgres:verify` from the same Render Shell with the three target URLs, `ACUITY_PG_VERIFY_MODE=render-internal`, and `ACUITY_PG_VERIFY_ALLOW_REMOTE=READ_ONLY_ONLY`.
6. Run the application and browser regression suites against the disposable staging database and Clerk test accounts before considering a production target.

Render's role, ownership, `pgcrypto`, trigger, `SECURITY DEFINER`, forced RLS, and restore capabilities have not been validated by this code change. The migration is blocked if the selected Render database cannot satisfy the repository's existing role model; do not weaken that model to force a deploy.

## Isolated rollout

Keep the current `acuity-ai-platform` service on its current branch while reviewing this change. For hosted validation, use a separate staging service and a separate disposable database after reviewing plan and cost. Do not switch the current service to this branch or run a production migration as part of the initial test. Only after staging passes should an owner schedule a production cutover with an approved database, Clerk production instance, institution membership provisioning, backup/restore plan, and explicit migration approval.
