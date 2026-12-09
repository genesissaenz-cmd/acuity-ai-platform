# Intelligence Nucleus — Prompt 05: Cinematic Finishing

## Rendering design

The lab continues to use native Three.js in the existing Vite/TypeScript application. The finishing chain is `RenderPass → UnrealBloomPass → selective color ShaderPass → OutputPass → optional SMAAPass`. Keeping the renderer native makes the pass order and shader/color-space boundaries explicit and avoids introducing a second React rendering lifecycle into this graphics-only preview.

The normal direct-render path keeps tone mapping and sRGB conversion in the custom nucleus and particle shaders. When the composer is enabled, those shaders bypass their output conversion and `OutputPass` performs it once at the end. This prevents double tone mapping and color conversion. Bloom uses a high threshold and restrained strength; the finishing shader applies a small white-balance adjustment and selectively cools only brighter values. SMAA is optional and automatically disabled on narrow or high-DPR viewports. Mobile and high-DPR viewports also cap bloom strength.

Three art-directed finishing presets are available alongside the approved Prompt 04 reference:

| Preset | Direction |
| --- | --- |
| Photonic Sphere · Approved | Original direct-render look, no post-processing |
| Platinum Intelligence | Neutral silver highlights, soft bloom and restrained depth attenuation |
| Glacial Intelligence | Cooler high-value accents and stronger blue rim response |
| Photonic Depth | Brighter focal/internal response with stronger depth separation |

The compact lil-gui finishing folder exposes the processing and lighting-response controls. Reset restores the lab defaults. These presets affect rendering parameters only; the camera and particle formation remain the same for comparison.

## Lifecycle and resource handling

- The composer follows viewport resizes and the renderer is capped at 1.5 device pixel ratio.
- RAF scheduling stops when the document is hidden, the canvas is outside the viewport, reduced motion is requested, or WebGL context is lost. Reduced motion renders a static pose and updates it when controls change.
- WebGL context loss displays an in-page status message; restoration rebuilds GPU-owned resources.
- The renderer, composer passes, particle buffers, generated geometries and materials are disposed on page exit.
- Renderer statistics reset per frame. The diagnostics include draw calls, point/triangle counts, allocated/active post-process targets, texture/geometry counts, effective pixel ratio, CPU submission time, frame interval, and sampled GPU timer queries when the extension is available.
- Unsupported WebGL initialization shows the existing non-WebGL fallback.

## Dependencies and licenses

No dependencies were added for Prompt 05. The implementation uses the existing `three@0.187.0` package (MIT) and `lil-gui@0.21.0` (MIT). Post-processing passes are shipped in Three.js addons.

## Verification

- `npm run build` completed successfully. Vite emitted existing `lucide-react` module-level `"use client"` notices.
- `npm test`: 89 tests total, 77 passed, 0 failed, 12 skipped because the configured PostgreSQL/hosted fixtures were unavailable or explicitly environment-gated.
- The interactive preview was checked in desktop and mobile viewports. WebGL 2 initialized, the controls responded, and the browser console had no errors. At 390×844 CSS px, DPR 1, the drawing buffer matched 390×844 and mobile particle scaling reduced the active particle count.
- Deterministic image captures used Chromium 159.0.8154.6, WebGL 2 through ANGLE SwiftShader, a 1440×1000 CSS-pixel viewport, DPR 1, and reduced motion. The capture reported no page or console errors. SwiftShader timings are not representative of physical-GPU performance.

### Live-browser timing sample

Observed in the visible Chromium preview on an Apple M4 MacBook Air with 16 GB memory, at approximately 859×764 CSS px and DPR 1. GPU timer queries were available. Across short samples, the direct-render path reported roughly 2.5–6.1 ms GPU time and the Platinum composer path roughly 4.8–9.5 ms; one higher outlier occurred. CPU submit samples were about 0.16 ms, and displayed frame intervals were generally near 16.7 ms in the observed run. These are short local samples, not sustained benchmark results or a device-wide performance guarantee. The benchmark machine/browser context differs from the 1440×1000 SwiftShader screenshot capture.

## Limits

- Bloom and antialias render targets stay allocated after finishing is toggled off so switching presets remains immediate; diagnostics distinguish allocated from active targets. Current composer setup allocates 13 targets.
- Post-processing adds GPU work and render-target memory. The preview does not estimate VRAM bytes because driver allocations are not exposed consistently.
- The particle light response is an art-directed shader approximation rather than a physically based material response. Bloom is selective but there is no cinematic glare, lens dirt, or chromatic aberration.
- Hardware timing varies with browser, GPU driver, viewport, background workload and power state. The software-rendered capture is for visual comparison only.

## Source locations

- `src/graphics-lab/main.ts` — composer, finishing presets, controls, resize/lifecycle and diagnostics.
- `src/graphics-lab/particles.ts` — particle finishing response uniforms and shader.
- `src/graphics-lab/shaders.ts` — direct/composer output conversion handling for nucleus materials.
- `graphics-lab.html` — independent development preview entry point.
