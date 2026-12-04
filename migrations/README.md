# Codex development and Replit hosting

**Standing decision, December 4, 2026.** Develop and verify locally with Codex. Keep the existing React, Vite, Express and TypeScript stack portable on Linux. Replit is the intended first hosted environment for the app, managed PostgreSQL, authentication and managed AI integrations. The eventual import source is a private GitHub repository with the lockfile, migration history and portable skill packages checked in.

The local entry point remains loopback-only and fixture-only. A hosted entry point will need to bind to the configured internal port on a non-loopback interface, accept only its configured public origin and use a production identity adapter. Keep Replit authentication responsible for verified identity and sessions. Acuity owns mapping from issuer and subject to organization membership and role, authorization for every operation, skill and tool policy, and usage limits. Use a managed provider adapter at the transport boundary after authorization, with model, endpoint and credentials supplied by the environment. Preserve the fixture adapter and independent spend controls.

## Database migration

- SQLite applies numbered, transactional migrations in `server/db/sqlite-migrations.ts`. The initial migration records its version and adopts existing V1.2 tables without rewriting records.
- `postgresql/001_baseline.sql` is a fresh-database PostgreSQL baseline. It keeps tenant and actor in the database keys and uses JSONB, time-zone-aware timestamps and explicit sequence columns. It is tracked for review and has yet to run against PostgreSQL.
- Before moving data, implement the PostgreSQL repository adapter. Map SQLite JSON queries and row-order assumptions to JSONB and sequence columns. Serialize reservation admission per tenant in a transaction, and specify worker ownership and recovery semantics before scaling beyond one worker. Keep tenant and actor checks in every repository operation and run the same contract tests for both adapters.
- Apply versioned PostgreSQL migrations to a separately authorized test database using an error-stopping migration runner. For any later transfer, export only approved data, preserve IDs and insertion order, compare scoped counts and relationships, and exercise restore before cutover. Read the managed connection string from `DATABASE_URL` through server configuration.

Public startup remains gated on identity, storage and proxy checks. Import, hosting, auth setup, service provisioning, deployment and any live AI requests require separate approval.

## Official Replit references

- [Ports and published web services](https://docs.replit.com/references/project-setup/ports)
- [Managed SQL database](https://docs.replit.com/pt/references/data-and-storage/sql-database)
- [Authentication](https://docs.replit.com/pt/references/auth-and-identity/authentication)
- [Managed AI integrations](https://docs.replit.com/pt/references/integrations/replit-ai-integrations)
- [Import an existing project](https://docs.replit.com/pt/build/welcome)
