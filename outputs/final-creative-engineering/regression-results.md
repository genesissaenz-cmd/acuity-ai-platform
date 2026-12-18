# Regression and performance

| Verification | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| Standard application suite | 86 | 0 | 12 |
| Standard browser suite | 38 | 0 | 0 |
| Strict SQLite and PostgreSQL application suite | 98 | 0 | 0 |
| Native PostgreSQL regression suite | 10 | 0 | 0 |
| PostgreSQL browser suite | 38 | 0 | 0 |

The production TypeScript and Vite build passed. Vite reported chunk-size and lucide directive warnings. The strict verification used a harness-owned PostgreSQL 16 cluster and five isolated databases. It included the cases gated on PostgreSQL in the standard run. The focused browser cases checked mid-morph reversal, renderer identity, reduced motion, local optical response, native keyboard selection and task preparation with the run control disabled. Verification used fixture data and no live inference.

The 600,246 ms renderer soak recorded 34 samples and five workspace transition cycles. It retained three geometries and 15 textures with zero recorded browser errors or WebGL context losses. The measurements preceded the final selected-mode style adjustment and optional factory target argument. The default particle target and shader behavior were identical. Headless Chromium timings are reported in `performance-results.json`.
