import { defineEval } from "eve/evals";
import { includes } from "eve/evals/expect";

export default defineEval({
  description: "Compass discovers the schema, queries verified MRR, and builds a private report.",
  async test(t) {
    await t.send(
      "What is our MRR trend for January through June 2026? Follow the Compass workflow and build a private report.",
    );

    t.succeeded();
    t.calledTool("semantic_discovery");
    t.loadedSkill("revenue_metrics");
    t.calledTool("run_sql");
    t.calledTool("generate_report");
    t.noFailedActions();
    t.check(t.reply, includes(/MRR|monthly recurring revenue/i));
  },
});
