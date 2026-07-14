# Data Agent semantic layer

## Global conventions

- Dates and timestamps are ISO-8601 UTC text. Use half-open periods for flows and explicit as-of dates for snapshots.
- `customers.id` is the canonical account key.
- Pre-aggregate each fact to the requested entity and time grain before joining facts.
- The live `compass.db` schema is authoritative for physical columns and foreign keys.

### customers
- Grain: one customer/account/logo. Primary key: `id`.
- Business use: segment, region, and account signup cohort.
- Time: `signed_up_at` is account creation, not paid conversion.
- Trap: joining multiple child facts directly causes fan-out.

### customer_contacts
- Grain: one CRM contact attached through `customer_id -> customers.id`.
- Business use: buyer, admin, and champion coverage.
- Sensitive: name, email, and title. Contacts are not licensed product users.

### workspaces
- Grain: one product workspace; a customer can own several.
- Join: `customer_id -> customers.id`; parent of members and feature usage.
- Time/state: `created_at`; current `status` is active or archived.
- Trap: workspace IDs and customer IDs are not interchangeable.

### workspace_members
- Grain: one member/seat record in a workspace.
- Join: `workspace_id -> workspaces.id -> workspaces.customer_id`.
- Measures: deployed seats are all rows; activated excludes invited; active uses `status = 'active'`.
- Trap: `last_active_at` is a current snapshot and cannot reconstruct historical weekly actives.

### plans
- Grain: one commercial plan. Primary key: `id`.
- Join: `subscriptions.plan_id -> plans.id`.
- Measures: `monthly_price` is list price; `tier` orders plans.
- Trap: list price is not contracted MRR when a contract discount exists.

### product_features
- Grain: one named feature. Primary key: `id`.
- Join: `feature_usage_daily.feature_id -> product_features.id`.
- Time: `launched_at`; pre-launch zero usage means unavailable, not failed adoption.

### subscriptions
- Grain: one subscription with `customer_id` and `plan_id`.
- Historical state at d: `started_at <= d` and (`canceled_at` is null or `canceled_at > d`).
- Parent of contracts, invoices, and churn events.
- Trap: current `status` cannot reconstruct historical MRR or logo counts.

### contracts
- Grain: one effective contract term; renewals create sequential rows.
- Joins: `subscription_id -> subscriptions.id`; redundant `customer_id` must agree.
- Effective at d: `contract_start <= d AND contract_end >= d`.
- Measures: seats, billing period, and discount percent.

### invoices
- Grain: one issued invoice for a subscription billing period.
- Join: `subscription_id -> subscriptions.id`; parent of payments and credit notes.
- Time: `issued_at` for billing and `due_at` for aging.
- Trap: invoice amount is billing, not recurring revenue or cash.

### credit_notes
- Grain: one credit adjustment against an invoice.
- Join: `invoice_id -> invoices.id`; aggregate per invoice before joining.
- Measure: amount reduces billed revenue and receivables.

### payments
- Grain: one successful payment against an invoice.
- Join: `invoice_id -> invoices.id -> subscriptions.customer_id`.
- Time: `paid_at`; amount is collected cash.
- Trap: missing payment means unpaid in this seed.

### support_tickets
- Grain: one support case attached by `customer_id`.
- Time: `opened_at`; null `closed_at` means open at the snapshot.
- Measures: volume, priority mix, backlog, and resolution hours.
- Trap: closed-ticket averages alone hide unresolved burden.

### usage_events
- Grain: one sampled customer-level product event.
- Join/time: `customer_id -> customers.id`; `occurred_at` is event time.
- Business use: activity trends and event mix, not exact active-user counts.

### feature_usage_daily
- Grain: one workspace-feature-day aggregate.
- Joins: `workspace_id -> workspaces.id -> workspaces.customer_id`; `feature_id -> product_features.id`.
- Time: `usage_date`; `event_count` is additive and `active_members` is non-additive.
- Trap: this table has no `customer_id`; roll up through `workspaces` before joining other facts.

### deals
- Grain: one sales opportunity with `customer_id` and `rep_id`.
- Time: `closed_at`; null means open pipeline.
- Measures: `amount` is annual contract value, not MRR.
- Formula: win rate is won divided by won plus lost; exclude open deals.

### employees
- Grain: one employee. Join: `deals.rep_id -> employees.id`.
- Business use: sales role and team analysis.
- Sensitive: employee names should only be included when the user explicitly asks; not every employee is a quota carrier.

### marketing_campaigns
- Grain: one campaign with a single stored spend amount.
- Time: `started_at` is launch, not conversion time.
- Trap: do not repeat spend after joining touches.

### campaign_touches
- Grain: one customer-campaign touch.
- Joins: `campaign_id -> marketing_campaigns.id`; `customer_id -> customers.id -> deals.customer_id`.
- Time: `touched_at`.
- Trap: select or weight eligible touches per deal before aggregating value.

### nps_responses
- Grain: one customer response at `response_date`.
- Join: `customer_id -> customers.id`.
- Formula: promoter 9-10, passive 7-8, detractor 0-6.
- Trap: use the latest response before an observation date for account health.

### churn_events
- Grain: one recorded churn outcome per canceled subscription.
- Join: `subscription_id -> subscriptions.id -> subscriptions.customer_id`.
- Time: `occurred_at` should align with `subscriptions.canceled_at`.
- Trap: churn reason is outcome data and must never be used as a pre-churn predictor.

## Canonical metrics

- Contracted MRR: sum effective `plans.monthly_price * (1 - contracts.discount_percent / 100)` for subscriptions active at the snapshot date.
- Logo churn: beginning active subscriptions canceling during the period divided by beginning active subscriptions.
- Seat activation: customer-level activated or active workspace members divided by seats on the effective contract.
- Customer health: pre-outcome usage, feature breadth/depth, seat activation, support burden, and latest prior NPS compared across later-churned and retained customers.
- Campaign pipeline-to-spend: explicitly attributed won deal ACV divided by campaign spend; do not call it financial ROI.
