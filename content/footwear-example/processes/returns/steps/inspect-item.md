---
schema_version: 1
id: returns.inspect-item
kind: process-step
title: Inspect item
summary: Check the returned footwear against the purchase.
step_type: task
responsible: Warehouse team
inputs:
  - purchased-variant
  - original-line
outputs: []
outcomes:
  - complete
evidence:
  - id: inspection
    title: Inspection evidence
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

Match the SKU and size; inspect wear, damage and packaging. Warehouse staff receive and inspect the shoes, packaging and SKU.
