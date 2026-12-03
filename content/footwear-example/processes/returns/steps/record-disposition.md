---
schema_version: 1
id: returns.record-disposition
kind: process-step
title: Record inventory disposition
summary: Decide whether the item can return to sellable stock.
step_type: task
responsible: Warehouse team
inputs: []
outputs:
  - inventory-disposition
outcomes:
  - complete
evidence:
  - id: disposition
    title: Inventory disposition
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

Record the inspection evidence and disposition. Record whether the item can return to sellable stock.
