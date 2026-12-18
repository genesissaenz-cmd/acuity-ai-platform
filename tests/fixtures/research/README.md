# Bakersfield public-page regressions

These six HTML files are untrusted public fixtures freshly captured on December 17, 2026. Their matching JSON files retain source URL and retrieval time. They must never be served or rendered as HTML by the application. The earlier five-page evaluations mentioned by the owner were unavailable in the checkout; no earlier findings have been fabricated.

`expected-names.json` annotates unique staff/board names visible in these snapshots: Calvary 7, RiverLakes 18 (pastoral and elder duplicates count once), Faith 3, FUMC 10 CAPK board 16 (capk), and CAPK staff 6 (capk-staff). A title such as “Pastor” is not part of the annotated person's name. This is a name-recall benchmark, not an independently verified identity directory or a benchmark of every field.

`npm run test:research` probes static capture, conservative support and deliberately fabricated email claims with deterministic proposals. Staff and board annotations are scored independently by fixture ID. It does not invoke the model. `npm run research:benchmark` explicitly exercises local Qwen and retains a separate record of actual model omissions and withheld fields. A JavaScript-only shell is tested synthetically and marked unsupported; none of these five snapshots is represented as requiring JavaScript for all its staff information.
