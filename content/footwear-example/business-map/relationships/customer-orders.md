---
schema_version: 1
id: customer-orders
kind: relationship
title: places
summary: Customer places order.
from: customer
to: order
cardinality: one-to-many
backing:
  object: order
  property: customer_id
  target_object: customer
  target_property: id
status: draft
owner: null
updated: 2026-11-19
sources:
  - Earlier footwear prototype; illustrative example only.
---

# Customer → Order

Customer places order.

The order.customer_id field references customer.id. This defines the connection; actual records remain in the operational system.
