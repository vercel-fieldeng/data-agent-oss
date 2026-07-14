import { defineEval } from "eve/evals";
import { includes } from "eve/evals/expect";

export default defineEval({
  description: "Compass applies an explicit attribution rule to campaign efficiency analysis.",
  async test(t) {
    await t.send(
      "Using last-touch attribution, which marketing campaigns generated the most won ACV per dollar of spend?",
    );

    t.succeeded();
    t.calledTool("semantic_discovery");
    t.loadedSkill("go_to_market");
    t.calledTool("run_sql");
    t.noFailedActions();
    t.check(t.reply, includes(/last.touch|attribution|ACV/i));
  },
});
