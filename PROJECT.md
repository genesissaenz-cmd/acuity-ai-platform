# Project record

## Status

Sandbox V1 implements seven sections and three Marketing skills. The initial data set is synthetic. The feasibility study, approved platform branding and approved institutional content were unavailable in the inspected project locations. The full seven-domain institutional framework remains product context.

## Decisions

- Use TypeScript throughout. React and Vite build the SPA, Express provides same-origin HTTP, and SQLite supplies transactional local persistence through Node 24. Keep the storage boundary replaceable for PostgreSQL.
- Separate Codex skills in `.agents/skills` from versioned application packages in `skills`. Runtime routing is deterministic. The bounded workflow chains selected skills in registry order and exposes only a read-only knowledge lookup. Tenant and role checks derive from server identity. User prompts and references are treated as untrusted model inputs.
- Provide fixture and OpenAI adapters with a common result and metering contract. Bound provider context, timeout, output and concurrent execution. Reserve estimated live cost transactionally before dispatch. Record invocations, duration, outcome and model-returned token usage when available.
- Separate local and future production environment templates. Keep secrets, build output, and databases out of Git.

## Provisional design standards

Use a navy sidebar, cobalt actions, neutral surfaces, system sans-serif type, and a compact responsive grid. Keep one primary action visible near each task. Use visible labels, strong focus indicators, textual statuses and native controls. Reserve synthetic/live labels for places where they change interpretation. Branding is provisional.

## Toolkit

| Area | Discoverable skills |
| --- | --- |
| Coordination and skill creation | `acuity-project-manager`, `skill-creator` |
| Verification and methodology | `superpowers:verification-before-completion`, `playwright` |
| Architecture | `mattpocock-skills:codebase-design`, `mattpocock-skills:domain-modeling` |
| API and engineering | `agent-skills:api-and-interface-design`, `agent-skills:security-and-hardening` |
| Design and web implementation | `ui-ux-pro-max`, `frontend-design`, `build-web-apps:frontend-app-builder`, `impeccable` |
| Handoff | `figma:figma-spec` |
| React, composition and accessibility | `build-web-apps:react-best-practices`, `vercel-composition-patterns`, `web-design-guidelines` |
| AI runtime and API | `agent-skills:context-engineering`, `openai-docs`, `openai-developers:agents` |
| Integrations and data | `mcp-builder`, `build-web-apps:supabase-postgres-best-practices` |
| Security and diagnostics | `security-best-practices`, `audit-context-building:audit-context-building`, `sentry:sentry-get-started` when authorized |

## Next work

1. Obtain approved institutional references and run a live smoke test with an authorized API project and explicit budget.
2. Integrate institutional identity, provision tenants, and move production storage to PostgreSQL with auditable isolation.
3. Add an approved read-only research integration with traceable citations, permission checks and separate tool cost controls.
4. Add governance for knowledge and skill versions, automated task quality evaluations, and retention controls.

## Known limitations

The demo identity is shared by browsers that can reach the loopback process. Knowledge ingestion uses synthetic seed records. No external research or publishing is enabled. The list and usage views cover up to 100 recent executions for the current actor. Failed requests can have unknown provider usage. Activity and usage require refresh after actions from another browser window.

## Verified milestone

- Initialized a local Git repository and validated the Codex manager skill and all three application skill packages.
- TypeScript check and Vite build passed. Six runtime tests passed, covering discovery, chaining, tenant and role boundaries, persistent audit history, invalid requests, mocked OpenAI usage, and concurrency and budget limits.
- Two Chrome Playwright tests passed, covering all seven sections, a three-skill task, source attribution, reload persistence, mobile navigation, keyboard focus and failure feedback. Reviewed the rendered desktop and mobile screenshots and ran the Impeccable detector with zero findings.
- Verified that the local server serves the fixture environment. Live OpenAI calls were not made. npm audit reported zero known vulnerabilities at verification time.

## V1.1 decisions and scope

- Retain React/Vite, Express, TypeScript and SQLite. Keep catalog storage, tool/retrieval dispatch, runtime execution and provider transport behind separate modules. The schema adds tenant-owned governance tables and actor-owned conversations without rewriting V1 execution rows.
- Skill lifecycle is draft → approved → active. Active is a pointer to an immutable approved version. Prior approved versions remain available for rollback. Repository packages are baselines and tenant-managed overrides are authoritative once edited. Reference revisions are immutable and the latest approved revision for an associated reference ID is used at runtime. Execution traces retain the versioned source text used for that run.
- Use the supplied gears asset in the sidebar. Keep the existing provisional palette and reduce the overview banner to a compact runtime summary. The asset alone does not establish an official platform brand standard.
- V1.1 always starts in fixture mode. A separate OpenAI adapter accepts only an explicitly injected transport. Tests inject local mocks. The provider readiness screen displays presence as a boolean and leaves connection status disconnected. No live connections, model calls or paid services were used.
- The fixed demo identity remains local-only. The external integration registry records boundaries and disconnected status. No feasibility study or approved institutional reference material was supplied for this sprint. Consult the prior V1 record for the original search scope.

## V1.1 outstanding work

1. Before live integration, obtain explicit authorization and approved data handling requirements, then follow the readiness checklist in README.
2. Introduce institutional authentication, account provisioning, staff/tenant administration, retention, and a PostgreSQL adapter before deployment.
3. Evaluate conversation attachments and a safe import/review workflow for more file formats. Current text import belongs to Knowledge Base.
4. Add an approved read-only external integration, larger-scale retrieval, and streaming transport only when a concrete use case and authorization exist.

## V1.1 verification

- TypeScript/Vite build, 11 runtime tests and 3 Chrome Playwright tests passed.
- Browser lifecycle covered importing and approving a reference, creating and validating a Parent-domain skill with authorized roles, testing it with local tools, approving and activating, invoking it in a conversation, revising it and rolling back. Also verified conversation rename/reopen and follow-up context, result download, mobile navigation, error feedback and persisted sidebar collapse.
- Runtime coverage included cross-tenant and cross-actor denial, approval and role restrictions, immutable versions, duplicate suppression, cancellation, concurrent reservation and budget enforcement, and offline adapter success, malformed responses, invalid tool and usage data, authorization errors, throttling, timeout and retry outcomes.
- Playwright started the real entry point with a deliberately conflicting mode setting and no key. Fixture execution still worked and Provider Readiness reported the disabled live mode. Desktop and mobile renders were reviewed. Impeccable reported zero detector findings.
- The live local smoke check on port 4173 returned seven domains, three active baseline skills and a disconnected provider.
