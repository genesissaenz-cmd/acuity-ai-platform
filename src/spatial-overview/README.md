# Acuity Spatial Intelligence overview studies

This isolated preview is a local customer-facing composition study. It mounts the existing institutional visualization helpers in a new React entry point and keeps the established native Three.js particle engine. The overview canvas runs in a dedicated Vite process on `127.0.0.1:4182`; the graphics lab remains on `127.0.0.1:4181`.

## Open the concepts

- `/spatial-overview.html` — Photonic Intelligence
- `/spatial-observatory.html` — Spatial Observatory
- `/intelligence-studio.html` — Intelligence Studio

Run with `npm run spatial:overview`. The controls, rendering diagnostics, and concept links are absent from the customer-facing pages. Each includes a synthetic demo indicator; the composer explicitly states that it sends no task and runs no inference.

## Rendering and lifecycle

`nucleus-runtime.ts` owns a Three.js `WebGLRenderer`, one shared particle formation, restrained bloom, SMAA and output color management. The renderer uses the scene's established spatial interaction and domain annotation modules. It caps the default device pixel ratio at 1.5, reduces the particle budget on narrow screens, and adapts render resolution after sustained slow or fast frame windows. The render loop stops when the page is hidden, the canvas is off-screen, a WebGL context is lost, or the host unmounts. Resize, visibility, pointer, keyboard, media-query, observer and context handlers are removed on disposal. Geometry, materials, composer passes and renderer resources are disposed with the host.

The exposed `window.__acuitySpatialOverview` handle is a development verification hook; it is not referenced by the interface. It reports renderer/drawing-buffer/post-target sizes, particle count, frame intervals, CPU submission time, sampled GPU time where `EXT_disjoint_timer_query_webgl2` is available, and renderer resource indicators.

## Provisional design tokens

- Background: `#06090d`; raised surfaces: `#0d1218` with translucent cool-black layers.
- Primary text: `#e7edf1`; supporting text: `#9baab4`; muted metadata: `#798995`.
- Accent: restrained ice blue around `#a7d8f0`; nucleus palette: silver and platinum.
- Borders: low-contrast cool steel, typically `rgba(185, 205, 219, .13)`.
- Typography: system UI stack (`-apple-system`, `BlinkMacSystemFont`, `Segoe UI`, sans-serif); numeric facts use tabular figures. Monospaced text is reserved for the graphics lab.
- Motion: slow ambient movement and direct pointer-driven orbit; reduced motion freezes shader time and removes CSS transitions.

## Fixture and integration boundary

The overview imports the existing domain contract and fixture helpers, but this preview does not connect to an authorization-aware backend. Counts and domain records are synthetic fixture values and are labeled as such. No assistant, skill or execution activity is invented. The existing application destinations are opened as links on port 4190. Wiring an authenticated live data source is outside this isolated visual preview.
