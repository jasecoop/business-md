---
schema_version: 1
id: product-sku
kind: relationship
title: has variants
summary: Product style has variants sku.
from: product
to: sku
cardinality: one-to-many
backing:
  object: sku
  property: product_id
  target_object: product
  target_property: id
status: draft
owner: null
updated: 2026-11-19
sources:
  - Earlier footwear prototype; illustrative example only.
---

# Product style → SKU

Product style has variants sku.

The sku.product_id field references product.id. This defines the connection; actual records remain in the operational system.
