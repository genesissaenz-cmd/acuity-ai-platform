# Project 01 — Intelligence Nucleus
## Prompt 02 of 07: Art-Directed Geometry

### Scope

Three deterministic geometry studies now run in the independent lab at `http://127.0.0.1:4181/graphics-lab.html`:

- **Computational Lattice** — patch-distributed nodes and batched, bent struts around a smaller internal core. Open regions keep the structure from reading as an even globe grid.
- **Layered Intelligence Core** — nested, rotated icosahedral edge shells with asymmetric apertures and adjustable layer count/detail.
- **Filament Structure** — curved, thickness-bearing tube segments and sparse interior branches.

The presets share the same camera, PBR core, studio lights, and clean midnight background. Geometry is seeded so it remains stable when rebuilt. There is no procedural displacement, particle system, orbital structure, post-processing, navigation, or dashboard redesign.

### Implementation

The lab uses **native Three.js** (`WebGLRenderer`) in its separate Vite entry point. React Three Fiber is compatible with this React 19 app, but the lab owns one canvas and renderer rather than composing a React scene graph. Native Three.js keeps the renderer lifecycle explicit and provides direct control of geometry, lights, materials, and the future shader work. This is a scope choice, not a compatibility limitation.

The mesh structures use instanced cylinder geometry rather than WebGL line primitives, which keeps structural thickness adjustable and avoids line-width differences between devices. Rebuilds dispose of replaced geometries/materials; renderer resources are released on page exit. Existing responsive sizing, pixel-ratio cap, visibility suspension, reduced-motion rotation behavior, color management, context-loss messaging, and initialization fallback remain in place.

Development controls are provided by `lil-gui`. They expose the three presets and their density, layer count, separation, core size, subdivision, thickness, curvature, openness, overall size, scale, and layer visibility, plus camera, core material, all three lights, exposure, and pixel ratio. **Reset to defaults** resets GUI values, camera, material, lights, renderer settings, visibility, and geometry. The live browser control was changed from density 5 to 8, then reset; the displayed value returned to 5.

### Method and references

The work follows the incremental MKS Lab sequence: establish the renderer and a stable scene first, then make one art-direction variable inspectable at a time. This stage introduces three geometry candidates while holding lighting and framing constant so their silhouettes can be compared before choosing a direction for later prompts.

- [MKS Creatives — Three.js 3D hero landing page](https://mkscreatives.com/tutorials/threejs-3d-hero-landing-page/)
- [MKS Creatives — Three.js with AI](https://mkscreatives.com/tutorials/threejs-with-ai/)
- [Approved NASA UI concept](https://dribbble.com/shots/26599767-Panel-Web-NASA-UI-Concept)

The Dribbble design is a quality benchmark, not a design to reproduce in this engine foundation.

### Dependencies and licenses

No dependency was added in Prompt 02. The lab uses dependencies introduced with Prompt 01:

| Package | Version | Role | License |
| --- | --- | --- | --- |
| `three` | 0.187.0 | WebGL renderer, geometry, PBR materials, lighting | MIT |
| `lil-gui` | 0.21.0 | Development controls | MIT |
| `@types/three` | 0.187.0 | TypeScript declarations | MIT |

### Verification record

- `npm run build` passed (`tsc --noEmit` and Vite production bundle). Vite reported its existing `lucide-react` module-level `"use client"` directive notices; the build completed successfully.
- The running in-app preview rendered **WebGL 2.0**. Its live status showed **60 FPS** and **0.11 ms CPU render submission** during observation. This is a brief UI observation, not a benchmark guarantee.
- A separate Playwright Chromium 159.0.8154.6 headless capture reported four draw calls for each preset; triangles were **8,310** lattice, **6,590** layered core, and **9,850** filament. Renderer memory reported four geometries for each preset after each rebuild. The browser console and page-error listener reported no errors.
- Headless measurements at 1440×1000 CSS pixels, DPR 2 (2880×2000 drawing buffer) recorded average CPU submission of 0.200 ms / 0.471 ms / 0.200 ms and frame intervals of 57.406 ms / 65.619 ms / 68.887 ms for lattice / layered / filament. Frame pacing was inconsistent in headless Chromium; these figures are recorded as observations and should not be used as performance claims or compared directly with the interactive browser.
- Responsive resize was checked at 390×844 CSS pixels, DPR 2 (780×1688 drawing buffer). Geometry counts and four draw calls remained stable.
- Screenshot views use a fixed 1440×1000 CSS-pixel camera and lighting setup. Individual captures are 2880×2000; the labelled comparison is 3480×1109.
- Host recorded by the local project environment: Apple M4, 16 GB memory, Node 24.14.0. The interactive browser was the ChatGPT in-app Chromium browser using WebGL 2. The repeatable metrics capture used the headless Chromium build above.

### Limitations

Browser tab/background visibility suspension and reduced-motion rotation behavior are implemented but were not stress-tested. Context-loss and WebGL-init-failure recovery paths are implemented but were not forcibly triggered. The responsive check emulates a narrow viewport; it is not a physical mobile-device test. CPU submission timing measures how long `renderer.render()` takes to return and does not measure GPU completion. Headless frame intervals varied substantially, so only the live in-app observation is reported as a qualitative frame-rate check.

### Preview assets and source

- Lab entry: `graphics-lab.html`
- Scene, presets, controls, and lifecycle: `src/graphics-lab/main.ts`
- Lab styling: `src/graphics-lab/lab.css`
- Separate loopback Vite config and `npm run graphics:lab`: `vite.graphics-lab.config.ts`, `package.json`
- Full-resolution images and comparison preview: `outputs/intelligence-nucleus-p02-*.png` and `outputs/intelligence-nucleus-p02-comparison.html`
