---
schema_version: 1
id: returns.confirm-request
kind: process-step
title: Confirm the request
summary: Establish the purchase and the reason for the return.
step_type: task
responsible: Customer support
inputs:
  - return-information
  - purchased-variant
  - original-line
outputs: []
outcomes:
  - complete
evidence: []
action: null
status: draft
owner: null
updated: 2026-11-19
sources:
  - "Earlier Ontology Prototype: returns seed, process map, SIPOC and SOP
    (src/process-model.ts)."
---

Confirm the order line, reason and customer contact. Verify the order, item, size and reason. Match the return to its order line and SKU, and confirm proof of purchase and the applicable returns policy.
