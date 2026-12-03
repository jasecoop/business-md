---
schema_version: 1
id: product
kind: object
title: Product style
summary: The design of a shoe, across its sizes and colourways.
group: supply
properties:
  - id: id
    required: true
    primary_key: true
    ref: property.product-id
  - id: name
    required: true
    title: Style name
    type: text
  - id: collection
    required: true
    title: Collection
    type: text
  - id: supplier_id
    required: true
    ref: property.supplier-id
status: draft
owner: null
updated: 2026-11-19
sources:
  - Earlier footwear prototype; illustrative example only.
---

# Product style

The design of a shoe, across its sizes and colourways.

This is a concept definition, not a list of live business records.
