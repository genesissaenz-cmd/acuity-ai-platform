# Spatial intelligence visualization boundary

The graphics laboratory is a development-only rendering host at `/graphics-lab.html` on the separate Vite server configured for `127.0.0.1:4181`. It is not imported by the application entry point and is not part of the customer-facing bundle.

## Data boundary

`domain-contract.ts` defines `DomainVisualizationInput` and `DomainVisualizationRecord`. The future React application wrapper should pass the authorized records, current selected ID, and selection/overview callbacks to the renderer. `setDomainInput(input)` is the lab adapter for that same boundary. The renderer validates the supplied shape and projects only the records it receives. It does not request institutional data, calculate permissions, or select a tenant. The application must filter authorization before calling it.

The DTO supports an optional description, defined-function count, allocated positions, assistant summaries, approved skill summaries, an explicit configured/unconfigured/unknown state, and actual recorded-execution details. Missing data is rendered as unavailable; the visualization never infers execution from the ambient particle or pathway animation.

`domain-fixtures.ts` is deliberately reachable only from the graphics-lab entry. It derives canonical domain order, function counts, and position allocation from `server/institutional-framework.ts`. It describes the three seeded governance profiles as synthetic fixture configurations and uses no live data. The limited selector passes only three records. The application renderer does not use this catalog as an authorization source.

## Rendering modules

- **Rendering engine:** `main.ts` owns the native Three.js renderer, camera, scene, lifecycle, adaptive quality, development diagnostics, and current approved render pipeline.
- **Particle engine:** `particles.ts` owns particle formation buffers and updates.
- **Shader materials:** `shaders.ts` contains the existing approved particle surface materials.
- **Post-processing:** Three.js EffectComposer passes in `main.ts` retain the Platinum Intelligence finishing preset.
- **Spatial interaction controller:** `spatial-interaction.ts` owns camera focus, rotation, inertia, pointer response, inspection, and transitions.
- **Domain annotation layer:** `domain-annotations.ts` projects 3D anchors through the active camera, uses SVG leaders and semantic HTML buttons, and applies deterministic screen placement. `domain-contract.ts` includes the pure collision-packing primitive.
- **Development-only controls:** `graphics-lab.html`, `lab.css`, and lil-gui stay in the lab host. Do not bundle them in the future application wrapper.
- **React application wrapper:** not integrated in Project 01. The next integration should mount the renderer as a separately-owned visualization surface, pass the authorized DTO and callbacks, and dispose the renderer when its host unmounts. Keep application navigation and governance outside this component.

## Development and checks

Run `npm run graphics:lab` and open `http://127.0.0.1:4181/graphics-lab.html`. Run `npm run build` and `node --test tests/domain-visualization.test.ts` for type/build, canonical fixture mapping, partial-access, and packing checks. The full React application does not mount this lab route.
