# Acuity AI Sandbox V1.1

Local Control Center, Skills Studio and AI Workspace for Acuity's skills-first institutional runtime.

## Run locally

Use Node.js 24.14 or later in the Node 24 line.

```sh
npm ci
npm run build
npm start
```

Open http://127.0.0.1:4173. V1.1 always uses fixtures, including when a previous environment file requests OpenAI mode. The server binds to loopback and uses a fixed synthetic administrator identity. Production mode exits at startup.

In **AI Workspace**, try “Research the Northbridge territory, plan a campaign, and draft an email.” Automatic discovery reads the active skill metadata and selects up to three authorized skills. Send a follow-up to see the deterministic fixture identify prior conversation context. Conversations and executions persist in `data/sandbox.sqlite`. The workspace supports copy and text export.

## Manage skills and references

1. In **Knowledge Base**, add a synthetic reference or import plain text from a local `.txt` or `.md` file. Approve its immutable revision before attaching it to a skill.
2. In **Skills Studio**, create a draft and assign its domain, roles and approved references and tools. Validate generated Agent Skills metadata and run a fixture test.
3. Approve a version, then explicitly activate it. Only one approved version per skill can be active. To roll back, select an older approved version and set it active. Activation changes the pointer and preserves both versions.
4. Use **Inspect SKILL.md** to view the portable representation or export it. The skill directory name must match the exported `name`. Studio-managed records remain in SQLite. Runtime tool and reference associations are resolved within the current tenant. When moving a package to another tenant, review and remap source IDs before publishing.
5. Repository packages in `skills/` supply trusted baseline versions. An untouched package is read from the repository at startup. The first Studio lifecycle write snapshots it into tenant-managed storage and that record takes precedence thereafter. Repository updates to an overridden package require an explicit new Studio revision. The server never writes back to the repository or discovers uploaded scripts. To adopt an approved exported package as a new repository baseline, review its text, put it under `skills/<name>/SKILL.md`, and restart. An existing tenant override remains authoritative.

Role checks occur on writes and runtime selection. Discussion of external publishing in a skill is informational. This build provides only read-only local tools. Approved references are retrieved lexically and treated as data. Conversation uploads are deferred. Knowledge imports accept text only and are rendered as text.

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
