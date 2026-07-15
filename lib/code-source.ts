import "server-only";

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { codeToTokens, type BundledLanguage } from "shiki";

export type CodeToken = {
  readonly backgroundColor?: string;
  readonly color?: string;
  readonly content: string;
  readonly fontStyle?: number;
};

export type CodeFile = {
  readonly displayName: string;
  readonly language: CodeLanguage;
  readonly path: string;
  readonly source: string;
  readonly tokens: readonly (readonly CodeToken[])[];
};

type CodeLanguage = "json" | "markdown" | "typescript";

type CodeSourceDefinition = {
  readonly displayName: string;
  readonly language: CodeLanguage;
  readonly path: string;
};

const CODE_SOURCES = [
  { path: "package.json", displayName: "package.json", language: "json" },
  { path: "next.config.ts", displayName: "next.config.ts", language: "typescript" },
  { path: "agent/agent.ts", displayName: "agent.ts", language: "typescript" },
  { path: "agent/instructions.md", displayName: "instructions.md", language: "markdown" },
  { path: "agent/channels/eve.ts", displayName: "eve.ts", language: "typescript" },
  {
    path: "agent/tools/semantic_discovery.ts",
    displayName: "semantic_discovery.ts",
    language: "typescript",
  },
  { path: "agent/tools/run_sql.ts", displayName: "run_sql.ts", language: "typescript" },
  {
    path: "agent/tools/generate_report.ts",
    displayName: "generate_report.ts",
    language: "typescript",
  },
  {
    path: "agent/skills/customer_health/SKILL.md",
    displayName: "customer_health/SKILL.md",
    language: "markdown",
  },
  {
    path: "agent/skills/go_to_market/SKILL.md",
    displayName: "go_to_market/SKILL.md",
    language: "markdown",
  },
  {
    path: "agent/skills/retention_cohorts/SKILL.md",
    displayName: "retention_cohorts/SKILL.md",
    language: "markdown",
  },
  {
    path: "agent/skills/revenue_metrics/SKILL.md",
    displayName: "revenue_metrics/SKILL.md",
    language: "markdown",
  },
  {
    path: "agent/sandbox/sandbox.ts",
    displayName: "sandbox.ts",
    language: "typescript",
  },
  {
    path: "agent/sandbox/workspace/business_context.md",
    displayName: "business_context.md",
    language: "markdown",
  },
  {
    path: "agent/sandbox/workspace/samples.md",
    displayName: "samples.md",
    language: "markdown",
  },
  {
    path: "agent/sandbox/workspace/semantic_layer.md",
    displayName: "semantic_layer.md",
    language: "markdown",
  },
] as const satisfies readonly CodeSourceDefinition[];

export async function loadCodeFiles(): Promise<readonly CodeFile[]> {
  return Promise.all(CODE_SOURCES.map(loadCodeFile));
}

async function loadCodeFile(definition: CodeSourceDefinition): Promise<CodeFile> {
  // The route is statically prerendered, so these allowlisted files are needed only at build time.
  const source = await readFile(
    resolve(/* turbopackIgnore: true */ process.cwd(), definition.path),
    "utf8",
  );
  const highlighted = await codeToTokens(source, {
    lang: definition.language satisfies BundledLanguage,
    theme: "github-dark-default",
  });

  const sourceLineCount = source.split(/\r\n|\n|\r/).length;
  const tokens: CodeToken[][] = highlighted.tokens.map((line) =>
    line.map((token) => ({
      content: token.content,
      color: token.color,
      backgroundColor: token.bgColor,
      fontStyle: token.fontStyle,
    })),
  );

  while (tokens.length < sourceLineCount) tokens.push([]);

  return {
    ...definition,
    source,
    tokens,
  };
}
