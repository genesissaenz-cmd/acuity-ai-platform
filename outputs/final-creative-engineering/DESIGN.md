---
name: Acuity AI
description: Institutional intelligence operating system
colors:
  canvas: "#071923"
  canvas-deep: "#030e17"
  ink: "#e7edf3"
  ink-soft: "#b7c8d3"
  ink-muted: "#a0b5c2"
  ice: "#c1deed"
  teal-active: "rgba(38,112,129,.54)"
  line-subtle: "#a4c4d41b"
  menu-surface: "rgba(7,19,27,.97)"
  surface-graphite: "#0d222bd9"
  accent-bright: "#86c8ff"
  success: "#78d9bd"
  warning: "#f2ca7d"
  danger: "#ff8b98"
typography:
  font-family: "Inter, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
  scale: "8px–29px; see --ui-type-* in src/interface-tokens.css"
  body: "13px; 1.48 line height"
rounded:
  control: "8px"
  card: "12px"
  large: "15px"
  pill: "999px"
spacing:
  shared: "--ui-space-* tokens in src/interface-tokens.css"
components:
  command-surface:
    backgroundColor: "{colors.menu-surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
---

# Design System: Acuity AI

<!-- impeccable:design-map -->
Name: Acuity AI
Colors: deep teal canvas, cool-white text, ice highlights, and restrained status colors.
Typography: Inter with system fallbacks; use the shared `--ui-type-*` scale.
Shapes: 8px controls, 12px cards, 15px large surfaces; use shared radius tokens.
North Star: A calm, dark teal-blue workspace for governed institutional intelligence.
Do:
- Use shared semantic tokens from `src/interface-tokens.css` for repeated interface values.
- Keep each page’s hierarchy and controls easy to scan.
- Preserve permission-aware data boundaries, the approved gears mark, and reduced-motion support.
Don't:
- Don't introduce new literal colors, type sizes, radii, or spacing when a shared token fits.
- Don't imply disconnected integrations or fixture adapters are live.
- Don't use motion or color as the only indication of state.
Map: `src/interface-tokens.css`
Full: `.impeccable/design-full.md` (read a section when detail is needed)

## Overview

The interface presents one governed institutional runtime through a navigable intelligence network. Dark teal surfaces, thin cool edges, readable labels, and clear fixture status keep the spatial view grounded in real application data.

**The Evidence Rule.** Counts, permissions, availability, and execution state reflect authorized application data; visual treatment never suggests a disconnected capability is live.

## Colors

Use canvas and ink tokens for page hierarchy, ice accents for focus and selection, and semantic success, warning, and danger colors with text labels. Repeated tones belong in the shared token sheet; unique shader and lighting colors stay with their effect.

## Typography

Inter is the shared interface face with system fallbacks. Use the shared type scale in `src/interface-tokens.css`; body copy starts at 13px and hierarchy comes from size, weight, and contrast. Keep metadata concise and readable.

## Layout

Use the shared application shell and page header. Operational pages organize directories, primary work, and contextual details. Overview keeps the nucleus central, domain selection discoverable, and no more than three rotating domain labels visible. Stack the same hierarchy on narrow screens.

## Optical surfaces and controls

The shared semantic values live in `src/interface-tokens.css`; new interface code should use those values instead of adding route-specific colors, spacing, radii, or motion timings. `src/interface-system.css` owns shared control and focal-surface rules. Focal windows use a 20px radius and a graphite-to-teal layered surface with a restrained cool edge, inset reflection, exterior shadow, and 20px backdrop blur where supported. Dense tables and directories remain opaque or transparent graphite. Menus use a stronger, legible optical surface and render in the global overlay layer so the spatial canvas cannot cover them.

Shared control targets are 36px on fine pointers and 44px on coarse pointers. Their radius is 8px; input and selected-row surfaces use semantic tokens. Workspace headings range from 26px to 38px and use medium weight. Body copy uses 13–15px, with tabular numerals for quantities. Control and panel transitions use the 140ms, 180ms, 260ms, and 340ms shared timings with the standard easing curve. Reduced-motion settings remove decorative movement and reduce transition time.

## Implementation notes

The Manage menu is portaled to the document overlay, positioned against its trigger, and supports Enter, Space, Escape, and focus return. This corrects a layering collision where the canvas covered the expanded menu. The Overview renderer, current ambient background, data source, API contracts, task handoff, and authorization model remain as they were. Shared tokens and material refinements are applied across the integrated shell and focal editor/inspector surfaces; this pass does not claim that every route was structurally reconstructed to the full precision specification. Verification details and unmet browser assertions are recorded in `docs/interface-system.md`.

## Elevation & Depth

Use translucent dark teal surfaces, thin edges, restrained shadows, and blur behind glass controls or menus. Ambient light forms may move slowly; avoid hard sweeps and decorative ribbons. Respect reduced-motion preferences.

## Shapes

Use shared radius and spacing tokens. Keep controls slim, corners consistent, and pill shapes for compact chips or circular icon controls.

## Components

- Buttons and fields use shared control sizing, type, radius, and surface tokens. Icon-only actions need accessible names and visible focus.
- Menus align with their triggers, show selection clearly, and transition without abrupt appearance.
- Navigation shows the active location; each action leads to its page or a clearly identified operation.
- Domain selection updates the inspector; rotation stays freely interactive and limits visible labels to three.
- Pair status color with text and preserve fixture and human-review cues.

## Do's and Don'ts

- Preserve permission-aware data, the approved Acuity gears mark, and reduced-motion support.
- Keep each page's purpose and next action easy to recognize.
- Don't imply fixture adapters or disconnected integrations are live.
- Don't use motion or color alone to communicate state.

## Shared environmental ribbons — December 11, 2026

`src/ambient-wave-environment.tsx` mounts one fixed, decorative Canvas 2D layer in the application shell. It draws three low-opacity, overlapping ribbon surfaces with distinct long cycles and fine contour edges over the midnight palette in `src/spatial-shell.css`. Canvas resolution is capped at 1.25 device pixels; the renderer pauses while the document is hidden, freezes under `prefers-reduced-motion`, clears on teardown, and does not trigger React renders per frame. Existing nucleus rendering remains a separate foreground scene. Operational routes use document flow over the viewport-fixed environment.

The AI Workspace places task context in a disclosure within the objective composer and uses a two-column conversation/composer layout. The Domains explorer integrates its search toolbar, directory, detail summary and four data-backed tabs in one window. Assistant search, domain filtering, results and selected-assistant inspector share one optical window. Responsive screenshots cover the fourteen routes at nine widths; these are layout evidence, not a claim that every route's full interaction audit is complete. The current long browser suite still has known failures recorded under `outputs/spatial-reconstruction/regression-results.md`.

## Integrated creative engineering

The Overview nucleus contracts within its existing Three.js renderer during navigation and restores on return. Preserve the platinum-white default distribution and use the vertex shader to interpolate stable point indices. The contextual image sampler requires an approved silhouette before an institutional transformation is exposed.

Assistants and Domains keep Directory as their default. Relationships uses grouped capabilities with a shared keyboard-accessible inspector. Use real authorized records, show unavailable mappings explicitly, and require the user to submit the existing composer after preparing a task.

Reserve pointer-directed reflections for focal optical surfaces. Keep the environment and structural surfaces quiet, keep typography stable, and use static focus treatment with reduced motion.
