---
schema_version: 1
id: return
kind: object
title: Return
summary: A request to return a purchased item.
group: experience
properties:
  - id: id
    required: true
    primary_key: true
    title: Return ID
    type: text
  - id: name
    required: true
    title: Return reference
    type: text
  - id: order_line_id
    required: true
    title: Order line ID
    type: text
  - id: status
    required: true
    title: Status
    type: text
    description: The lifecycle state of a return; independent of other objects'
      status fields.
  - id: reason
    required: true
    title: Reason
    type: text
status: draft
owner: null
updated: 2026-11-19
sources:
  - Earlier footwear prototype; illustrative example only.
---

# Return

A request to return a purchased item.

This is a concept definition, not a list of live business records.
