import { defineEval } from "eve/evals";
import { includes } from "eve/evals/expect";

export default defineEval({
  description: "Data Agent uses the customer-health method and semantic discovery for a churn-signal analysis.",
  async test(t) {
    await t.send(
      "What are the strongest signals of churn across adoption, seats, support, and NPS? Use a leakage-safe observation window.",
    );

    t.succeeded();
    t.calledTool("semantic_discovery");
    t.loadedSkill("customer_health");
    t.calledTool("run_sql");
    t.noFailedActions();
    t.check(t.reply, includes(/churn|retained|retention/i));
  },
});
