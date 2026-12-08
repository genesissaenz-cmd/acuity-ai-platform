# Project instructions

- Preserve React, Vite, Express, TypeScript, and the existing SQLite/PostgreSQL adapters.
- Do not run database migrations from application startup. Use the explicit migration command and verify the resulting schema and role grants.
- Keep local fixture startup loopback-only. Hosted startup must use the separate `start:hosted` entry point and must fail closed without a real identity adapter and restricted PostgreSQL roles.
- Replit workspace Run uses `start:replit:dev`, which builds and starts the hosted runtime against the isolated development database and the Replit editor origin. It requires a real identity adapter and verified restricted runtime/reporting roles; never switch it to the local fixture entry point to make Preview appear.
- Do not enable fixture administrator authentication, live AI inference, external integrations, deployment, or infrastructure provisioning without separate owner authorization.
- Keep every secret in the Replit Secrets tool and all non-sensitive values in project configuration. Never print connection strings or secrets.
- Use synthetic records in development and test changes against a disposable PostgreSQL database before any hosted database.
- PostgreSQL 16 or later is required by migration 009. Replit publish-time schema propagation is not the Acuity migration mechanism: it omits required functions, triggers, grants, and has limited role support.
- Use one public service port and bind hosted requests to `0.0.0.0`; use the exact approved HTTPS origin and explicitly configured proxy hop count.
- Use the repository lockfile and `npm ci`. The declared Node engine is 24.14 through 24.x; confirm the runtime offered by the imported Replit project before relying on it.
- Do not treat Replit documentation as proof that Acuity's roles, `pgcrypto`, functions, triggers, RLS, backups, restore, or pooled connections work in a specific project. Run the documented preflight and obtain hosted validation before release.
