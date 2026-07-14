---
description: Use for customer or revenue churn, retention, GRR, NRR, survival, renewal, and signup or revenue cohort questions.
---

# Retention and cohorts

Use this playbook for outcome measurement: who stayed, who left, and how retention differs by cohort.

## Calculation contract

1. Use `semantic_discovery` to identify the subscription population, effective contract term, cohort anchor, and outcome window from the available business and semantic context.
2. Define the denominator before querying:
   - **Logo churn rate:** logos active immediately before period start that cancel during the period ÷ logos active immediately before period start.
   - **Logo retention:** ending survivors from the beginning population ÷ beginning population.
   - **Gross revenue retention:** `(beginning contracted MRR - churned MRR - contraction MRR) / beginning contracted MRR`.
   - **Net revenue retention:** `(beginning MRR - churn - contraction + expansion) / beginning MRR`.
3. The demo has no plan-change history. It can measure cancellation loss, but it cannot reliably separate expansion and contraction. Do not label cancellation-only retention as full NRR.
4. For signup cohorts, anchor on `customers.signed_up_at` only when the question is about account acquisition. For paid cohorts, anchor on `subscriptions.started_at`.
5. Keep cohort membership fixed. Do not add later signups to an earlier cohort denominator.

## Validation

- Reconcile churn-event counts with subscription cancellations in the same period.
- Confirm retention never exceeds 100% unless the metric explicitly includes expansion.
- Show cohort sizes; suppress or flag unstable conclusions from tiny cohorts.
- Ensure every outcome date is after its cohort start.

## Presentation

For a single period, lead with beginning logos/MRR, churned logos/MRR, and the resulting rate. For cohorts, use a matrix with cohort month as rows and months-since-start as columns. Include the cohort size beside each row and call out only differences that have meaningful sample sizes.
