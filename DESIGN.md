---
name: Acuity AI
description: Institutional intelligence operating system
colors:
  obsidian: "#080c12"
  midnight: "#101620"
  deep-blue: "#193e60"
  steel-blue: "#527fa8"
  electric: "#478fe8"
  action-blue: "#2478b8"
  ice: "#cde6fc"
  frost: "#e4eaf2"
  muted: "#9ba7b7"
  border: "#222d3d"
  success: "#78d9bd"
  warning: "#f2ca7d"
  danger: "#ff8b98"
typography:
  display:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Inter, Arial, sans-serif"
    fontSize: "clamp(26px, 2.2vw, 34px)"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.045em"
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Inter, Arial, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.48
  label:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "9px–34px"
    fontWeight: 500
    lineHeight: 1.3
rounded:
  sm: "6px"
  md: "8px"
  lg: "12px"
spacing:
  sm: "8px"
  md: "16px"
  lg: "24px"
components:
  button-primary:
    backgroundColor: "{colors.action-blue}"
    textColor: "{colors.frost}"
    rounded: "{rounded.md}"
    height: "40px"
    padding: "0 14px"
  command-surface:
    backgroundColor: "{colors.midnight}"
    textColor: "{colors.frost}"
    rounded: "{rounded.lg}"
---

# Design System: Acuity AI

## Overview

**Creative North Star: “Acuity Intelligence OS.”** The interface presents one governed institutional runtime through a navigable intelligence network. The Acuity gears mark, explicit domain labels, real capability counts, recorded execution activity, and clear fixture status keep the visual system grounded in the application’s actual data.

The system uses a neutral near-black command surface with a restrained blue accent, a large particle sphere, and a compact selected-domain inspector. Domain and capability details use progressive disclosure. Smaller screens place the domain selector beneath the sphere and stack the inspector below it.

**Key Characteristics:** neutral near-black surfaces; soft-gray text; selective Acuity blue; precise data labels; real domain and capability names; restrained ambient motion; visible human-review and fixture cues.

## Colors

The palette uses neutral near-black surfaces, soft-gray text and a small Acuity-blue accent.

### Primary
- **Acuity Blue** (`#478fe8`): primary actions, selected domain, focus and navigation emphasis.
- **Action Blue** (`#2478b8`): primary buttons with high-contrast frost text.
- **Deep Blue** (`#193e60`): visualization depth and restrained active-surface tint.

### Secondary
- **Steel Blue** (`#527fa8`): structural accents, icon outlines and subdued network marks.
- **Ice Blue** (`#cde6fc`): highlights and high-contrast visual details.

### Neutral
- **Obsidian** (`#080c12`): page background.
- **Midnight** (`#101620`): panels, menus and raised surfaces.
- **Frost** (`#e4eaf2`): primary text.
- **Muted Gray** (`#9ba7b7`): supporting text and descriptions.
- **Border Gray** (`#222d3d`): dividers, panel edges and control outlines.
- **Success** (`#78d9bd`), **Warning** (`#f2ca7d`), **Danger** (`#ff8b98`): textual status companions.

### Named Rules
**The Evidence Rule.** Counts, availability, active execution states and integration status come from authorized application data; decoration never implies that a capability is live.

## Typography

**Display Font:** system sans-serif (`-apple-system`, `BlinkMacSystemFont`, Segoe UI, Inter, Arial).
**Body Font:** same system sans-serif.
**Label/Mono Font:** UI monospace (`ui-monospace`, SFMono-Regular, Menlo) for compact numeric framework summaries.

**Character:** clean and compact, with a strong headline and readable operational labels. Type hierarchy comes from size, weight and contrast rather than a separate display face.

### Hierarchy
- **Display** (700, `clamp(26px, 2.2vw, 34px)`, 1.2): page heading.
- **Headline** (620, 15–19px): panel and selected-domain headings.
- **Body** (400, 11–14px, 1.48): descriptions and module content; long prose uses bounded measures.
- **Label** (500–700, 9–34px, tracked uppercase where structural): navigation groups, statuses and metadata; the application’s existing modules use additional sizes within this range.

## Layout

The desktop shell uses a 64px icon rail that expands to 214px and a fluid content area. The overview gives the network most of the desktop canvas beside a compact inspector; it becomes one column below 900px. At phone widths, the sphere is followed by a two-column domain index and then a single-column inspector.

## Elevation & Depth

Depth comes from layered neutral surfaces, low-contrast borders and a soft ambient background gradient. Shadows stay restrained and structural; the network sphere uses fine blue lines and particles instead of glow-heavy effects. The canvas pauses outside the visible region and follows reduced-motion preferences.

## Shapes

Controls use compact 6–8px corners; larger command panels use 10–12px corners. Borders are thin and cool blue. Selected controls use a brighter border and a modest blue surface tint.

## Components

### Buttons
- **Shape:** compact rounded rectangles (6–8px).
- **Primary:** action-blue (`#2478b8`) with frost text and a 42px minimum height.
- **Secondary / Ghost:** dark or transparent surfaces with a cool-blue border or icon.
- **Focus:** 2px electric-blue outline with a 3px offset.

### Domain Network
- The Acuity gears mark sits at the center of a particle sphere with fine orbital paths.
- Domain nodes use consistent Lucide icons and the real authorized domain names.
- Node selection updates the operational inspector; active execution state comes from recorded queued or running work.
- Reduced motion leaves the network in a stable static state.

### Directory and Command Search
- Directory filters authorized capabilities and provides domain selection chips that update the same inspector.
- The command palette opens with Ctrl/Command+K and lists only available modules, assistants and skills.
- Skill open and skill use actions remain distinct and retain their existing routes.

### Status
- Status labels accompany color with text. Fixture mode remains labeled at desktop sizes and uses an accessible, titled status dot at compact widths.

## Do's and Don'ts

- Use framework names, counts and capability state from the authenticated application response.
- Keep authorization-aware data boundaries intact when building navigation or search.
- Keep the sphere ambient and secondary to readable operational content.
- Preserve the approved Acuity gears mark.
- Do not imply that disconnected integrations or fixture adapters are live.
- Do not use motion as the only indication of execution or availability.
