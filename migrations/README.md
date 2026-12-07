# Codex development and Replit hosting

**Standing decision, December 4, 2026.** Develop and verify locally with Codex. Keep the existing React, Vite, Express and TypeScript stack portable on Linux. Replit is the intended first hosted environment for the app, managed PostgreSQL, authentication and managed AI integrations. The eventual import source is a private GitHub repository with the lockfile, migration history and portable skill packages checked in.

The local entry point remains loopback-only and fixture-only. A hosted entry point will need to bind to the configured internal port on a non-loopback interface, accept only its configured public origin and use a production identity adapter. Keep Replit authentication responsible for verified identity and sessions. Acuity owns mapping from issuer and subject to organization membership and role, authorization for every operation, skill and tool policy, and usage limits. Use a managed provider adapter at the transport boundary after authorization, with model, endpoint and credentials supplied by the environment. Preserve the fixture adapter and independent spend controls.

## Database migration and verification

- SQLite is the default. Set `ACUITY_STORAGE=postgres` and a loopback `DATABASE_URL` to run the same HTTP application and services against PostgreSQL. The local entry point runs migrations on startup.
- PostgreSQL migrations preserve tenant and actor keys, historical JSON payloads and insertion order. They add tenant-scoped evaluation and institution foreign keys. Admission is transactional. The HTTP runtime persists a bounded owner lease with each job, lets peer workers request cancellation, and fails expired jobs with their retained partial results.
- The fixture transfer reads an existing SQLite file in a snapshot and inserts only allowlisted application tables into an empty PostgreSQL target under one transaction. An unknown table or column, an occupied target, or a failing constraint prevents partial imports. The command prints counts without historical contents.
- Local validation used a disposable native PostgreSQL 16 process on loopback with synthetic fixtures. It exercised the real HTTP app, migrations, constraints, concurrent admission, cross-worker cancellation and process termination, historical SQLite fixture transfer and rollback, and PostgreSQL database-level snapshot restore. The tests use an isolated database or temporary schemas.

With an empty, disposable local PostgreSQL database and a loopback connection URL in `ACUITY_LOCAL_POSTGRES_URL`:

```sh
npm run test:postgres
npm run postgres:fixtures -- migrate
npm run postgres:fixtures -- transfer-fixtures /path/to/synthetic.sqlite
```

The server tests use unique temporary schemas and require permission to create them. The test suite reports a skip without the local URL. Keep synthetic snapshots outside Git. Production data imports require a reviewed source, schema and tenant mapping, row counts and restore rehearsal.

The HTTP adapter uses one PostgreSQL connection per server process through a bounded worker bridge. This keeps transaction behavior shared with SQLite. Network latency blocks that process's current request while its database statement finishes. Measure throughput under hosted latency and move to asynchronous pooled repositories before higher-volume hosting. Do not mix legacy isolated repository admissions and HTTP admissions in the same running deployment. The fixture entry point rejects production mode and non-loopback database hosts.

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
