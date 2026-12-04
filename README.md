# Acuity AI Sandbox V1

A local administration console for Acuity's skills-first AI runtime. Marketing and enrollment are the first implemented domain.

## Run locally

Use Node.js 24.14 or later in the Node 24 line.

```sh
npm ci
npm run build
npm start
```

Open http://127.0.0.1:4173. In **AI Workspace**, try “Research Northbridge territory, plan a campaign, and draft an email.” Automatic discovery runs Territory Intelligence, Campaign Strategy and Content Development in that order. The output, sources and usage details are available in **Execution History**. Browser refreshes and server restarts preserve the local database.

Fixture mode is the default. It exercises routing, knowledge lookup, structured rendering, persistence and audit records using deterministic outputs. It reports zero provider usage because it does no inference.

## Optional live OpenAI execution

Copy `.env.example` to `.env`. Enable `ACUITY_MODE=openai`, add `OPENAI_API_KEY` from an API project with billing and access to the configured model, and set `ACUITY_DAILY_USD` to an approved positive daily estimate cap. Restart the server. The default model is `gpt-5.4-mini`. A different model requires both per-million-token rates and a rate date. Pricing is in USD. Estimates apply the full input rate even to cached input. Unmetered attempts retain a conservative estimate reservation until the UTC day resets.

- [OpenAI Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create)
- [OpenAI published pricing](https://developers.openai.com/api/docs/pricing)

The key stays on the server. Live calls send the task, applicable skill instructions, synthetic references and bounded follow-up context to OpenAI using the Responses API. Treat this local environment as synthetic-only. For a provider-side spending boundary, use the controls available to your API project. The app cap is an estimate guard and provider invoices can differ.

The app listens on loopback and uses a fixed local demo identity. Production mode exits at startup. Public deployment depends on institutional sign-in, tenant provisioning, hardened infrastructure and a production storage adapter.

## Verify

```sh
npm test
npm run build
npm run test:browser
```

Browser tests use installed Google Chrome and a throwaway database. Set `PW_CHANNEL` to another installed Chromium channel if needed. The server defaults to port 4173 and the browser suite uses 4174. Runtime tests use temporary or in-memory SQLite and mock provider transport. The local store defaults to `data/sandbox.sqlite`.
