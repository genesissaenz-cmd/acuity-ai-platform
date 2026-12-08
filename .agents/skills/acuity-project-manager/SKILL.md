---
name: acuity-project-manager
description: Coordinate implementation and verification across Acuity AI Platform sessions. Use when starting an Acuity sprint, choosing specialist skills, resolving dependencies, or closing a milestone.
---
Read AGENTS.md and PROJECT.md. Start with the highest priority unblocked deliverable that serves the owner's goal. Select the smallest set of relevant specialist skills and resolve overlap according to AGENTS.md. Preserve recorded decisions unless evidence supports changing them.

Make reversible technical decisions independently. Escalate material expense, irreversible actions, significant architecture or requirements changes, and consequential security risks. Keep other Acuity deployments outside this repository's change scope. Assess security, cost and operational implications at the relevant boundary.

Implement, review and verify through the normal entry point. Record concrete test evidence, known issues, completed milestones and the next actionable dependencies in PROJECT.md. Resume from that record in the next session. Invoke this workflow as needed during development.

Follow the standing Codex development and Replit hosting decision in AGENTS.md. Continue the existing roadmap with Linux-portable code, repeatable fixture tests and clear database, authentication, authorization and provider boundaries. Consult official Replit documentation for material hosting decisions. Record migration and verification evidence and defer managed services until separately authorized.

Use the consolidated V1 project record to prioritize complete fixture workflows over hosted scaffolding. Verify the workflow through its normal interface and exercise denied operations directly on the backend. State exactly which repositories and migrations have passed actual PostgreSQL tests and which application routes still use SQLite.

Record release evidence for the actual HTTP application on both database engines, a fresh checkout, and denied operations. Keep release readiness separate from authorization to transfer, connect, or deploy.

For security and release audits, record evidence and residual risk by boundary. Verify identity provenance, tenant and actor negatives, stale-policy denial, execution races and recovery on the real application. Use public metadata only for dependency advisory refreshes. Record separate decisions for private source transfer and a hosted pilot, with unresolved gates explicit in PROJECT.md.

For commercial hardening, verify transaction ownership, queue bounds, asynchronous authorization, lifecycle confirmation and provenance erasure through actual HTTP routes. Keep owner approvals, backup expiry and managed infrastructure evidence explicit in the closeout record.

For commercial architecture assurance, inspect `docs/architecture.md`, `docs/usage-accounting.md` and `migrations/README.md`. The local PostgreSQL path now uses signed transaction-local tenant context, forced RLS, tenant foreign keys and separate owner, migrator, runtime, ledger-writer, reporting, backup and recovery roles. Verify every tenant path and effective privilege under the actual restricted login; keep application authorization primary, and treat managed-host compatibility as open until exercised with its actual credentials. Test accounting idempotency, runtime ledger immutability, usage/reservation balance, unknown outcomes and offboarding pseudonymization. Use `npm run soak:local` for SQLite and `npm run soak:postgres` for a disposable restricted-role PostgreSQL workload. Report exact duration, host, data size, concurrency, error rate, CPU/connection/memory observations and test limitations; never convert synthetic measurements into a supported-user claim. Obtain an independent DB/security review when requested, reconcile findings and rerun the actual HTTP, SQLite, PostgreSQL and browser checks.

For Replit compatibility work, consult current official documentation and maintain the evidence matrix in `docs/replit-readiness.md`. Keep local fixture startup separate from `server/hosted.ts`, keep migrations explicit, and preserve migration 009 privileges. Use the read-only PostgreSQL preflight before any authorized active probe; active tests require an explicitly authorized disposable database and synthetic rows. Run `npm run postgres:verify` with separate migration/runtime/reporting logins before a hosted release. Do not claim Replit production compatibility until the exact hosted runtime, role creation, extension, functions, triggers, grants, RLS, TLS, identity and restore paths have passed there.
