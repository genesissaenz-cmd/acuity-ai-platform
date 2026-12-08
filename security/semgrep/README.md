# Offline static rules

`static-security.sh` pins the Semgrep CE engine image by digest and scans the repository locally with networking disabled. Alongside Acuity's five custom rules, it runs vendored, pinned GitLab SAST rules for Node.js/JavaScript and React. The imported rules are from `gitlab-org/security-products/sast-rules` commit `c2968c5442acb50587b79c1c510f8fc3d5929a5f` (2026-12-07). The JavaScript rules were extended to Semgrep's TypeScript language identifier; rule patterns otherwise retain their upstream content and notices.

- `gitlab-nodejs/`: 83 GitLab SAST JavaScript rules covering SQL/NoSQL injection, SSRF, XSS, JWT, cryptography, path traversal, redirects, headers, XML, and denial of service. This rules directory is LGPL-3.0; its license is included beside the files.
- `gitlab-mit/`: 11 GitLab MIT rules covering React unsafe HTML, nonliteral regular expressions, and other JavaScript issues. Upstream file notices and the GitLab repository license are included.
- `scripts/security-rules.yml`: Acuity's fixture-only egress, dynamic-code, raw-HTML, trust-proxy, and SQL privilege checks.

Findings are triaged rather than treated as proof of a defect. Narrow `nosemgrep` comments document confirmed false positives where bounded regular expressions, fixture-only offline requests, or test statistics triggered broad upstream rules. Do not suppress a new match without reviewing its data flow and adding a short rationale.

The upstream GitLab rules cover SQL injection in JavaScript database APIs. No standalone PostgreSQL migration rule set was vendored because the pinned upstream set has no SQL-language pack; migration behavior and tenant constraints are checked against disposable PostgreSQL instead.
