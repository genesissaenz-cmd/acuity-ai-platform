# Intelligence Nucleus — Prompt 04

## GPU particle systems and visual reconstruction

**Branch:** `design/spatial-creative-engineering`  
**Preview:** `http://127.0.0.1:4181/graphics-lab.html`  
**Implementation:** `src/graphics-lab/particles.ts`, integrated by `src/graphics-lab/main.ts`

### Rendering approach

The graphics laboratory remains a native Three.js WebGLRenderer in the existing Vite page. The reusable particle engine builds typed-array attributes in `BufferGeometry` and renders each visible layer as one `THREE.Points` draw with a custom `ShaderMaterial`. A frame updates time uniforms and group transforms; particle motion, illumination, point sizing, pulse and per-particle variation stay in the vertex and fragment shaders. No particle is an independently animated mesh.

Seeded Fibonacci sampling keeps each preset reproducible. Surface points carry positions, normals, size, brightness, color, phase, seed and layer attributes. A small proportion of surface samples follow deterministic spherical pathways, giving the point field readable routes while remaining attached to the nucleus. The pathways are not external orbits.

### Formations

- **Photonic Sphere:** a dense, near-spherical point shell with a controlled set of brighter curved routes and a localized image-map highlight.
- **Neural Intelligence:** a lobed shell with carved openings, clustered inner paths and different surface routing.
- **Computational Continuum:** a more folded shell with a stronger flowing deformation and its own route pattern.

The standard desktop presets target 42,400, 36,100 and 37,000 points across surface, internal and environmental layers respectively. Adaptive quality can reduce the actual count while the page is running. The environmental layer is off in the default composition; the main surface and inner structure remain visible.

### Image-to-particle experiment

The engine draws a 512 × 256 original procedural reference map to a canvas, reads its pixel luminance with `getImageData`, and samples that map by spherical longitude and latitude. The sampled luminance changes the brightness attribute of points whose positions remain 3D. A GUI toggle makes the map contribution easy to compare. In this study the map adds localized illumination and a repeatable asymmetric pattern; it is useful as an art-direction input, but does not replace the geometry or create real-world imagery.

### Controls and lifecycle

The existing collapsible lil-gui panel includes the three formation presets, surface/internal/environment counts, particle size and variation, density and clustering, opacity, brightness, color variation, image-map lighting, inner depth, movement, Fresnel, layer visibility, fine Prompt 03 connections, adaptive quality, reset, camera, renderer and prior shader/material studies.

The lab caps renderer pixel ratio at 1.5, reduces point counts at the mobile breakpoint and at high device pixel ratios, and can downshift quality when frame intervals rise. It pauses the render-frame request when the page is hidden, the canvas is offscreen, reduced motion is requested or the WebGL context is lost. Context restoration resumes the loop. Geometry and materials are explicitly disposed on rebuild and page exit. A non-WebGL browser receives the existing fallback panel.

### Verification and performance

A production build passed with `npm run build`. Browser checks used Chromium 159.0.8154.6 on a MacBook Air (Mac16,12, Apple M4, 16 GB unified memory). The repeatable quality sweep used headless Chromium with ANGLE SwiftShader, WebGL 2, 1440 × 1000 CSS pixels and device pixel ratio 1. These are software-rendered results, not hardware-GPU benchmarks. The particle-only sweep used one visible surface buffer and one draw call at each count, with adaptive quality disabled so the requested counts remained exact.

| Surface points | Draw calls | CPU render submission | Frame interval | SwiftShader GPU timer |
| ---: | ---: | ---: | ---: | ---: |
| 5,000 | 1 | 0.22 ms | 16.67 ms | 2.38 ms |
| 10,000 | 1 | 0.16 ms | 16.66 ms | 4.04 ms |
| 20,000 | 1 | 0.13 ms | 16.67 ms | 6.44 ms |
| 40,000 | 1 | 0.13 ms | 20.75 ms | 18.85 ms |

The 40k surface-only run reported 48 FPS (20.75 ms mean interval) in this software renderer; the 5k–20k runs reported 58–60 FPS. GPU timer values are from SwiftShader, so they must not be read as physical GPU timings. In the visible in-app preview on the M4 machine, the live status reported 60 FPS and 0.32 ms renderer submission during inspection; that is an observed sample, not a sustained hardware benchmark.

The same browser run verified a mobile viewport of 390 × 844 with a 390 × 844 drawing buffer and 14,121 visible preset points after adaptation. A 1024 × 768 viewport resized the drawing buffer and returned to 33,620 points in the test interval. Reduced-motion mode stopped additional animation frames after the pause transition. `WEBGL_lose_context` showed `WEBGL CONTEXT LOST` and returned to `WEBGL ACTIVE` after restoration. The automated browser run captured no console or page errors. Renderer memory stayed at one particle geometry through the isolated budget sweep; the two visible layers use two draw calls in the default scene.

### Dependencies and license

No package was added for Prompt 04. The lab reuses `three@0.187.0` and `lil-gui@0.21.0`, both MIT licensed.

### Review images and recording

All three formation images are 1440 × 1000 and captured with adaptive quality disabled so the preset point counts are directly comparable. The responsive capture is 390 × 844.

- `outputs/intelligence-nucleus-p04-photonic-sphere.png`
- `outputs/intelligence-nucleus-p04-neural-intelligence.png`
- `outputs/intelligence-nucleus-p04-computational-continuum.png`
- `outputs/intelligence-nucleus-p04-formations-comparison.png`
- `outputs/intelligence-nucleus-p04-before-after.png`
- `outputs/intelligence-nucleus-p04-mobile.png`
- `outputs/intelligence-nucleus-p04-motion.webm` (13.84 seconds)
- `outputs/intelligence-nucleus-p04-performance.json`

### References and implementation notes

The implementation follows the MKS examples’ single `BufferGeometry` + `THREE.Points` structure, seeded target generation and shader-side motion. The image-sampling example was adapted to spherical coordinates rather than a flat image. Relevant references: [MKS Particle Logo](https://mkscreatives.com/tutorials/threejs-particle-logo/), [MKS Image to Interactive Particles](https://mkscreatives.com/tutorials/threejs-image-to-particles/), [MKS 3D Hero](https://mkscreatives.com/tutorials/threejs-3d-hero-landing-page/), [MKS Three.js with AI](https://mkscreatives.com/tutorials/threejs-with-ai/), [Three.js `BufferGeometry`](https://threejs.org/docs/#api/en/core/BufferGeometry), [Three.js `Points`](https://threejs.org/docs/#api/en/objects/Points), [Three.js `ShaderMaterial`](https://threejs.org/docs/#api/en/materials/ShaderMaterial).

The reference image is an aesthetic guide only; no NASA or MKS artwork is included. No bloom, post-processing, particle morphing, backend change, provider integration or application-interface redesign was added. The 40k software-rendered result is below 60 FPS, so the adaptive setting remains important for constrained or software-rendered environments.
