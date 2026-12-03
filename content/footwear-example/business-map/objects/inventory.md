---
schema_version: 1
id: inventory
kind: object
title: Inventory item
summary: Available stock for a particular SKU at a location.
group: supply
properties:
  - id: id
    required: true
    primary_key: true
    title: Inventory ID
    type: text
  - id: name
    required: true
    title: Stock location
    type: text
  - id: sku_id
    required: true
    ref: property.sku-id
  - id: available
    required: true
    title: Available pairs
    type: number
  - id: reorder_point
    required: true
    title: Reorder point
    type: number
status: draft
owner: null
updated: 2026-11-19
sources:
  - Earlier footwear prototype; illustrative example only.
---

# Inventory item

Available stock for a particular SKU at a location.

This is a concept definition, not a list of live business records.
