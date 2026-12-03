---
schema_version: 1
id: approve-return
kind: action
title: Approve return
summary: Approve a requested return after inspecting the item and recording the
  decision.
object: return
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
    equals: Requested
effects:
  - property: status
    set: Approved
checks:
  - Inspect the returned item and confirm eligibility.
  - Confirm the return is still requested.
status: draft
owner: null
updated: 2026-11-19
sources:
  - Earlier footwear prototype; illustrative example only.
---

# Approve return

Approve a requested return after inspecting the item and recording the decision.

This is an illustrative action definition. No execution service is connected.

When implemented, recheck the current record and permissions at execution time, apply the state change once, and record the actor, decision note and resulting revision in the activity history.
