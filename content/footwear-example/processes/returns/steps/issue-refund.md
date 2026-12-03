---
schema_version: 1
id: returns.issue-refund
kind: process-step
title: Issue refund
summary: Resolve the refund after the inspection decision.
step_type: automation-proposal
responsible: Finance team
inputs:
  - original-line
outputs: []
outcomes:
  - complete
evidence:
  - id: refund-reference
    title: Refund reference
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

Proposed automation: issue a refund only after approved inspection. Requires a payment integration and approval policy. Finance confirms the refund amount and payment reference. Reconcile refunds to order lines. Do not issue a second refund for the same return.
