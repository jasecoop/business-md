---
schema_version: 1
id: release-order
kind: action
title: Release order
summary: Release a paid order for fulfilment after checking payment and order details.
object: order
review: human
parameters:
  - id: record_id
    title: Record ID
    type: text
    required: true
  - id: decision_note
    title: Decision note
    type: text
    required: true
    min_length: 5
preconditions:
  - property: status
    equals: Paid
effects:
  - property: status
    set: Ready to fulfil
checks:
  - Verify payment and delivery details.
  - Confirm the order is still paid and has not already been released.
status: draft
owner: null
updated: 2026-11-19
sources:
  - Earlier footwear prototype; illustrative example only.
---

# Release order

Release a paid order for fulfilment after checking payment and order details.

This is an illustrative action definition. No execution service is connected.

When implemented, recheck the current record and permissions at execution time, apply the state change once, and record the actor, decision note and resulting revision in the activity history.
