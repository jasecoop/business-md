---
schema_version: 1
id: shipment
kind: object
title: Shipment
summary: A delivery carrying an order to a customer.
group: sales
properties:
  - id: id
    required: true
    primary_key: true
    title: Shipment ID
    type: text
  - id: name
    required: true
    title: Tracking reference
    type: text
  - id: order_id
    required: true
    ref: property.order-id
  - id: status
    required: true
    title: Status
    type: text
    description: The lifecycle state of a shipment; independent of other objects'
      status fields.
  - id: carrier
    required: true
    title: Carrier
    type: text
status: draft
owner: null
updated: 2026-11-19
sources:
  - Earlier footwear prototype; illustrative example only.
---

# Shipment

A delivery carrying an order to a customer.

This is a concept definition, not a list of live business records.
