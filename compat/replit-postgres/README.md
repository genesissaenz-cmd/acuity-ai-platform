# Generic PostgreSQL capability probe

This small package contains only generic PostgreSQL SQL and synthetic records. It has no application schema, product branding, institutional data, or Acuity source. It is intended for an authorized operator to copy into a new, isolated Replit test project before any application source is imported.

## Read-only preflight

Use a PostgreSQL 16+ database and keep `DATABASE_URL` in the project's Secrets tool. Run `./preflight.sh`. It reports server version, role flags, schema rights, extension availability, TLS state, RLS catalog support, and current database name. It does not select or print records, create objects, or change settings. A failed connection is reported without printing the URL.

## Active disposable-database check

Only run this after an owner explicitly authorizes an active database test. Create a dedicated disposable database whose name includes `disposable`, `scratch`, or `throwaway`; put only synthetic data there. Store its URL as `DATABASE_URL` in the isolated test project. Then set `ACTIVE_TEST_AUTHORIZATION=I_AUTHORIZE_DISPOSABLE_ONLY` and run `./active-test.sh`.

The script checks the database name before connecting, requires explicit authorization, starts one transaction, and rolls back its test role, schema, table, row, function, and trigger. It tests role creation, function/trigger creation, a tenant RLS policy, forced RLS, and an immutable update trigger. It writes no durable records. The connected role needs `CREATEROLE` or administrator-equivalent permission. Do not run it against development, staging, production, or a shared database.

## Replit use

Create a new isolated Replit test project with no imported Acuity code and a dedicated synthetic PostgreSQL database. Add only `DATABASE_URL` to Secrets; do not paste its value into the Shell or chat. Add `psql` to the test project environment if it is not available. Run the read-only preflight first. Run the active test only with the explicit authorization and disposable database described above. Save the JSON/text result without credentials. Do not publish the test project.
