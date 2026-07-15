import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";

for (const path of [".env.local", ".env.production.local", ".env"]) {
  if (existsSync(path)) loadEnvFile(path);
}

const { ensureAnalyticsDatabase } = await import("../agent/lib/database.ts");
const result = await ensureAnalyticsDatabase();

console.log(
  `Neon analytics warehouse is ready: ${result.rowCount} rows across ${result.tableCount} tables (${result.version}).`,
);
