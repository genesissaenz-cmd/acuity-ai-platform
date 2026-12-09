# Intelligence Nucleus — Prompt 06: Spatial Interaction

## Implementation

The lab now uses one `SpatialInteractionController` to coordinate camera pose, look target, nucleus rotation, pointer response, focus selection, inspection depth, and transition progress. A single renderer animation frame advances this state. Focus changes use an interruptible smootherstep transition (640 ms by default, adjustable from 400–900 ms); a new selection begins from the current camera pose. Reduced motion lands focus transitions immediately and disables ambient rotation and inertia while preserving direct pointer/touch manipulation.

The controller keeps seven Fibonacci-distributed unit-vector positions in scene-local coordinates. A seven-option native HTML select exposes `Region 01` through `Region 07`; the small point markers live in the scene and are depth-occluded. Focus turns the camera toward the selected point, locally emphasizes nearby particles/pathways, and attenuates particles outside the selected region. “Inspect” moves closer and emphasizes the internal particle layers. “Overview” and Escape clear selection and restore the overview camera. Mouse and touch dragging use bounded scene rotation, with limited inertia when motion is allowed; zoom buttons and keyboard `+`/`−` use clamped camera distances. Ordinary wheel scrolling is not intercepted.

Pointer response follows the GPU-oriented approach in [MKS Episode 02](https://mkscreatives.com/tutorials/threejs-particle-logo/): the controller raycasts into scene space and sends a local hit point to the particle shaders, which compute a small, bounded response against each particle's original position. The native frame controller shares one clock and eases camera and shader state together, applying the choreography principles in [Episode 03](https://mkscreatives.com/tutorials/threejs-cinematic-website-intro/). Region focus and internal inspection use the progressive camera/scene hierarchy approach from [Episode 05](https://mkscreatives.com/tutorials/threejs-scroll-3d-product-reveal/); inertial drag and eased selection reflect [Episode 07](https://mkscreatives.com/tutorials/threejs-infinite-3d-gallery/) and [Episode 08](https://mkscreatives.com/tutorials/threejs-image-to-particles/). These references informed interaction mechanics only; their artwork and interfaces were not reproduced.

## Rendering choice and dependencies

The lab remains native Three.js, not React Three Fiber. This is a standalone Vite graphics entry rather than a React-rendered screen, and the existing renderer already owns the canvas, post-processing chain, shader uniforms, resize/visibility lifecycle, and GPU resource disposal. Keeping those responsibilities in native Three.js avoids a second React frame/lifecycle layer while retaining direct access to shader programs and Three.js addons. R3F remains compatible with React 19, but does not offer a material advantage for this isolated renderer and would add a dependency and another ownership model.

No package dependencies were added. The existing `three@0.187.0` and `lil-gui@0.21.0` dependencies are MIT licensed. GSAP was not added: a small state controller handles the short, frequently interruptible transitions with one frame clock and no additional timeline runtime.

## Controls and accessibility

The existing lab controls remain available. The Spatial Interaction folder adds independent on/off controls for overall interaction, pointer parallax, particle response, focus lighting, ambient rotation, and drag rotation; it also exposes parallax/smoothing, rotation sensitivity, inertia/damping, ambient speed, zoom bounds, focus distance, transition duration, focus lighting/attenuation, response strength, selected region, inspection depth, and reset to overview. Shadow detail is a restrained independent control in Cinematic Finishing; the Platinum Intelligence preset remains the default.

The visible region selector and buttons are semantic HTML controls with keyboard focus styling; Escape returns to overview. Reduced-motion changes are immediate. Touch drag and the visible zoom buttons work at a 390×844 viewport. The canvas keeps `touch-action: pan-y`, so the lab does not claim normal page scrolling. The WebGL-unavailable fallback is visible and initialization failure is handled at the graphics bootstrap boundary.

## Verification

- `npm run build` passed. Vite reports the existing `lucide-react` module-level `"use client"` notices.
- `npm test`: 89 total, 77 passed, 0 failed, 12 skipped by existing database/hosted environment gates.
- Chromium 159.0.8154.6 / WebGL 2 initialized with no page or console errors in normal desktop, mobile, motion-recording, and fallback runs. A forced context-loss test displayed the context-lost status and restored the Platinum scene with 21 draw calls, including when reduced motion suspended RAF; the static redraw path was added for this case.
- All seven HTML regions selected successfully. Tests also interrupted transitions with another selection and Overview, invoked Escape, zoomed in/out, switched particle formation and restored Photonic Sphere counts, toggled adaptive quality, resized while focused, and restored the overview. Scene memory readings remained at 4 geometries and 17 textures after the repeated interactions.
- A mobile Chromium context at 390×844 CSS px, DPR 1, reported a 390×844 drawing buffer, 14,121 active particles under adaptive quality, and visible 32 px touch controls. A CDP touch-drag changed scene rotation from `[0.46, 0.123]` to `[0.51, 0.438]` while reduced motion was active; that led to separating direct manipulation from ambient/inertial motion.
- A browser launched with WebGL disabled displayed “WebGL is unavailable in this browser.” The bootstrap handled the expected renderer initialization failure without a page error or console error.
- The visible browser was on an Apple M4 MacBook Air, 16 GB RAM, macOS 15.7.1 (build 24G231), Chromium 159.0.8154.6. Its WebGL 2 implementation reported `WebGL 2.0 (OpenGL ES 3.0 Chromium)` and the GPU timer-query extension was available.

### Hardware-backed timing

One representative visible-browser session used eight 4-second stages (32 seconds total): overview idle, Region 02 focus, rapid region/overview interruption, Region 06 focus, deeper inspection, manual drag/settle, focused resize to 1024×768, and overview restore. The renderer displayed 60 FPS for each stage. Frame intervals ranged 16.666–16.668 ms; CPU submission averages reported 0.193–0.206 ms; individual asynchronous GPU timer samples ranged 4.674–16.253 ms. Those GPU values are samples, not averages. Across the sequence, draw calls stayed at 21, points at 41,007, geometries at 4, and textures at 17. Effective pixel ratio was 1.35 at the normal 859×764 CSS viewport and 1.0 at 1024×768.

On the same visible browser, toggling post-processing off produced a sampled 2.934 ms GPU time, 0.163 ms CPU submission, 16.667 ms frame interval, 3 draw calls, and 0 active render targets. Re-enabling the Platinum composer produced sampled GPU values of 14.416 and 15.082 ms, 0.153–0.163 ms CPU submission, 16.666–16.667 ms frame intervals, 21 draw calls, and 13 active render targets. These are short local observations with asynchronous timer queries, not sustained benchmark averages or device-independent performance claims.

Deterministic 1440×1000 desktop, 390×844 mobile, focus/inspection stills, and the short interaction recording were captured in Chromium 159.0.8154.6 using WebGL 2 through ANGLE SwiftShader. This software-rendered capture environment is separate from the hardware-backed timing above; video/still timing is not presented as physical GPU performance.

## Deliverables and source

- Preview: `http://127.0.0.1:4181/graphics-lab.html` (`npm run graphics:lab`, loopback only)
- Controller: `src/graphics-lab/spatial-interaction.ts`
- Scene, particle markers, shader state, controls, renderer lifecycle, diagnostics: `src/graphics-lab/main.ts`
- GPU pointer/focus/inspection/shadow response: `src/graphics-lab/particles.ts`
- Preview entry and graceful WebGL fallback bootstrap: `graphics-lab.html`, `src/graphics-lab/bootstrap.ts`
- Spatial control layout: `src/graphics-lab/lab.css`
- Captures and measurement record: `outputs/intelligence-nucleus-p06-*` in the Codex outputs folder.

## Limits

The seven regions are temporary spatial anchors, not institutional domains or live AI activity. Focus illumination and regional particle attenuation are shader art direction rather than a physical lighting simulation. The inspection state emphasizes existing layers; it does not invent a task graph or assistant hierarchy. Mobile particle density is adaptive. Diagnostics report renderer counters and sampled timers, not VRAM consumption. The SwiftShader artifacts are useful for visual review and interaction coverage but cannot establish device performance.
