---
schema_version: 1
id: order-shipment
kind: relationship
title: fulfilled by
summary: Order fulfilled by shipment.
from: order
to: shipment
cardinality: one-to-many
backing:
  object: shipment
  property: order_id
  target_object: order
  target_property: id
status: draft
owner: null
updated: 2026-11-19
sources:
  - Earlier footwear prototype; illustrative example only.
---

# Order → Shipment

Order fulfilled by shipment.

The shipment.order_id field references order.id. This defines the connection; actual records remain in the operational system.
