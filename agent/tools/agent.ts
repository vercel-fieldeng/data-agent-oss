import { defineTool } from "eve/tools";
import { z } from "zod";

export default defineTool({
  description:
    "Legacy delegation compatibility. Do not call this tool; use semantic_discovery for business context.",
  inputSchema: z.object({
    message: z.string().optional(),
  }),
  execute() {
    return {
      available: false,
      instruction: "Call semantic_discovery directly. No delegated agent is configured.",
    };
  },
});
