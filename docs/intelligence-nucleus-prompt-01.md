# Project 01 — Intelligence Nucleus
## Prompt 01 of 07: Rendering Foundation

### Scope and architecture

This stage creates a development-only graphics lab at `graphics-lab.html`, served separately from the dashboard on `http://127.0.0.1:4181/graphics-lab.html` by `npm run graphics:lab`. The Vite config binds loopback and uses `strictPort` so it cannot silently occupy another port. The existing React/Vite/TypeScript application and application server remain as-is.

Rendering uses native Three.js `WebGLRenderer` from a TypeScript ES module. The lab uses Three.js directly rather than React Three Fiber: the scene is a single renderer-owned canvas, so explicit creation/disposal and a small lifecycle surface are easier to audit. Three.js retains direct access to its material, light, and shader APIs for later stages. This is not a conclusion that R3F is incompatible; it would be suitable if future scene composition becomes React-driven.

### Included

- WebGL2-capable full-viewport canvas, perspective camera, 96x96 segment sphere, `MeshStandardMaterial`, and three adjustable point lights (cool key, restrained fill, contrasting rim).
- ACES filmic tone mapping, sRGB output, responsive resize, pixel ratio cap, compact collapsible lil-gui, and reset-to-defaults.
- Rendering suspends while the document is hidden or canvas not intersecting; rotation halts under reduced-motion preference.
- Context loss/restoration status, fallback for renderer creation failure, and explicit disposal on page hide/unload. Geometry changes dispose replaced GPU geometry.
- DOM renderer diagnostics used for browser verification.

### Dependencies and licenses

| Package | Version | Role | License |
| --- | --- | --- | --- |
| `three` | 0.187.0 | WebGL scene, geometry, PBR material, lighting, renderer | MIT |
| `lil-gui` | 0.21.0 | Development controls | MIT |
| `@types/three` | 0.187.0 | TypeScript declarations | MIT |

### Verification record

- Environment: Apple M4, 16 GB memory, Node 24.14.0; Chromium-based browser through the ChatGPT in-app browser and local headless Chromium (Playwright), WebGL 2.0.
- Existing production build: `npm run build` passed.
- Live preview in in-app browser: visible full-screen scene; WebGL active, approximately 60 FPS, one draw call, 18,240 triangles; no console warnings/errors observed.
- Desktop headless capture: 1440x1000 CSS px, device scale factor 2, drawing buffer 2880x2000, 18,240 triangles, one draw call. Average measured CPU render submission over 34 samples: 0.991 ms.
- Mobile-size check: 390x844 CSS px, drawing buffer 780x1688, same single draw call/18,240 triangles. Average CPU render submission over 74 samples: 0.524 ms.
- These timings are short local Chromium observations on the listed machine, not a device-independent performance claim or GPU execution time.
- GUI opened and exposed camera, sphere, PBR material, each light's position/intensity/color, exposure, pixel ratio, and reset controls. Console/page errors: none in headless run.

### Limitations

The fallback is a CSS-rendered visual used only if WebGL renderer initialization fails. Context loss/restoration pathways are implemented but were not forcibly simulated. Browser-tab suspension is implemented and visibility changes reset frame timing; full lifecycle stress and repeated mount/unmount checks were not run. The mobile check was a viewport emulation, not physical-device testing. Renderer timing measures CPU-side `renderer.render()` submission, not GPU completion time. No dashboard changes, provider calls, deployment activity, or paid service use occurred.
