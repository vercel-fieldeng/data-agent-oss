---
description: Use for MRR, ARR, recurring-revenue trends, list-versus-contracted revenue, billing, collections, credits, or revenue bridge questions.
---

# Revenue metrics

Use this playbook when the question asks how much recurring revenue the business has, how it changed, or how recurring revenue differs from billing and cash.

## Calculation contract

1. Use `semantic_discovery` to explore the relevant recurring-revenue definitions and the subscription, contract, and plan paths. Verify the requested time grain and effective-date rules before querying.
2. Clarify the metric if the wording is ambiguous:
   - **Contracted MRR:** active subscription at the reporting date × plan monthly price × `(1 - contract discount)` using the contract term effective on that date.
   - **List MRR:** active subscription × undiscounted plan monthly price. Label it explicitly.
   - **ARR:** contracted MRR × 12; do not sum annual deal ACV and call it ARR.
   - **Gross billed:** invoice amount by `issued_at`.
   - **Net billed:** invoice amount less invoice-level credit notes.
   - **Cash collected:** payments by `paid_at`.
3. For historical snapshots, generate reporting dates and apply `started_at <= as_of` plus `canceled_at IS NULL OR canceled_at > as_of`. Never filter historical periods using current `subscriptions.status`.
4. Join exactly one effective contract term per subscription and reporting date. Check for duplicate matches before aggregating.
5. Use half-open time bounds for flows and explicit month-end dates for snapshots.

## Validation

- Confirm each subscription contributes at most once per snapshot.
- Reconcile ending MRR to a direct single-date calculation.
- Compare list MRR with contracted MRR; contracted MRR should not exceed list MRR.
- Keep invoices, credits, and payments at invoice grain until credit/payment aggregates are attached.

## Presentation

Lead with the current level and the change over the requested period. For a trend, show:

| Period | Contracted MRR | Absolute change | Percent change | Active logos |
| --- | ---: | ---: | ---: | ---: |

Then give two or three drivers by segment, region, or plan. State the snapshot date and metric definition in one sentence. If the user asks for “revenue” without specifying recurring revenue, billing, or cash, show the distinction rather than silently choosing.
