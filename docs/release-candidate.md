# Acuity AI local release candidate

The loopback application supports the same HTTP services on SQLite and on a disposable local PostgreSQL database. Runtime requests remain fixture-only. The release retains laboratory and simulated enrollment journeys with local synthetic records.

## Verification map

- Application tests cover direct authorized and denied requests, tenant and conversation ownership, institution and assistant policy, skill and reference governance, cancellation, fixture output guards, ZIP validation and exact evaluation records.
- Chromium tests exercise the full workflow on each database engine. The viewport matrix checks all 14 routes at 1,440, 820 and 390 pixels and captures the completed initial view.
- PostgreSQL server tests cover migrations and concurrent execution admission, scoped foreign keys, recovery after actual HTTP worker termination, cancellation through a peer process, transactional SQLite transfer and database-level snapshot restore.
- For private transfer, confirm the clean checkout can install the lockfile, build, seed a disposable database, and answer readiness and governance requests. The local history review checks common dedicated token and key signatures without printing matches. Retain the repository's private status.

## Institutional framework

Source: local `Acuity_Seven_Domain_Framework.pptx`, slides 3–17 and 19. The registry carries all 82 named departmental functions, their capability labels and illustrative responsibilities. The deck names seven manager role groups and allocates 30 positions. The UI numbers positions inside the source role group. The presentation does not assign separate job titles to every allocated position. The feasibility study remains engineering context.

## Remaining gates

| Category | Remaining work |
| --- | --- |
| Locally actionable | Profile PostgreSQL over hosted-like latency. Replace the bounded database bridge with asynchronous repository calls where sustained workload warrants it. Extend attachment formats only with an approved parser and storage policy. ZIP packages currently contain one SKILL.md with an optional enclosing directory. Workspace uses fixture progress events and remains on periodic status reads. |
| Institutional source material | Confirm individual position titles if distinct titles exist, and provide approved reference documents and ownership. |
| Replit configuration | Private import, hosted ingress and origin configuration, secrets, real identity mapping and sessions, managed database and object storage, monitoring, backup export/restore rehearsal and deployment. |
| External authorization | Provider access and budget, external production connectors, independent security and privacy review, release approval and model-quality validation. |

The local authentication adapter is replaceable. The fixture entry point rejects production mode and remote databases. Production authentication, storage throughput, proxy handling and managed AI remain unverified. [Replit checklist](../migrations/README.md) and [threat model](security.md).
