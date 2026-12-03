---
schema_version: 1
id: customer
kind: object
title: Customer
summary: A person buying from the footwear business.
group: experience
properties:
  - id: id
    required: true
    primary_key: true
    ref: property.customer-id
  - id: name
    required: true
    title: Customer name
    type: text
  - id: email
    required: true
    title: Email
    type: text
status: draft
owner: null
updated: 2026-11-19
sources:
  - Earlier footwear prototype; illustrative example only.
---

# Customer

A person buying from the footwear business.

This is a concept definition, not a list of live business records.
