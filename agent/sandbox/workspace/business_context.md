# Data Agent business context

- Synthetic B2B SaaS data is complete through 2026-06-30.
- A customer, account, and logo all mean one row in `customers`.
- Contracted MRR is not stored. Reconstruct it from the subscription active at an as-of date, the effective contract term, plan monthly price, and contract discount.
- Invoices are billing flows and payments are cash flows; neither is MRR.
- Historical subscription state comes from `started_at` and `canceled_at`, never the current `status` alone.
- Product adoption rolls workspace activity up to the customer. `feature_usage_daily` has no `customer_id`.
- Customer-health analysis must put observation windows before outcome windows and exclude churn reasons or future cancellation data from predictors.
- Campaign efficiency requires an explicit attribution rule and must assign each deal once before campaign spend is joined.
- Person-level fields in `customer_contacts` and `employees` are sensitive. Prefer aggregates unless names are explicitly required and approved.
- Aggregate every fact table to the requested customer/time grain before joining it to another fact table.
