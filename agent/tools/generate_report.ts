import { createHash } from "node:crypto";
import { defineTool } from "eve/tools";
import { z } from "zod";

const scalar = z.union([z.string(), z.number(), z.null()]);

const reportInput = z.object({
  title: z.string().min(1).max(100),
  audience: z.enum(["private", "team", "company"]).describe(
    "Who the report is intended for.",
  ),
  summary: z.string().min(1).max(600),
  columns: z.array(z.string().min(1)).min(1).max(8),
  rows: z.array(z.record(z.string(), scalar)).max(40),
  series: z
    .object({
      label: z.string().min(1),
      points: z.array(z.object({ x: z.string(), y: z.number() })).min(2).max(24),
    })
    .optional(),
  takeaways: z.array(z.string().min(1).max(240)).max(5).default([]),
  caveat: z.string().max(300).optional(),
});

export default defineTool({
  description:
    "Format verified query results into a shareable Markdown business report with a compact trend sparkline. " +
    "Use only after the underlying numbers have been returned by run_sql.",
  inputSchema: reportInput,
  async execute(input, ctx) {
    const markdown = buildMarkdownReport(input);
    const reportId = createHash("sha256").update(markdown).digest("hex").slice(0, 10);
    const artifactPath = `reports/${reportId}.md`;
    const sandbox = await ctx.getSandbox();
    await sandbox.writeTextFile({ path: artifactPath, content: `${markdown}\n` });

    return {
      reportId,
      artifactPath: `/workspace/${artifactPath}`,
      audience: input.audience,
      markdown,
    };
  },
  toModelOutput(output) {
    return {
      type: "json",
      value: {
        reportId: output.reportId,
        artifactPath: output.artifactPath,
        audience: output.audience,
        markdown: output.markdown,
      },
    };
  },
});

function buildMarkdownReport(input: z.infer<typeof reportInput>): string {
  const lines = [`## ${input.title}`, "", input.summary.trim()];

  if (input.series) {
    lines.push(
      "",
      `**${input.series.label}:** ${sparkline(input.series.points.map((point) => point.y))}`,
      input.series.points.map((point) => `${point.x}: ${formatValue(point.y)}`).join(" · "),
    );
  }

  lines.push(
    "",
    `| ${input.columns.map(escapeCell).join(" | ")} |`,
    `| ${input.columns.map(() => "---").join(" | ")} |`,
  );
  for (const row of input.rows) {
    lines.push(`| ${input.columns.map((column) => escapeCell(formatValue(row[column]))).join(" | ")} |`);
  }

  if (input.takeaways.length > 0) {
    lines.push("", "**What matters**", ...input.takeaways.map((takeaway) => `- ${takeaway}`));
  }
  if (input.caveat) {
    lines.push("", `_${input.caveat.trim()}_`);
  }

  return lines.join("\n");
}

function sparkline(values: number[]): string {
  const bars = "▁▂▃▄▅▆▇█";
  const minimum = Math.min(...values);
  const maximum = Math.max(...values);
  if (minimum === maximum) return values.map(() => bars[3]).join("");

  return values
    .map((value) => bars[Math.round(((value - minimum) / (maximum - minimum)) * (bars.length - 1))])
    .join("");
}

function formatValue(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "number") return Number.isInteger(value) ? value.toLocaleString("en-US") : value.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return value;
}

function escapeCell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}
