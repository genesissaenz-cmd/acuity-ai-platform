# Acuity Spatial Intelligence overview studies

The composition study is available both as a local independent preview and as the application's overview. The production route lazy-loads this composition after `/api/bootstrap` and only passes the domain names, assistants, skills and activity returned for the current server-derived identity. Other application sections remain in the existing React/Vite/Express application. The independent preview remains on `127.0.0.1:4182`; the graphics lab remains on `127.0.0.1:4181`.

## Open the concepts

- `/spatial-overview.html` — Photonic Intelligence
- `/spatial-observatory.html` — Spatial Observatory
- `/intelligence-studio.html` — Intelligence Studio

Run with `npm run spatial:overview`. The controls and rendering diagnostics are absent from the customer-facing pages. In the standalone preview, concept links return to the local app on port 4190 and the composer explicitly states that it sends no task and runs no inference. In the integrated app, navigation stays within the existing application, the workspace shortcut opens its real task page, and the visible domain and capability details are filtered from the server bootstrap response.

## Rendering and lifecycle

`nucleus-runtime.ts` owns a Three.js `WebGLRenderer`, one shared particle formation, restrained bloom, SMAA and output color management. The renderer uses the scene's established spatial interaction and domain annotation modules. It caps the default device pixel ratio at 1.5, reduces the particle budget on narrow screens, and adapts render resolution after sustained slow or fast frame windows. The render loop stops when the page is hidden, the canvas is off-screen, a WebGL context is lost, or the host unmounts. Resize, visibility, pointer, keyboard, media-query, observer and context handlers are removed on disposal. Geometry, materials, composer passes and renderer resources are disposed with the host.

The exposed `window.__acuitySpatialOverview` handle is a development verification hook; it is not referenced by the interface. It reports renderer instance identity, cumulative rendered-frame submissions, canvas attachment, WebGL context-loss state, the last rendered sample time, drawing-buffer/post-target sizes, particle count, frame intervals, CPU submission time, sampled GPU time where `EXT_disjoint_timer_query_webgl2` is available, and renderer resource indicators. Browser animation callbacks must not be interpreted as proof of renderer submissions.

## Project 03 precision review

The standalone review supports `?geometry=photonic`, `?geometry=organic`, and `?geometry=legacy` to compare the pure photonic envelope, restrained organic envelope, and prior displacement amplitude. `?treatment=photonic` and `?treatment=graphite` compare the two interface material directions. These are standalone-preview controls; the embedded production overview does not expose them. The task composer keeps a local draft in standalone preview and never submits it. In the embedded overview, Continue writes the draft and selected authorized domain label to session storage before routing to the existing workspace, which places them in the existing task field. It does not start an execution.

## Project 03 verification

Visual review covered the overview and Marketing domain state at desktop size, both interface treatments, all three geometry presets, and 820 × 900 and 390 × 844 responsive previews. The 390 px view received a mobile-specific particle scale and separate inspector, directory and composer bands. Chrome reported no page errors during the review. Three.js emitted a WebGL 2 context (`OpenGL ES 3.0 Chromium`). The GPU renderer string identified ANGLE Metal on Apple M4. The browser was Chrome 156 on macOS.

A 14 second foreground sample at a 1440 × 900 CSS viewport collected 842 `requestAnimationFrame` intervals per treatment. The runtime selected DPR 1, a 1440 × 900 drawing buffer and 720 × 450 bloom target. Pure Photonic used 22,000 points; the preserved higher-density baseline used 36,080 points after adaptive quality scaling. Frame interval p50/p95/p99 was 16.7/17.6/17.7 ms in both samples. Runtime average CPU submission was 0.197 ms for Pure Photonic and 0.508 ms for the higher-density baseline. Draw calls were 19 with 3 geometries and 17 textures. The last available GPU query was 17.339 ms for Pure Photonic and 7.404 ms for the baseline; those single query readings varied and do not support a comparative GPU-performance conclusion. These are observations from one Apple M4/Chrome session, not a cross-device performance guarantee.

Verification completed with `npm run build`, 80 passing unit tests (12 PostgreSQL-specific checks skipped because their isolated fixture was not configured), and all 18 browser tests passing, including the 1920, 1440, 1280, 820 and 390 px release layouts and the overview-to-workspace draft handoff. No dependency was added. The 1440 × 900 desktop and 390 × 844 mobile scenes were captured and reviewed in Chrome, but image files and a saved multi-angle motion recording were not exported. This pass also did not isolate the CSS material and transition cost from the WebGL render cost. Use the live preset controls for visual review; the standalone composer retains its draft locally and does not call inference.

## Provisional design tokens

- Background: `#06090d`; raised surfaces: `#0d1218` with translucent cool-black layers.
- Primary text: `#e7edf1`; supporting text: `#9baab4`; muted metadata: `#798995`.
- Accent: restrained ice blue around `#a7d8f0`; nucleus palette: silver and platinum.
- Borders: low-contrast cool steel, typically `rgba(185, 205, 219, .13)`.
- Typography: system UI stack (`-apple-system`, `BlinkMacSystemFont`, `Segoe UI`, sans-serif); numeric facts use tabular figures. Monospaced text is reserved for the graphics lab.
- Motion: slow ambient movement and direct pointer-driven orbit; reduced motion freezes shader time and removes CSS transitions.

## Data and authorization boundary

The standalone preview uses synthetic framework fixtures and is labeled as a synthetic demonstration. The integrated app does not use those fixture capability records: it receives the already filtered `/api/bootstrap` result and, for an administrator with an organization, the existing `/api/governance` framework response. It maps only authorized domain names and derives summary counts from the returned per-domain function lists and position quantities. The renderer accepts the authorized domain list so hidden domains are not exposed through canvas controls. Framework definitions and role-group quantities are currently read-only TypeScript registry data; the backend persists domain enablement/details and slot assignments, but not function CRUD or position quantity CRUD. Workspace navigation returns to the existing task workflow; no AI provider call was added. See `docs/spatial-os-architecture-review.md` for the data-source and capability register.

## Project 03 optical finishing

The live comparison and rollback point is local tag
`rollback/project03-pre-refinement-2026-12-09` at `7f6f5a6`. The standalone study
accepts `?shell=previous` to restore the earlier surface and interior, or
`?interior=previous` to compare the old interior with the revised surface.

The previous Fibonacci lattice became visible at typical screen sizes. Seeded
disk jitter in each point's tangent plane breaks its long alignments. Each point
is normalized back onto the sphere. An independent volume samples varying lobe
radii and fades brightness near the shell. Both distributions use the existing
two GPU point buffers and keep the existing particle budget.

The finishing stylesheet defines Obsidian for the directory, Optical Glass for
the inspector and composer, Precision Graphite for navigation and controls, and
unframed spatial text for annotations. Edge reflection, focus, selection,
shadow and radius tokens live with these treatments. The environment uses one
CSS illumination layer. The glass uses directional surface tones and inset
edge reflections. No scene texture or refraction pass is required.

A 360-frame Chrome 158 sample on Apple M4 at 1440 × 900 and DPR 1 used
22,000 particles and 19 draw calls for both geometry presets. During the pointer
sample, revised p50/p95 frame intervals were 16.7/16.8 ms versus 16.7/16.7 ms
for the previous particles under the same interface. Last GPU query readings
were 12.77 ms and 10.47 ms respectively. These single readings do not establish
a performance trend. This comparison isolates the particle preset within the
revised interface and does not quantify the cost of the CSS or shorter layouts.

## High fidelity overview review

The integrated visual baseline is tagged `spatial-high-fidelity-baseline`. Add
`?study=1` to the standalone preview to display the existing treatment and
geometry controls. The composer accepts ordinary multiline typing. Review task
or Control/Command + Enter transfers the draft to the integrated AI Workspace.

The Photonic glass uses `--glass-reflection` for directional reflection
and the shared `--glass-depth` for rim and shadow. The particle calibration
adjusts the existing interior light and shadow detail uniforms.
