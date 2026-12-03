---
schema_version: 1
id: line-sku
kind: relationship
title: purchases
summary: An order line references the SKU being purchased.
from: order-line
to: sku
cardinality: many-to-one
backing:
  object: order-line
  property: sku_id
  target_object: sku
  target_property: id
status: draft
owner: null
updated: 2026-11-19
sources:
  - Earlier footwear prototype; illustrative example only.
---

# Order line → SKU

An order line references the SKU being purchased.

The order-line.sku_id field references sku.id. This defines the connection; actual records remain in the operational system.
