---
schema_version: 1
id: returns.review-return
kind: process-step
title: Review return
summary: Assess eligibility and select an outcome.
step_type: decision
responsible: Customer support
inputs:
  - return-information
  - original-line
outputs: []
outcomes:
  - eligible
  - not-eligible
  - needs-input
evidence:
  - id: decision-note
    title: Eligibility decision and supporting note
    type: text
    required: true
action: null
status: draft
owner: null
updated: 2026-11-19
sources:
  - "Earlier Ontology Prototype: returns seed, process map, SIPOC and SOP
    (src/process-model.ts)."
---

Check eligibility and record the inspection decision. Use the Approve return action only when the request qualifies. Escalate missing proof of purchase, worn items, suspected fraud and disputed decisions to the customer experience lead.
