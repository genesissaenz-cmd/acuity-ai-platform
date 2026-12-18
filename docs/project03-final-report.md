# Project 03 Final Review Report

**Review date:** December 10, 2026  
**Branch:** `design/spatial-creative-engineering`  
**Visual baseline:** `c0f8d9c` (`project03-before-corrective`)  
**Code reviewed:** `852af43` plus the local tablet-layout and authorized-domain corrections described below  
**Disposition:** **Ready for creative review; production readiness remains unverified.** This report records implementation and local verification; it does not publish or deploy the site.

## Summary

The accepted static midnight/teal background, platinum particle nucleus, glass inspector, and rotating three-label annotation treatment are preserved. A tablet landscape layout regression was corrected. A separate authorization defect was found and corrected: `/api/bootstrap` previously exposed all seven domain records even when governance resolved a member with access to only one domain. Bootstrap now intersects the organization’s enabled domains with the member’s assigned domains. New unit and browser coverage includes full, one-domain, function-restricted, and empty-domain cases.

The complete strict local regression gate now passes: **92 application tests, 10 native PostgreSQL tests, and 26 browser scenarios**, with zero failures or skips. The production TypeScript/Vite build passes. Nine 60-second browser performance scenarios and a ten-minute mixed-interaction run were measured. The prolonged run’s frame and interaction samples were good, but its WebGL renderer counters returned zero and are not accepted as evidence of uninterrupted GPU rendering. See the performance section and audit register.

## Visual and responsive review

The screenshots are Chrome captures of the local implementation. The approved static background and visual treatment were left intact. At 821–1050 px, the tablet shell now fits the viewport, keeps the composer visible, and avoids document overflow. Portrait tablet and phone layouts remain scrollable by design; phone users scroll below the directory to reach the task composer.

Captured viewports: 2560×1440, 1920×1080, 1440×900, 1280×800, 1024×768, 768×1024, 390×844, and 360×800. No horizontal overflow was measured at those sizes. The directory retains all seven domains; the nucleus surfaces no more than three domain annotations at once.

## Authorization and workflow

The bootstrap response now filters domains against both the organization’s domain configuration and the current member’s domain assignments. The governance tests verify that an owner sees all seven domains, a member scoped to Marketing receives only Marketing, a function-restricted member receives only the permitted skill capability, and an empty-scope member receives no domains, skills, or assistants. A browser scenario verifies that an empty-scope user sees no overview domain entries, has no domain option in the composer, and is blocked from direct institution-administration navigation.

The integrated same-origin app handoff preserves the task and selected domain and opens AI Workspace without starting execution; its browser regression passed. The separate visual preview on port 4193 uses another origin and cannot transfer draft data through the app’s `sessionStorage`. Its arrow remains preview-only. Use the integrated local app at `http://127.0.0.1:4190/#overview` to review the functioning handoff.

## Performance

Measurements used headless Chrome on an Apple M4 host, ANGLE Metal, DPR 1. The nine scenarios each ran for approximately 60 seconds: idle desktop, continuous rotation, repeated domain selection, menus/inspector, composer edits, same-origin handoff, navigation away and return, 1024×768 landscape tablet, and 390×844 mobile.

Across those scenarios, mean browser animation callbacks were 59.99–60.01 fps on desktop/tablet and 60.00 fps on mobile. The callback p95 interval was 16.7 ms, except mobile at 16.8 ms. During these per-scenario samples, WebGL reported 22,000 particles on desktop/tablet and 14,500 on mobile, three geometries, 17 textures, and GPU timer-query p95 values between 1.889 and 11.3 ms. The measured mean CPU submit time was 0.141–0.331 ms. These are headless browser samples, not physical-device guarantees or GPU utilization measurements.

A same-machine comparison against the tagged pre-correction baseline (`c0f8d9c`) measured idle at 59.95 fps and p95 GPU render query 12.064 ms; current idle measured 60.00 fps and 11.3 ms. Baseline rotation measured 59.62 fps and 6.027 ms GPU query p95; current rotation measured 60.00 fps and 9.054 ms. Renderer code changed between revisions (layout/quality tuning and annotation cap), so the comparison is directional rather than a controlled isolated effect.

The ten-minute mixed-interaction run completed in 600,212 ms with 59.38 mean browser animation callbacks per second, 16.8 ms p95 and p99 callback intervals, 212 ms interaction-latency p95, and a 503 ms maximum. Sampled JavaScript heap ranged from 15.9 MB to 52.4 MB, starting at 18.5 MB and ending at 28.0 MB. Heap samples alone do not establish a leak. **The renderer telemetry in this prolonged run reported zero particles, geometries, textures, and drawing-buffer dimensions.** A short follow-up interaction check retained 22,000 particles and a live WebGL context, but it does not resolve the prolonged-run telemetry discrepancy. Prolonged GPU-render continuity therefore remains open.

The only browser console error during the preview samples was a missing `/favicon.ico` (404); no application page errors were recorded. The missing preview favicon does not affect the interface.

## Regression and build results

`npm run test:postgres:strict` passed sequentially using its harness-owned PostgreSQL 16 cluster, five isolated databases, and migrations 001–009:

- Application suite: **92 passed, 0 failed, 0 skipped**.
- Native PostgreSQL regression suite: **10 passed, 0 failed, 0 skipped**. This resolved the 12 database/hosted-fixture skips in the ordinary suite without connecting to a hosted environment.
- PostgreSQL-backed browser suite: **26 expected scenarios passed, 0 failed, flaky, interrupted, or skipped**.
- `npm run build`: passed (`tsc --noEmit` and Vite production build).

Build warnings remain for a 677 kB application chunk and `use client` directives in `lucide-react`; they did not fail the build.

## Local changes and evidence

Local source changes are limited to `server/app.ts` (member-authorized bootstrap domains), `src/spatial-overview/blue-glass.css` (tablet layout), `tests/governance.test.ts`, `tests/dashboard.spec.ts`, and `scripts/postgres-verify-strict.ts` (current browser scenario identities and complete-scope regression). There were no schema, authentication, provider, hosted-service, or production-configuration changes. No commit, push, merge, or deployment was made.

The full audit and route/viewport matrix are in [the audit register](project03-audit-register.md). Performance measurements are in `outputs/project03-review/performance-baseline.json`, `performance-matrix.json`, and `performance-soak.json`. Browser captures are in `outputs/project03-review/`.

Selected captures: [1440×900 overview](../../../../../../2026-12-09/acuity-spatial-interface-handoff/outputs/project03-review/overview-1440x900.png), [1024×768 tablet](../../../../../../2026-12-09/acuity-spatial-interface-handoff/outputs/project03-review/overview-1024x768.png), [390×844 mobile](../../../../../../2026-12-09/acuity-spatial-interface-handoff/outputs/project03-review/overview-390x844.png), [Administrative inspector](../../../../../../2026-12-09/acuity-spatial-interface-handoff/outputs/project03-review/domain-administrative-selected.png), and [populated task composer](../../../../../../2026-12-09/acuity-spatial-interface-handoff/outputs/project03-review/task-composer-populated.png).

## Readiness boundary

The interface is ready for creative review against the approved static baseline. Production readiness remains unverified: no real hosted sign-in identity or live deployment was exercised; there was no formal WCAG contrast or screen-reader audit; the standalone preview’s cross-origin draft transfer remains unsupported; and prolonged WebGL telemetry needs a follow-up capture. The attached brief’s no-publish/no-deploy boundary was respected.

**Local visual preview:** [http://127.0.0.1:4193/spatial-overview.html](http://127.0.0.1:4193/spatial-overview.html)  
**Integrated workflow preview:** [http://127.0.0.1:4190/#overview](http://127.0.0.1:4190/#overview)
