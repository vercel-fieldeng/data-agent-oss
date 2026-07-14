---
description: Use for pipeline, win rate, sales cycle, ACV, campaign ROI, marketing attribution, funnel conversion, or sales-rep performance questions.
---

# Go-to-market efficiency

Use this playbook for sales and marketing performance questions.

## Calculation contract

1. Use `semantic_discovery` to inspect the deal grain, eligible campaign touches, campaign spend grain, outcome timestamp, and any sensitive employee path relevant to the question.
2. Keep commercial units distinct:
   - `deals.amount` is ACV;
   - contracted MRR comes from subscriptions/contracts/plans;
   - campaign `spend` is stored once per campaign.
3. **Win rate:** won deals ÷ (won + lost deals). Exclude open pipeline.
4. **Sales cycle:** `closed_at - customers.signed_up_at` is only a demo proxy because no deal-created timestamp exists. Label that limitation.
5. For campaign ROI, choose one attribution rule before joining:
   - first touch;
   - last eligible touch before deal close;
   - equal-share multi-touch.
6. Assign or weight each deal once, aggregate attributed won ACV by campaign, then join the single campaign spend row.
7. **Pipeline-to-spend ratio:** attributed won ACV ÷ campaign spend. Do not call it financial ROI because gross margin and realized revenue are unavailable.

## Validation

- Reconcile attributed deal value to the eligible deal total under the selected attribution rule.
- Confirm spend appears once per campaign.
- Show won/lost counts beside win rates and attributed deal counts beside ROI ratios.
- Use employee names only when explicitly requested; aggregate by team when names are unnecessary.

## Presentation

For campaign questions, show campaign, channel, spend, attributed won ACV, won deals, and ACV/spend ratio. State the attribution rule directly above the table. For funnels, show stage counts and conversion percentages with a single shared cohort definition.
