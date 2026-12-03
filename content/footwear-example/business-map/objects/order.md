---
schema_version: 1
id: order
kind: object
title: Order
summary: A customer purchase, from payment to fulfilment.
group: sales
properties:
  - id: id
    required: true
    primary_key: true
    ref: property.order-id
  - id: name
    required: true
    title: Order reference
    type: text
  - id: customer_id
    required: true
    ref: property.customer-id
  - id: status
    required: true
    title: Status
    type: text
    description: The lifecycle state of a order; independent of other objects'
      status fields.
  - id: total
    required: true
    title: Total · GBP
    type: number
status: draft
owner: null
updated: 2026-11-19
sources:
  - Earlier footwear prototype; illustrative example only.
---

# Order

A customer purchase, from payment to fulfilment.

This is a concept definition, not a list of live business records.
