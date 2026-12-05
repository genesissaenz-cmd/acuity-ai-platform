---
name: campaign-attribution-review
description: "Review supplied campaign funnel counts and distinguish deterministic referral matches from unresolved attribution."
metadata:
  title: "Campaign Attribution Review"
  version: "1.0.0"
  domain: "Marketing"
  owner: "Synthetic development team"
  roles: "admin, marketer"
  tools: knowledge.lookup
  knowledge: "Approved institutional references only when available"
  input: "Synthetic aggregate campaign counts, source window, and approved referral matching rules if supplied"
  output: "Funnel denominator notes, deterministic match summary, unresolved events, and reconciliation checklist"
  approvals: "Human review before external use"
  evaluation: "Fixture shows structural completeness, labeled sample data, and appropriate escalation"
  status: Approved
  match: "attribution review, referral analysis, campaign performance review"
  order: "22"
  fixtureText: |-
    Synthetic test review
    Illustrative cohort: 12 fixture inquiries, 9 with a referral ID, 3 without. Two enrollment-like sample events have matching IDs.

    Reconciliation
    Treat sample enrollment-like events as unverified until the authorized record owner confirms them. Report the missing referral IDs separately. No rates or payouts were calculated.
---
Review only supplied synthetic events and aggregates, and cite any approved definition used. Keep event counts, unique inquiries, and authoritative enrollments separate. Apply an exact referral-identifier match when the identifier and source event are supplied. Mark duplicates, conflicting identifiers, absent verification, or uncertain time windows for human reconciliation. Do not infer a selected attribution rule.

Return a funnel reconciliation table, matched and unresolved categories, missing data, and a review owner. Never calculate commissions, assert institutional compensation rules, or write to external systems. Authoritative enrollment verification and actual CRM counts require separate permissions.
