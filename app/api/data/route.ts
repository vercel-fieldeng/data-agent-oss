import { DATA_SNAPSHOT_DATE, getDatabase, runReadOnlyQuery } from "@/agent/lib/database";

export const runtime = "nodejs";

type TableRecord = { readonly name: string };
type CountRecord = { readonly count: number };
type ColumnRecord = {
  readonly name: string;
  readonly type: string;
  readonly notnull: number;
  readonly pk: number;
};

export async function GET() {
  const database = getDatabase();
  const tableRecords = database
    .prepare(
      `SELECT name
       FROM sqlite_master
       WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
       ORDER BY name`,
    )
    .all() as unknown as readonly TableRecord[];

  const tables = tableRecords.map(({ name }) => {
    const identifier = quoteIdentifier(name);
    const count = database.prepare(`SELECT COUNT(*) AS count FROM ${identifier}`).get() as
      | CountRecord
      | undefined;
    const columnRecords = database.prepare(`PRAGMA table_info(${identifier})`).all() as unknown as
      readonly ColumnRecord[];

    return {
      name,
      rowCount: count?.count ?? 0,
      columns: columnRecords.map((column) => ({
        name: column.name,
        type: column.type,
        nullable: column.notnull === 0,
        primaryKey: column.pk > 0,
      })),
    };
  });

  return Response.json({ dataSnapshotDate: DATA_SNAPSHOT_DATE, tables });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { readonly table?: unknown };
    if (typeof body.table !== "string") {
      return Response.json({ error: "Choose a table to preview." }, { status: 400 });
    }

    const database = getDatabase();
    const table = database
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
      .get(body.table) as TableRecord | undefined;
    if (!table) {
      return Response.json({ error: "That table does not exist." }, { status: 404 });
    }

    const startedAt = performance.now();
    const result = await runReadOnlyQuery(`SELECT * FROM ${quoteIdentifier(table.name)}`, 100);
    return Response.json({
      ...result,
      dataSnapshotDate: DATA_SNAPSHOT_DATE,
      durationMs: Math.round((performance.now() - startedAt) * 10) / 10,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "The query could not be executed.";
    return Response.json({ error: message }, { status: 400 });
  }
}

function quoteIdentifier(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}
