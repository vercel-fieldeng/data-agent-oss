import { defineAgent } from "eve";

export default defineAgent({
  model: "minimax/minimax-m3",
  modelContextWindowTokens: 1_000_000,
  reasoning: "medium",
  limits: {
    maxInputTokensPerSession: false,
    maxOutputTokensPerSession: false,
  },
});
