---
schema_version: 1
id: order-lines
kind: relationship
title: contains
summary: Order contains order line.
from: order
to: order-line
cardinality: one-to-many
backing:
  object: order-line
  property: order_id
  target_object: order
  target_property: id
status: draft
owner: null
updated: 2026-11-19
sources:
  - Earlier footwear prototype; illustrative example only.
---

# Order → Order line

Order contains order line.

The order-line.order_id field references order.id. This defines the connection; actual records remain in the operational system.
