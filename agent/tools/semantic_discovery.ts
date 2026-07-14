import { defineTool } from "eve/tools";
import { bash } from "eve/tools/defaults";

export default defineTool({
  ...bash,
  description:
    "Explore Data Agent's business context, semantic layer, examples, and seeded database workspace with Bash. " +
    "Use any useful read-only shell command and call this tool as many times as needed to discover relevant files, " +
    "metric definitions, table grains, columns, joins, time semantics, and data traps before writing SQL. " +
    "The workspace includes compass.db, semantic_layer.md, business_context.md, and samples.md. " +
    "Prefer focused commands such as ls, find, grep, sed, awk, head, tail, and wc. Do not modify workspace files.",
});
