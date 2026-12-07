# Supply-chain and transfer review

The npm lockfile contains 171 dependency entries, including 18 direct dependencies, 153 transitive dependencies, 90 runtime entries and 81 build or test entries. The [license inventory](dependency-licenses.tsv) lists exact package paths, versions, license declarations and scopes. The [CycloneDX SBOM](security-sbom.cdx.json) provides package provenance and dependency relationships.

| Declared license | Entries | Release work |
| --- | ---: | --- |
| MIT | 123 | Review notices for the browser and server release and carry the applicable copyright and license text. |
| Apache-2.0 | 25 | Preserve the license and applicable attribution and NOTICE files for distributed components. [Apache license](https://www.apache.org/licenses/LICENSE-2.0) |
| ISC | 9 | Carry applicable copyright and permission notices with distributed components. |
| BSD-3-Clause | 2 | Review redistribution notices and endorsement restrictions. |
| MPL-2.0 | 12 | The declarations belong to Lightning CSS build tooling and its optional platform packages. Confirm whether any covered artifacts ship. If they do, review MPL source availability and notice requirements for those files. [Mozilla Public License 2.0](https://www.mozilla.org/en-US/MPL/2.0/) |

The inventory reflects package-declared metadata. It needs to be reconciled with licenses and notices in the exact distributed browser bundle, server archive or image before commercial distribution. The repository's manifest license and preserved author history require the owner's explicit disposition before private transfer.

| Repository content | Required owner decision |
| --- | --- |
| Institutional functions and manager positions in `server/institutional-framework.ts` | Confirm these details may be sent to the named private destination and identify any fields that need exclusion. |
| Acuity brand mark in `public/acuity-gears.svg` | Confirm the approved file, attribution if needed, and redistribution scope. |
| Embedded institutional planning link in `PROJECT.md` and associated claims and release notes | Approve transfer of the link and derived information or agree on a repository preparation plan. |
| Skill packages and Acuity project-management material in `skills/` and `.agents/` | Identify proprietary packages and verify ownership and private sharing permissions. |
| Git commit identities and commercial license metadata | Approve whether existing author and committer names and addresses may transfer. Decide the application licensing separately. |

## Local and CI checks

- `npm run security:inventory` checks history and working changes for tracked artifacts and high-confidence credential patterns. A clean scan does not determine whether company material or commit metadata is safe to share.
- `npm run security:advisories` checks public npm package names and versions. The December 7, 2026 refresh returned zero advisories for 171 public packages. It does not cover advisories in Node, the browser, PostgreSQL or operating-system images.
- `node scripts/dependency-licenses.mjs --check` verifies the inventory matches the lockfile and rejects new packages without license metadata. Refresh the inventory with `node scripts/dependency-licenses.mjs > docs/dependency-licenses.tsv` after a reviewed dependency change.
- `sh scripts/static-security.sh` runs Semgrep Community Edition 1.188.0 with a digest-pinned image, a read-only source mount, no network, no telemetry and repository-owned rules. The rules check direct unapproved runtime network dispatch, executable code, raw HTML and unrestricted proxy trust. Broader data-flow, authorization and concurrency coverage still comes from code review and regression tests. [Semgrep CLI](https://docs.semgrep.dev/cli-reference)
- The [manual CI workflow](../.github/workflows/security-verification.yml) uses SHA-pinned actions, Node 24.23.0, lockfile-selected packages and Chromium, and a digest-pinned disposable PostgreSQL 16.16 service. Its permissions are read-only. The CI runner has only a synthetic database credential and follows the same fixture verification commands. The workflow has no deployment, external integrations, secrets upload or inference steps. Running the full workflow on a hosted runner remains unverified and requires separately approved source transfer. [Node 24.23.0](https://nodejs.org/en/blog/release/v24.23.0) · [PostgreSQL 16.16](https://www.postgresql.org/docs/release/16.16/)

Recheck these pins before enabling hosted CI or a pilot. Node announced a high-severity security release scheduled for December 9, 2026. The announced update does not establish a defect in any particular Acuity flow. Use the latest patched supported Node 24 release when preparing the hosted runtime. [Node security release announcement](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases)
