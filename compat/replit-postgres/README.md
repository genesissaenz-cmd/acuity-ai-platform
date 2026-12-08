# Generic PostgreSQL capability probe

This small package contains only generic PostgreSQL SQL and synthetic records. It has no application schema, product branding, organization data, proprietary source, credentials, or private repository metadata. Copy this directory or use the independent ZIP archive when preparing a new isolated Replit test project.

## Read-only preflight

Use a PostgreSQL 16+ database and keep `DATABASE_URL` in the project's Secrets tool. Run `./preflight.sh`. It reports server version, role flags, schema rights, extension availability, TLS state, RLS catalog support, and current database name. It does not select or print records, create objects, or change settings. Connection credentials are parsed into a short-lived mode-0600 password file and never passed as process arguments or printed.

## Active disposable-database check

Only run this after an owner explicitly authorizes an active database test. Create a new database in an isolated project whose name includes `disposable`, `scratch`, or `throwaway`; put only synthetic data there. Store its URL as `DATABASE_URL` in the isolated test project. Set `EXPECTED_DATABASE_NAME` to the exact database name, `EXPECTED_DATABASE_OWNER` to the dedicated database owner, and `ACTIVE_TEST_AUTHORIZATION=I_AUTHORIZE_DISPOSABLE_ONLY`, then run `./active-test.sh`.

The active script first verifies the exact expected database name and owner, confirms the current role owns it, and refuses any non-extension user schemas, tables, views, materialized views, sequences, or foreign tables. It also refuses collisions with its probe role/schema. The database-name convention is only one guard; emptiness, dedicated ownership, exact-name confirmation, and explicit authorization are also required. It then performs synthetic role/schema/table/RLS/function/trigger/extension operations in one transaction and rolls everything back. The connected owner needs `CREATEROLE` or administrator-equivalent permission. It does not alter existing relations, data, extensions, roles, or schemas. Do not run it against development, staging, production, or a shared database.

## Replit use

Create a new isolated Replit test project with no imported application source or organization data and a newly created synthetic PostgreSQL database owned by the test database owner. Add `DATABASE_URL` to Secrets; do not paste its value into the Shell or chat. Ensure `node` and `psql` are on PATH. Run `./preflight.sh` first. The preflight may report active-only capabilities as `unverified`. Run `./active-test.sh` only with the exact expected database name, exact expected database owner, explicit authorization, and empty-database conditions described above. Save the JSON result without credentials. Do not publish the test project. No Replit project, database, or service has been created by this task.
