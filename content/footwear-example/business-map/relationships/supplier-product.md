---
schema_version: 1
id: supplier-product
kind: relationship
title: supplies
summary: Supplier supplies product style.
from: supplier
to: product
cardinality: one-to-many
backing:
  object: product
  property: supplier_id
  target_object: supplier
  target_property: id
status: draft
owner: null
updated: 2026-11-19
sources:
  - Earlier footwear prototype; illustrative example only.
---

# Supplier → Product style

Supplier supplies product style.

The product.supplier_id field references supplier.id. This defines the connection; actual records remain in the operational system.
