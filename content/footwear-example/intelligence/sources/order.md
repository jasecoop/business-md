---
schema_version: 1
id: source.order
kind: source
title: Order
summary: Where AI finds orders.
object: order
primary:
  tool: shopify
  reads: Orders
also:
  - tool: xero
    reads: Invoices
suggested: []
status: draft
owner: null
updated: 2026-12-02
sources:
  - Illustrative example only.
---

Exclude test and cancelled orders when counting revenue.
