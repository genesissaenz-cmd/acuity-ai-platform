# Acuity AI Local Release Candidate

Local Control Center, Skills Studio and AI Workspace for Acuity's skills-first institutional runtime.

## Run locally

Use Node.js 24.14 or later in the Node 24 line.

```sh
npm ci
npm run build
npm start
```

Open http://127.0.0.1:4173. The local server always uses fixtures, including when a previous environment file requests OpenAI mode. The server binds to loopback and uses a fixed synthetic administrator identity. Production mode exits at startup.

In **AI Workspace**, try “Research the Northbridge territory, plan a campaign, and draft an email.” Automatic discovery reads the active skill metadata and selects up to three authorized skills. Send a follow-up to see the deterministic fixture identify prior conversation context. Conversations and executions persist in `data/sandbox.sqlite`. The workspace supports copy and text export.

## Manage skills and references

1. In **Knowledge Base**, add a synthetic reference or import plain text from a local `.txt` or `.md` file. Approve its immutable revision before attaching it to a skill.
2. In **Skills Studio**, create a draft and assign its domain, roles and approved references and tools. Validate generated Agent Skills metadata and run a fixture test.
3. Approve a version, then explicitly activate it. Only one approved version per skill can be active. To roll back, select an older approved version and set it active. Activation changes the pointer and preserves both versions.
4. Use **Inspect SKILL.md** to view the portable representation or export it. The skill directory name must match the exported `name`. Studio-managed records remain in SQLite. Runtime tool and reference associations are resolved within the current tenant. When moving a package to another tenant, review and remap source IDs before publishing.
5. Repository packages in `skills/` supply trusted baseline versions. An untouched package is read from the repository at startup. The first Studio lifecycle write snapshots it into tenant-managed storage and that record takes precedence thereafter. Repository updates to an overridden package require an explicit new Studio revision. The server never writes back to the repository or discovers uploaded scripts. To adopt an approved exported package as a new repository baseline, review its text, put it under `skills/<name>/SKILL.md`, and restart. An existing tenant override remains authoritative.

Role checks occur on writes and runtime selection. Discussion of external publishing in a skill is informational. This build provides only read-only local tools. Approved references are retrieved lexically and treated as data. Conversation and Knowledge imports accept bounded text or Markdown. Attachments are scoped to the conversation owner.

## Evaluation Lab and runtime

Create a scenario for an approved skill version. Supply a task, a step limit and optional expected text, tool IDs and source IDs. Select scenarios to run a suite, or choose another approved version of the same skill to compare against the same scenario. Review and export the deterministic assertions, traces and exact execution references. Editing a scenario creates a new revision number and leaves retained result snapshots intact.

Workspace runs resolve active versions. Evaluation runs may use approved historical versions with the same role restrictions. A skill may pin up to two dependencies. The runtime orders and deduplicates those steps, rejects unavailable dependencies and cycles, and caps the full plan at three steps. A configured approval gate requires a local administrator to acknowledge the run. Fixture examples come from the packages. Studio skills exercise the generic fixture contract without provider-specific branches.

The database persists run state, the exact plan and a bounded owner lease. PostgreSQL workers can request cancellation across processes. Recovery marks an expired run failed and preserves completed steps and conservative reservations. SQLite remains the single-process development default. Earlier V1.1 records remain readable and do not gain reconstructed instruction snapshots. The Evaluation Lab pages retained results for the current tenant and compares versions against the same scenario revision.

## Provider contract

| Area | Current contract |
| --- | --- |
| Selection and configuration | A provider owns its model ID, mode, dated rate configuration, reservation and UTC cap. The app entry point passes the fixture provider directly. The OpenAI-shaped adapter accepts a controlled mock transport for offline tests and rejects direct global fetch. |
| Context | Server-derived tenant, actor and role control admission and tool scope. The provider gets only the current task, versioned skill, a bounded excerpt of the selected conversation, eligible tool results and validated prior sections. Unrelated user profiles and persistent work records stay out of the envelope. |
| Structured output and tools | Return a text section with source IDs and optional usage. The adapter rejects unsupported output items, and the runtime validates result structure and cited sources against admitted tool results. Tool calls are dispatched by the runtime under its read-only allowlist. |
| Cancellation and streaming | Providers receive an abort signal. Each runtime step has an 18-second deadline and the queue preserves lower-level trace outcomes. The interface currently consumes a final structured result. Streaming will require a separate bounded event contract and partial-result handling. |
| Errors and retries | The mock adapter normalizes authentication, rate limit, temporary response, other rejection, timeout, transport and decoding failures. It retries a temporary HTTP 5xx once within the runtime deadline. It does not automatically retry throttled or ambiguous transport failures. |
| Usage and cost | Mock tests exercise validated input, output and cached token fields, dated rate estimates, concurrent reservations and conservative reconciliation. Fixture execution makes no provider requests and reports no provider usage. |

Deterministic assertions, future model-assisted assessments and human review are separate evidence types. The evaluation interface can accept another typed assessment implementation later. Human review should record a reviewer identity, rubric, decision and rationale against the exact execution and plan before any production procedure relies on it.

## Verify

```sh
npm test
npm run build
npm run test:browser
```

Browser tests use installed Google Chrome and a throwaway SQLite database. Set `PW_CHANNEL` to another installed Chromium channel if needed. The browser suite uses port 4174. Provider contract tests use an injected mock transport and synthetic credentials in memory.

## Readiness checklist for an authorized future live integration

- Record written authorization for the provider, model, approved data classes, account/project, operator and budget.
- Review provider retention and institutional privacy controls. Confirm which skill inputs and approved references may leave Acuity.
- Add a separately reviewed, explicitly authorized live transport with allowlisted egress, server-side credential storage, redaction and a fixture-only fallback. The current entry point stays on fixtures even with an old live configuration.
- Establish provider project limits, a dated rate configuration and reconciliation for retries, cached tokens and failed requests.
- Verify replay, cancellation, timeout and budget controls using mocks before a separately approved bounded live smoke test. Record its results and costs before enabling any broader use.

## Portability and hosting

Local defaults are loopback, port 4173 and a SQLite file under the repository's `data` directory. Set `ACUITY_HOST` (loopback only), `PORT` or `ACUITY_DB` to change them. Set `ACUITY_TEST_PORT` to avoid a browser-test port conflict. On Linux, use Playwright's bundled Chromium with `npx playwright install --with-deps chromium` where browser dependencies can be installed, then run `PW_CHANNEL=bundled npm run test:browser` against an existing build.

The controlled provider contract tests may set `ACUITY_PROVIDER_ENDPOINT` to verify request routing against their injected transport. The normal app entry point uses fixtures regardless of that setting. See the [standing hosting decision and migration plan](migrations/README.md).

For an isolated Render staging deployment with Clerk authentication and Render-internal PostgreSQL, see the [Render deployment profile](docs/render-deployment.md). This does not change the fixture-only `npm start` path.

For a Replit GitHub import, the workspace `Run` command in `.replit` builds and starts the disposable fixture demo at the assigned `replit.dev` origin. This gives Agent a working preview without managed database or identity credentials. Replit publishing remains a separate hosted path and requires the identity, PostgreSQL roles, migrations, and secrets described in the hosting checklist. Do not enter real institutional data in the fixture preview.

## Consolidated V1 fixture walkthrough

Open **Institutions**, **Users & Roles**, and **Assistants** to inspect the synthetic organization, manage memberships and create versioned assistant profiles. The **Marketing Workflow** demonstrates a shared three-skill draft, administrator review, referral issuance and attribution from matching mock events. Use **Usage & Costs** for tenant-scoped reports and **Evaluation Lab** for exact run inspection and human reviews. Sign-in remains a local fixture binding selected at process startup.

The HTTP app defaults to SQLite and also runs against local PostgreSQL. Set `ACUITY_STORAGE=postgres` with a disposable loopback `DATABASE_URL`. Health and database readiness are available at `/api/health` and `/api/ready`. The host and all model providers remain fixture-only. See the [migration checklist](migrations/README.md), [workflow handoff](docs/workflow.md), and [security boundaries](docs/security.md).


## Local release candidate

Both storage engines use the same application workflows. Workspace attachments accept validated text and Markdown. Skills Studio accepts single-file ZIP skill packages. Evaluation Lab can install the [marketing pilot cases and review rubric](docs/marketing-pilot.md). The institutional registry transcribes the Acuity Seven Domain Framework presentation. Its 30 positions use the presentation's domain manager role groups and position allocations.

Keep the repository private. The existing package metadata references ISC. Confirm distribution rights and attribution for proprietary branding and institutional material with the owner before changing visibility or licensing.

## Local public research prototype

Open `/#research` after the normal local build/start. Search public subjects and areas, select candidate sites, then review captured evidence, local Qwen structured output and field validation. Requires local SearXNG JSON on port 8080 and Ollama `qwen3.5:4b` on port 11434; keep both private. Research is in the primary navigation. Filter website candidates, directories and social results; load additional search pages and append sites to a retained queue without a fixed total-site cap. Processing is paced, cancelable and resumable. Page reload reconnects to progress. Coverage and withheld fields remain explicit; evidence matches are not proof of accuracy or deliverability. Results remain in local-server memory and can be exported manually; restarting that server clears the session. See [local research boundaries and verification](docs/local-research.md). Run `npm run test:research` for offline regressions; `npm run research:benchmark` explicitly exercises local inference on the five public fixtures.
