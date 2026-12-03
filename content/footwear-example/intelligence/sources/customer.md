---
schema_version: 1
id: source.customer
kind: source
title: Customer
summary: Where AI finds customers.
object: customer
primary:
  tool: shopify
  reads: Customers
also:
  - tool: hubspot
    reads: Contacts
  - tool: posthog
    reads: Persons
suggested: []
status: draft
owner: null
updated: 2026-12-02
sources:
  - Illustrative example only.
---

Match Shopify customers to HubSpot contacts by email. Don't return email addresses unless asked.
