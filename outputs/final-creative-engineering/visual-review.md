# Rendered visual review

The before captures use a separate fixture build from Git commit `231c963`. The after captures use the integrated fixture preview. The older Overview image is retained as historical context.

| Browser evidence | What to inspect |
| --- | --- |
| `01-overview` through `04-restored` | Platinum particle distribution at rest, intermediate motion, contracted endpoint and restored sphere |
| `15-overview-to-workspace` | Workspace landing after using the actual navigation link |
| `05-assistants-directory` through `09-domain-relationships` | Compact desktop at 1180 px, explicit capability categories, native selection and contextual handoff |
| `10-optical-rest` and `11-optical-response` | Local highlight on the Knowledge Base window |
| `12-administration` | Skill registry over the shared environment |
| `13-mobile` and `14-reduced-motion` | Relationship layout at 390 px and static nucleus treatment |

The rendered review exposed a weak selected-mode treatment. The active style now takes precedence over the shared secondary button style. The inspected mobile layout stacks the capability groups. The fixed background changes at the viewport boundary in full-page captures of longer screens.

`motion/integrated-overview-and-discovery.webm` records the integrated browser session. The particle endpoint segment uses the renderer diagnostic. The subsequent Overview-to-Workspace transition, capability selections and optical response use ordinary UI interaction.

Run `node outputs/final-creative-engineering/capture.mjs` from the repo root with the fixture preview on port 4173 and Playwright Chromium installed. Set `ACUITY_BASELINE_URL` to an independently built fixture server at the baseline commit to regenerate the before screenshots. The timed diagnostic is reproducible with `scripts/spatial-renderer-soak.mjs`.
