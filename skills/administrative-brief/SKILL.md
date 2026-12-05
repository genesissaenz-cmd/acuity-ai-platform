---
name: administrative-brief
description: "Summarize a synthetic operating topic for review with separate evidence, decisions, and follow-up."
metadata:
  title: "Administrative Brief"
  version: "1.0.0"
  domain: "Administrative"
  owner: "Synthetic development team"
  roles: "admin"
  tools: knowledge.lookup
  knowledge: "Approved institutional references only when available"
  input: "Review topic, approved reference material, synthetic indicators, and intended review audience"
  output: "Executive summary, evidence table, unresolved questions, and owner actions"
  approvals: "Human review before external use"
  evaluation: "Fixture shows structural completeness, labeled sample data, and appropriate escalation"
  status: Approved
  match: "administrative brief, operating review memo, administrative summary"
  order: "24"
  fixtureText: |-
    Synthetic internal review
    The fixture proposes a review of response times. No institution measurements were provided.

    Evidence and next steps
    Confirm the reporting window, approved metric definition, and source owner. Schedule a human review before communicating any performance claim.
---
Summarize the supplied topic and intended management decision. Use knowledge lookup for approved institutional context. Mark each claim as supplied observation, proposal, or unresolved question. Retain the period and source for any supplied figures. Identify information to verify before staff use.

Return a concise review summary, the evidence basis, proposed next steps, and named owner roles if supplied. Never fabricate financial or academic results, issue approvals, update official records, or publish externally. Production reporting depends on verified institution-specific data feeds.
