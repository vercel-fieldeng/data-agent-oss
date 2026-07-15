import { performance } from "node:perf_hooks";
import { defineTool } from "eve/tools";
import { z } from "zod";

import { DATA_SNAPSHOT_DATE, runReadOnlyQuery } from "../lib/database";

export default defineTool({
  description:
    "Run one read-only PostgreSQL query against Data Agent's 20-table synthetic SaaS analytics database in Neon. " +
    "Use explicit date filters and select only the columns needed. Returns at most 250 rows. " +
    "feature_usage_daily has no customer_id; join feature_usage_daily.workspace_id to workspaces.id and use workspaces.customer_id.",
  inputSchema: z.object({
    sql: z.string().min(1).describe("A single read-only PostgreSQL SELECT, WITH, or EXPLAIN SELECT statement."),
  }),
  async execute({ sql }) {
    const startedAt = performance.now();
    try {
      const result = await runReadOnlyQuery(sql);

      return {
        ok: true as const,
        ...result,
        dataSnapshotDate: DATA_SNAPSHOT_DATE,
        durationMs: Math.round((performance.now() - startedAt) * 10) / 10,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : "The query could not be executed.";
      return {
        ok: false as const,
        error: message,
        hint: queryErrorHint(sql, message),
        dataSnapshotDate: DATA_SNAPSHOT_DATE,
        durationMs: Math.round((performance.now() - startedAt) * 10) / 10,
      };
    }
  },
  toModelOutput(output) {
    return {
      type: "json",
      value: output,
    };
  },
});

function queryErrorHint(sql: string, message: string): string {
  if (/feature_usage_daily/i.test(sql) && /customer_id/i.test(message)) {
    return "feature_usage_daily has no customer_id. Join feature_usage_daily.workspace_id = workspaces.id, then select or group by workspaces.customer_id.";
  }
  if (/no such column|column .* does not exist/i.test(message)) {
    return "A referenced column does not exist. Use only the columns and join keys returned by semantic_discovery, correct the SQL, and retry once.";
  }
  return "Correct the SQL using the verified schema and retry once before continuing the analysis.";
}
