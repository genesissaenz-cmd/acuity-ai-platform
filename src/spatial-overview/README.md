# Acuity Spatial Intelligence overview studies

The composition study is available both as a local independent preview and as the application's overview. The production route lazy-loads this composition after `/api/bootstrap` and only passes the domain names, assistants, skills and activity returned for the current server-derived identity. Other application sections remain in the existing React/Vite/Express application. The independent preview remains on `127.0.0.1:4182`; the graphics lab remains on `127.0.0.1:4181`.

## Open the concepts

- `/spatial-overview.html` — Photonic Intelligence
- `/spatial-observatory.html` — Spatial Observatory
- `/intelligence-studio.html` — Intelligence Studio

Run with `npm run spatial:overview`. The controls and rendering diagnostics are absent from the customer-facing pages. In the standalone preview, concept links return to the local app on port 4190 and the composer explicitly states that it sends no task and runs no inference. In the integrated app, navigation stays within the existing application, the workspace shortcut opens its real task page, and the visible domain and capability details are filtered from the server bootstrap response.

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

## Data and authorization boundary

The standalone preview uses synthetic framework fixtures and is labeled as a synthetic demonstration. The integrated app does not use fixture capability records for assistant or skill details: it receives the already filtered `/api/bootstrap` result, then maps only those records into the scene. The renderer accepts the authorized domain list so hidden domains are not exposed through canvas controls. Workspace navigation returns to the existing task workflow; no AI provider call was added.
