---
schema_version: 1
id: returns
kind: process
title: Returns & refunds
summary: From a customer return request to a checked item and a resolved refund.
owner: Customer experience lead
object: return
state_property: status
tools: []
related_objects:
  - customer
  - order
  - order-line
  - sku
  - inventory
purpose: Resolve footwear returns consistently, retaining evidence of
  eligibility, inspection and the refund decision.
trigger:
  kind: manual
  description: A customer requests a return against an order line.
prerequisites: Match the return to its order line and SKU. Confirm proof of
  purchase and the applicable returns policy.
exceptions: Escalate missing proof of purchase, worn items, suspected fraud and
  disputed decisions to the customer experience lead. Do not issue a second
  refund for the same return.
controls: Retain the approval note, inspection evidence and refund reference.
  Reconcile refunds to order lines. Automation steps are proposals, not enabled
  integrations.
clarification: The source flow approves a return before warehouse inspection,
  while the linked Approve return action describes approval after inspection.
  Confirm the intended approval point before execution.
entry: returns.confirm-request
steps:
  - returns.confirm-request
  - returns.review-return
  - returns.approve-return
  - returns.return-instructions
  - returns.inspect-item
  - returns.record-disposition
  - returns.issue-refund
  - returns.close-case
  - returns.decline-return
  - returns.needs-input
transitions:
  - from: returns.confirm-request
    outcome: complete
    to: returns.review-return
  - from: returns.review-return
    outcome: eligible
    to: returns.approve-return
  - from: returns.review-return
    outcome: not-eligible
    to: returns.decline-return
  - from: returns.review-return
    outcome: needs-input
    to: returns.needs-input
  - from: returns.approve-return
    outcome: complete
    to: returns.return-instructions
  - from: returns.return-instructions
    outcome: complete
    to: returns.inspect-item
  - from: returns.inspect-item
    outcome: complete
    to: returns.record-disposition
  - from: returns.record-disposition
    outcome: complete
    to: returns.issue-refund
  - from: returns.issue-refund
    outcome: complete
    to: returns.close-case
  - from: returns.needs-input
    outcome: resolved
    to: returns.review-return
sipoc:
  suppliers:
    - id: customer-source
      title: Customer submitting the return
      object: customer
    - id: fulfilment-team
      title: Order fulfilment team
      object: order
  inputs:
    - id: return-information
      title: Return reason and proof of purchase
      object: return
      supplied_by:
        - customer-source
    - id: purchased-variant
      title: Purchased size and colour
      object: sku
      supplied_by:
        - fulfilment-team
    - id: original-line
      title: Original order line
      object: order-line
      supplied_by:
        - fulfilment-team
  outputs:
    - id: resolved-return
      title: Resolved return and decision
      object: return
      received_by:
        - customer-outcome
        - internal-teams
    - id: inventory-disposition
      title: Inventory disposition
      object: inventory
      received_by:
        - internal-teams
  customers:
    - id: customer-outcome
      title: Customer receiving the outcome
      object: customer
    - id: internal-teams
      title: Finance and warehouse teams
      object: null
status: draft
updated: 2026-11-19
sources:
  - "Earlier Ontology Prototype: returns seed, process map, SIPOC and SOP
    (src/process-model.ts)."
---

This draft adapts the earlier returns process into activity-based steps. Process steps, branches and procedures share one maintained definition.

Supplier/input and output/recipient associations are explicit modelling interpretations of the original SIPOC cards. The escalation route is represented as a human-input step returning to review. Customer support owns case closure as described in the original SOP; finance retains the refund confirmation. These mappings should be reviewed with the business.

No workflow is executed by this definition. The refund automation remains a proposal.
