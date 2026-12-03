---
schema_version: 1
id: order-line
kind: object
title: Order line
summary: The quantity and agreed price of one SKU in an order.
group: sales
properties:
  - id: id
    required: true
    primary_key: true
    title: Line ID
    type: text
  - id: name
    required: true
    title: Description
    type: text
  - id: order_id
    required: true
    ref: property.order-id
  - id: sku_id
    required: true
    ref: property.sku-id
  - id: quantity
    required: true
    title: Quantity
    type: number
status: draft
owner: null
updated: 2026-11-19
sources:
  - Earlier footwear prototype; illustrative example only.
---

# Order line

The quantity and agreed price of one SKU in an order.

This is a concept definition, not a list of live business records.
