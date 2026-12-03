---
schema_version: 1
id: return-line
kind: relationship
title: returns
summary: Return returns order line.
from: return
to: order-line
cardinality: many-to-one
backing:
  object: return
  property: order_line_id
  target_object: order-line
  target_property: id
status: draft
owner: null
updated: 2026-11-19
sources:
  - Earlier footwear prototype; illustrative example only.
---

# Return → Order line

Return returns order line.

The return.order_line_id field references order-line.id. This defines the connection; actual records remain in the operational system.
