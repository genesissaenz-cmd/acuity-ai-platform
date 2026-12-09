# Project 01 — Intelligence Nucleus
## Prompt 03 of 07: Custom Shader Materials and Structural Refinement

### Scope

Prompt 03 adds a custom GLSL material study to the development-only graphics lab. The prior Prompt 02 presets remain available unchanged as geometry choices. `Refined Intelligence Core` is a shader-driven open-shell prototype with three separately inspectable material directions:

- **Neural Filament** — dark layered fields, fine internal threads, and localized travelling current.
- **Photonic Intelligence** — restrained optical color and stronger view-angle response.
- **Digital Topology** — sparse contour and node detail over the deep substrate.

The refined geometry uses three separated curved shells with intentionally open regions and a small number of depth bridges. It does not use a filled center bead. Shader studies blend over 0.95 seconds when reduced motion is not requested. The controls cover noise, vertex displacement, fresnel, emissive/detail strength, opacity, energy intensity, animation, palette, and effect toggles. Existing camera, structure, light, renderer, and reset controls remain available.

Strict exclusions remain in force: no particle systems, orbital structures, bloom, post-processing, dashboard navigation, or domain labels.

### Rendering and shader approach

The lab continues to use native Three.js in the separate Vite entry point. A `ShaderMaterial` supplies the GLSL vertex and fragment programs in `src/graphics-lab/shaders.ts`; Three.js continues to own camera matrices, WebGL resource management, geometry, GUI integration, and color/tone-mapping integration. This keeps shader iteration direct while retaining one explicit renderer lifecycle.

The vertex program samples compact value noise for subtle normal-direction displacement and reconstructs a coherent local normal using tangent offsets. The fragment program evaluates four-octave value noise, three material functions, view-angle fresnel, directional point-light response, thin surface detail, and bounded travelling energy bands. Uniforms carry time, palette, lighting, appearance values, material blend, and effect switches. No texture asset or external shader package was introduced.

### Method and references

The implementation follows MKS Lab’s iterative sequence: keep the render environment stable, add one controllable shader layer, inspect it live, and refine the result before extending the material language. The hero tutorial informs the noise/displacement and view-edge treatment. The AI workflow informs uniform-driven iteration and responsive rendering. The approved NASA reference remains a quality benchmark, not a template.

- [MKS Creatives — Three.js 3D hero landing page](https://mkscreatives.com/tutorials/threejs-3d-hero-landing-page/)
- [MKS Creatives — Three.js with AI](https://mkscreatives.com/tutorials/threejs-with-ai/)
- [Approved NASA UI concept](https://dribbble.com/shots/26599767-Panel-Web-NASA-UI-Concept)
- [MKS Creatives Lab](https://mkscreatives.com/lab/)

### Dependencies and licenses

No dependencies were added in Prompt 03. The renderer uses `three` 0.187.0 (MIT), the controls use `lil-gui` 0.21.0 (MIT), and type declarations use `@types/three` 0.187.0 (MIT), all already present from Prompt 01.

### Verification record

- `npm run build` passed with TypeScript checking and a Vite production bundle. Vite emitted only the existing `lucide-react` module-level `"use client"` notices.
- Playwright Chromium 159.0.8154.6 reported WebGL 2.0, zero console/page errors across initial load, shader changes, repeated geometry preset rebuilds, reduced-motion pause/resume, narrow viewport, and reset.
- At 1440×1000 CSS pixels and DPR 1, the refined default recorded 7 draw calls, 18,228 triangles, 45,900 estimated submitted mesh vertices (including instances), 7 geometries, and 0 textures. Ten one-second diagnostic readings after warm-up recorded GPU timer values from 4.864–7.962 ms; CPU submission averaged 0.238 ms in the final interval and frame interval was 16.667 ms (60 FPS). These are observations from SwiftShader software rendering in headless Chromium, not hardware-GPU performance guarantees.
- The in-app ChatGPT Chromium preview showed WebGL active at approximately 60 FPS with sub-millisecond reported CPU submission during inspection. This UI status is an interactive browser observation and is not directly comparable with headless timing.
- A 390×844 CSS viewport produced a 390×844 drawing buffer at DPR 1 with 7 draw calls and 18,228 triangles. The pixel-ratio control is capped at the lower of the device ratio and 1.5; the default chooses at most 1.35.
- Reduced motion stopped frame advancement (95 then 95) and restored it after returning to no preference (111). Switching between geometry presets preserved seven live geometries and 18,228 triangles after each rebuild, with no texture growth.
- The Chrome WebGL debug renderer reported ANGLE/Vulkan SwiftShader (LLVM 10.0.0), confirming software rendering. Browser user agent was HeadlessChrome 159.0.8154.6 on macOS 15.6. The host reports Apple M4, 16 GB RAM, and Node 24.14.0.
- Context loss and WebGL initialization failure are handled in code but were not forcibly simulated. The mobile result is a responsive viewport emulation, not a physical device measurement. GPU timer values vary with the software-renderer environment.
- This is a shader/material and structure foundation. The current art direction remains a restrained open wire structure; the surface studies are deliberately subtle, and the visual quality still needs subsequent art-direction stages.

### Preview assets and source

- Browser lab: `http://127.0.0.1:4181/graphics-lab.html`
- Scene, controls, uniforms, and lifecycle: `src/graphics-lab/main.ts`
- GLSL vertex and fragment programs: `src/graphics-lab/shaders.ts`
- Three individual material captures and side-by-side study: `outputs/intelligence-nucleus-p03-*.png`
- Prior geometry comparison: `outputs/intelligence-nucleus-p02-comparison.html`
