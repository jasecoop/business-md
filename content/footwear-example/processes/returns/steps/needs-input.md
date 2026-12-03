---
schema_version: 1
id: returns.needs-input
kind: process-step
title: Resolve an exception
summary: Request a human decision on an exceptional return.
step_type: human-input
responsible: Customer experience lead
inputs: []
outputs: []
outcomes:
  - resolved
evidence:
  - id: clarification
    title: Clarification or escalation decision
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

Resolve missing proof of purchase, worn items, suspected fraud or a disputed decision. Return the case to eligibility review after clarification.
