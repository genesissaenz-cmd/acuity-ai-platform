# Project 03 Audit Register

**Review date:** December 10, 2026  
**Visual baseline:** `c0f8d9c` (`project03-before-corrective`)  
**Reviewed revision:** `852af43` plus local tablet and authorization corrections  
**Environments:** local Vite preview `127.0.0.1:4193`; isolated demo application `127.0.0.1:4190`; Playwright Chrome on Apple M4 host.

## Findings

| ID | Route / area | Finding and impact | Correction / result | Verification | Status |
|---|---|---|---|---|---|
| P03-01 | Spatial overview, 821–1050 px | A stale tablet rule stacked the scene and displaced the composer below a tall document. | Restored the fitted shell, anchored directory, inspector, and composer, and retained no-overflow behavior. | Captured 1024×768; measured document and composer bounds. | **Corrected**; see `overview-1024x768.png`. |
| P03-02 | Nucleus annotations | All seven domains must be discoverable without seven simultaneous nucleus labels. | Retained the complete directory and the renderer’s three-label cap, which rotates labels with the globe. | Seven directory controls and three visible annotations in screenshots; domain selection scenarios pass. | **Verified at captured states; exhaustive full-rotation sweep not recorded.** |
| P03-03 | Phone overview | Directory, summary, and composer do not fit in the first 390×844 or 360×800 viewport. | Retained the scrollable stack so every section remains reachable without overlap. | Captured both sizes; no horizontal overflow. | **Documented responsive behavior**; scroll to reach the composer. |
| P03-04 | Standalone preview composer | Port 4193 and the integrated app on 4190 are different origins, so the standalone arrow cannot pass its draft through app `sessionStorage`. | Kept the standalone action preview-only. The integrated same-origin app handoff remains the supported workflow. | Browser regression confirms task and domain reach AI Workspace without execution. | **Preview limitation documented**; integrated workflow verified. |
| P03-05 | Tablet portrait, 768×1024 | Full content exceeds the viewport vertically. | Kept the content scrollable and composer sticky while traversing it. | Captured portrait tablet; browser responsive and mobile navigation tests pass. | **Accessible by scrolling**; vertical overflow is intentional. |
| P03-06 | `/api/bootstrap` authorization | Bootstrap returned all seven domain records even for a governance member assigned only one domain. This exposed unauthorized navigation metadata. | Filtered the response to domains enabled for both the organization and member. Added owner, single-domain, restricted-skill, and empty-scope assertions; added browser checks for empty overview, composer, and direct admin navigation. | Governance and browser suites; full strict run passes. | **Corrected and covered.** |
| P03-07 | Per-scenario performance | No controlled baseline or sustained scenario matrix had been recorded. | Captured nine 60-second scenarios and tagged-baseline idle/rotation samples on the same Apple M4 / Chrome setup. | Scenario records in `performance-baseline.json` and `performance-matrix.json`. | **Measured.** Baseline is directional because renderer tuning and annotation cap changed between revisions. |
| P03-08 | Ten-minute render stability | Mixed-interaction browser frame sample completed at 59.38 mean callbacks/s, 16.8 ms p95/p99 interval, and 212 ms interaction p95. However, renderer stats read zero particles, geometries, textures, and drawing-buffer dimensions during that prolonged run. | No renderer change was made. A separate short 12-cycle interaction check retained 22,000 particles and a live context; this does not establish prolonged render continuity. | `performance-soak.json` and follow-up interaction check. | **Frame/interaction portion complete; prolonged WebGL telemetry remains open.** |
| P03-09 | Local preview console | Chrome requests a preview favicon that Vite does not serve, producing a 404 console entry. | No visual/product change required. | Confirmed `/favicon.ico` response is 404; no app page errors observed. | **Harmless preview-only console noise.** |
| P03-10 | Production/accessibility readiness | Hosted sign-in, real deployment, formal WCAG contrast, and screen-reader evaluation were not exercised. | No hosted identity, live integration, or production mutation was used. | Strict local tests cover mocked/isolated behavior only. | **Not verified for production readiness.** |

## Regression gate

The ordinary application suite had 12 PostgreSQL/hosted-fixture tests skipped because the required database URLs were absent. The strict gate provisioned its own PostgreSQL 16 cluster, five disposable databases, isolated roles, migrations 001–009, and local hosted-runtime certificates. It completed with:

| Suite | Result |
|---|---:|
| SQLite/PostgreSQL application suite | 92 passed, 0 failed, 0 skipped |
| Native PostgreSQL suite | 10 passed, 0 failed, 0 skipped |
| PostgreSQL-backed browser suite | 26 passed, 0 failed, 0 flaky, 0 interrupted, 0 skipped |
| TypeScript and production build | Passed |

Vite reports a 677 kB app bundle and `use client` module-directive warnings in `lucide-react`. These are non-blocking build warnings.

## Performance details

Device: Apple M4 host, headless Chrome, ANGLE Metal, DPR 1. Each matrix scenario ran approximately 60 seconds. All nine frame samples stayed between 59.99 and 60.01 mean callbacks/s (mobile 60.00), with p95 frame intervals from 16.7 to 16.8 ms. Per-scenario WebGL samples reported 22,000 desktop/tablet particles or 14,500 mobile particles, 3 geometries, 17 textures, GPU timer-query p95 from 1.889 to 11.3 ms, and mean CPU submit time 0.141–0.331 ms.

| Scenario | Mean browser callbacks/s | p95 interval | GPU timer-query p95 | Particles |
|---|---:|---:|---:|---:|
| Idle desktop | 60.00 | 16.7 ms | 11.300 ms | 22,000 |
| Continuous rotation | 60.00 | 16.7 ms | 9.054 ms | 22,000 |
| Repeated domain selection | 59.99 | 16.7 ms | 7.760 ms | 22,000 |
| Menus and inspector | 59.99 | 16.7 ms | 9.179 ms | 22,000 |
| Composer edits | 60.00 | 16.7 ms | 8.669 ms | 22,000 |
| Same-origin handoff | 59.99 | 16.7 ms | 10.895 ms | 22,000 |
| Navigation away and return | 59.99 | 16.7 ms | 8.293 ms | 22,000 |
| 1024×768 tablet landscape | 60.01 | 16.7 ms | 5.582 ms | 22,000 |
| 390×844 mobile | 60.00 | 16.8 ms | 1.889 ms | 14,500 |

The idle pre-correction baseline was 59.95 fps with 12.064 ms GPU query p95; current idle was 60.00 fps and 11.3 ms. Baseline rotation was 59.62 fps / 6.027 ms; current rotation was 60.00 fps / 9.054 ms. Treat this as directional: renderer detail and annotation behavior differ between the tagged baseline and reviewed code. GPU timer query values are not GPU utilization.

The prolonged sample ran 600,212 ms: 59.38 browser callbacks/s; 16.7 ms median, 16.8 ms p95 and p99 intervals; 212 ms interaction p95, 503 ms maximum. JavaScript heap began at 18.5 MB, ended at 28.0 MB, and ranged from 15.9–52.4 MB. The sole console error across captures and performance runs was the missing preview favicon 404. The prolonged renderer-counter discrepancy is explicitly unresolved; see P03-08.

## Route and viewport coverage

### Routes

| Route | Coverage | Status |
|---|---|---|
| `/spatial-overview.html` | Eight overview viewport captures; directory, selection, task context, composer, mobile Explore, and preview arrow inspection. | Inspected. |
| `#overview` | Authorization, nucleus, directory, search, task composer, management destinations, and empty-scope state. | Browser covered. |
| `#workspace` | Same-origin task/domain draft handoff, search, skill selection, desktop/mobile workflow. | Browser covered; draft handoff does not execute a task. |
| `#marketing-workflows` | Synthetic campaign workflow and referral attribution. | Browser covered. |
| `#institutions` | Management flow, role guard, typed deletion, approved-data export. | Browser covered. |
| `#members` | Shared release route checks; governance unit coverage. | Dedicated exhaustive role matrix not captured. |
| `#assistants` | Assistant management and Workspace execution route. | Browser covered. |
| `#domains` | Authorized-domain display and management destination. | Browser covered. |
| `#knowledge`, `#tools`, `#providers` / `#settings` | Release module and navigation checks. | Browser covered; hosted credentials not exercised. |
| `#history`, `#usage`, `#evaluations`, `#skills` | Release, synthetic evaluation, and skill lifecycle suites. | Browser covered with fixture data. |

### Viewports

| Viewport | Result | Notes |
|---|---|---|
| 2560×1440 | No horizontal overflow; composer visible. | Screenshot captured. |
| 1920×1080 | No horizontal overflow; composer visible. | Screenshot captured. |
| 1440×900 | No horizontal overflow; composer visible. | Screenshot captured. |
| 1280×800 | No horizontal overflow; composer visible. | Screenshot captured. |
| 1024×768 | No overflow after tablet correction; composer visible. | Screenshot captured. |
| 768×1024 | Scrollable portrait layout. | Composer remains available while scrolling. |
| 390×844 | Scrollable phone layout. | Composer below initial viewport. |
| 360×800 | Scrollable phone layout. | Composer below initial viewport. |

## Accessibility and remaining limits

Reduced-motion behavior and visible keyboard command-search behavior passed browser checks. The directory is accessible and all domains remain available there. A formal WCAG contrast audit, screen-reader session, and exhaustive focus audit across operational routes were not performed. Hosted authentication, a live deployment, and production integrations were not exercised. The standalone preview draft transfer is origin-limited. The prolonged-run WebGL counter discrepancy is open.

Screenshots and measurement data are in `/Users/mac0003/Documents/Codex/2026-12-09/acuity-spatial-interface-handoff/outputs/project03-review/`. The final report is `final-report.md`; the visual and workflow previews are `http://127.0.0.1:4193/spatial-overview.html` and `http://127.0.0.1:4190/#overview`.
