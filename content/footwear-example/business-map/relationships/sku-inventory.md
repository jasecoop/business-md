---
schema_version: 1
id: sku-inventory
kind: relationship
title: has stock
summary: SKU has stock inventory item.
from: sku
to: inventory
cardinality: one-to-many
backing:
  object: inventory
  property: sku_id
  target_object: sku
  target_property: id
status: draft
owner: null
updated: 2026-11-19
sources:
  - Earlier footwear prototype; illustrative example only.
---

# SKU → Inventory item

SKU has stock inventory item.

The inventory.sku_id field references sku.id. This defines the connection; actual records remain in the operational system.
