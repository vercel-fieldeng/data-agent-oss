---
description: Use for churn signals, customer health, adoption, seat activation, feature breadth, support burden, NPS, risk scoring, or relationships between behavior and later outcomes.
---

# Customer health and churn signals

Use this playbook for diagnostic questions that combine product use, seats, support, sentiment, and a later customer outcome.

## Analysis design

1. Use `semantic_discovery` to explore the customer-level paths across workspaces, members, feature usage, tickets, NPS, subscriptions, and churn. Remember that `feature_usage_daily` has no `customer_id`; its customer key comes through `workspaces.customer_id`.
   This playbook already includes the later churn outcome; do not also load `retention_cohorts` for a predictor or leading-indicator question.
2. Choose an **observation date** and compute every signal only from information available on or before it.
3. Define an outcome window after the observation date, such as churn in the following 90 days. For active comparison customers, choose the same calendar observation dates.
4. Build one row per customer before comparing outcomes. Useful features include:
   - 30/60/90-day sampled usage volume and change;
   - distinct features used, adopted core-feature share, and events per adopted feature;
   - active or activated workspace members ÷ seats on the effective contract;
   - tickets per 10 active seats, urgent-ticket share, unresolved-ticket share, and median resolution time;
   - latest NPS before observation and detractor status.
5. Never use churn reason, future `canceled_at`, events after observation, or the final snapshot member state when pretending to model a historical date.

## Comparison

- Show the signal level for later-churned versus retained customers.
- Prefer normalized rates and changes over raw counts so Enterprise accounts do not dominate.
- Include group sizes, missingness, absolute difference, and a simple relative ratio when the denominator is stable.
- Describe association, not causation. This synthetic seed deliberately contains patterns, but the query still has to demonstrate them.

## Validation

- Confirm one row per customer in the modeling frame.
- Check that signal windows end before outcome windows begin.
- Report NPS response coverage and feature-usage coverage.
- Re-run the strongest signal with a segment split to check whether customer size explains it.

## Presentation

Lead with a ranked table:

| Signal | Later churn | Retained | Difference | Coverage |
| --- | ---: | ---: | ---: | ---: |

Then explain the top two or three signals in plain language, the observation/outcome windows, and the most important leakage or coverage caveat. Avoid a decorative composite score unless the user explicitly asks for one.
