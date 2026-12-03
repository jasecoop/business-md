---
schema_version: 1
id: sku
kind: object
title: SKU
summary: A sellable combination of style, colour and size.
group: supply
properties:
  - id: id
    required: true
    primary_key: true
    ref: property.sku-id
  - id: name
    required: true
    title: Variant name
    type: text
  - id: product_id
    required: true
    ref: property.product-id
  - id: size
    required: true
    title: UK size
    type: number
  - id: colour
    required: true
    title: Colour
    type: text
  - id: price
    required: true
    title: Price · GBP
    type: number
status: draft
owner: null
updated: 2026-11-19
sources:
  - Earlier footwear prototype; illustrative example only.
---

# SKU

A sellable combination of style, colour and size.

This is a concept definition, not a list of live business records.
