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
