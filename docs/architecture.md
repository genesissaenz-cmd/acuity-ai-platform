# Application architecture and trust boundaries

## Current architecture inventory

```text
React + Vite UI
  └── same-origin JSON/SSE routes (Express)
      ├── authentication provider → Acuity membership and policy resolution
      ├── application services: governance, catalog, evaluation, workflow, lifecycle
      ├── execution: planner → context assembler → authorized tools → skill runtime → provider interface
      ├── repositories: Store, catalog/governance/lab services → async Database contract
      └── infrastructure adapters: SQLite fixture, PostgreSQL pool, fixture provider, mock-only provider transport
```

The core remains a modular monolith. HTTP routes compose application services; persistence is asynchronous and parameterized behind `Database`. Domain and role checks are Acuity-owned. The identity adapter supplies a verified principal, not permissions. The fixture provider is deterministic and tools are server-allowlisted. Skill Markdown and knowledge are untrusted inputs. Provider-specific request/response handling stays in `server/provider.ts`.

## Tenant and database invariants

- Derive tenant and actor from the authenticated principal and current Acuity membership. Never accept authority from browser claims, skill text, reference content, or provider output.
- Every read and write must carry a tenant predicate; actor-owned records also require actor scope. Recheck mutable authority in the transaction that publishes consequential state.
- Use tenant-scoped transaction coordination for multi-record state transitions. Acquire multiple tenant locks in sorted order. Keep provider and other network work outside database transactions.
- PostgreSQL transactions retain a single client; escaped asynchronous work after completion must fail. Pool, queue, statement, lock and callback deadlines remain bounded.
- Add schema constraints only after checking existing data, transfer order and both storage adapters. Schema constraints complement application authorization; they do not replace it.

PostgreSQL RLS is **deferred by design**. Application reads commonly use standalone pooled statements outside a transaction, and current connections share one service role. Safe RLS requires trusted tenant context on every read and transaction, a non-bypass runtime role, and explicit migration/worker behavior. Enabling policies before those boundaries exist risks either breaking valid requests or creating false assurance. Before managed hosting, choose the role model, route all scoped access through tenant context, test unset and forged context, and verify bypass/owner privileges with deployed credentials.

Core PostgreSQL records currently have uneven tenant foreign-key coverage. Adding foreign keys to executions, knowledge, skills, references, conversations, audit and scenarios requires a verified institution registry and an orphan cleanup/transfer plan. Preserve the current tenant predicates and add a staged migration before managed institutional data is loaded.

## Process and deployment boundaries

Local SQLite serializes its single handle. PostgreSQL has bounded asynchronous pooling and persistent execution leases. HTTP read-rate buckets, open SSE stream counters and worker admission are process-local; write quotas are database-backed. Multi-process hosting must use managed ingress limits and a deliberate shared worker/lease topology. Do not add Redis or a hosted queue without an evidenced need and approval.

Hosted authentication, public ingress, database role separation/TLS, backup and restore, audit custody, shared limits, and provider egress remain external readiness gates. Fixture configuration must remain fail-closed. No live provider connection is authorized by configuration alone.

## Extension rules

- A new provider implements the neutral result/usage contract and declares capabilities; vendor transport and error handling stay inside its adapter.
- A new skill is data plus a validated versioned package. It does not execute uploaded code or grant tools. Tool permissions come from server policy.
- A new integration starts with a versioned contract, scoped credential boundary, idempotency key, signed webhook validation where relevant, durable event record/outbox for consequential effects, and explicit duplicate/retry/reconciliation behavior. No production contract is inferred from a fixture.
- New database work needs forward migrations, rollback/restore evidence, tenant and actor negative tests, transfer behavior, query-plan evidence when it adds list queries, and a documented owner for data retention.
- New financial work needs append-only events, idempotency, integer currency units, immutable rate-card identifiers, reservation/release behavior, reconciliation cases and clear labels separating estimates from invoiced charges.
