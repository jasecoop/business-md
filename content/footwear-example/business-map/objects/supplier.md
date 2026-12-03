---
schema_version: 1
id: supplier
kind: object
title: Supplier
summary: The companies that make and supply the footwear.
group: supply
properties:
  - id: id
    required: true
    primary_key: true
    ref: property.supplier-id
  - id: name
    required: true
    title: Company name
    type: text
  - id: country
    required: true
    title: Country
    type: text
  - id: lead_days
    required: true
    title: Lead time · days
    type: number
status: draft
owner: null
updated: 2026-11-19
sources:
  - Earlier footwear prototype; illustrative example only.
---

# Supplier

The companies that make and supply the footwear.

This is a concept definition, not a list of live business records.
