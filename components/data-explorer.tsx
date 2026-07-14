"use client";

import { DatabaseIcon, SearchIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { cn } from "@/lib/utils";

type ColumnMeta = {
  readonly name: string;
  readonly type: string;
  readonly nullable: boolean;
  readonly primaryKey: boolean;
};

type TableMeta = {
  readonly name: string;
  readonly rowCount: number;
  readonly columns: readonly ColumnMeta[];
};

type SchemaResponse = {
  readonly dataSnapshotDate: string;
  readonly tables: readonly TableMeta[];
};

type QueryValue = null | number | string;

type TablePreview = {
  readonly columns: readonly string[];
  readonly rows: readonly Record<string, QueryValue>[];
  readonly rowCount: number;
  readonly truncated: boolean;
};

export function DataExplorer() {
  const [schema, setSchema] = useState<SchemaResponse>();
  const [schemaError, setSchemaError] = useState<string>();
  const [selectedTable, setSelectedTable] = useState("customers");
  const [search, setSearch] = useState("");
  const [preview, setPreview] = useState<TablePreview>();
  const [previewError, setPreviewError] = useState<string>();
  const [isLoading, setIsLoading] = useState(false);
  const requestIdRef = useRef(0);

  const loadTable = useCallback(async (table: string) => {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    setIsLoading(true);
    setPreviewError(undefined);

    try {
      const response = await fetch("/api/data", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ table }),
      });
      const payload = (await response.json()) as TablePreview | { readonly error: string };
      if (!response.ok || "error" in payload) {
        throw new Error("error" in payload ? payload.error : "Could not load this table.");
      }
      if (requestIdRef.current === requestId) setPreview(payload);
    } catch (error) {
      if (requestIdRef.current === requestId) {
        setPreviewError(error instanceof Error ? error.message : "Could not load this table.");
      }
    } finally {
      if (requestIdRef.current === requestId) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadSchema() {
      try {
        const response = await fetch("/api/data", { cache: "no-store" });
        if (!response.ok) throw new Error("Could not load the database schema.");
        const payload = (await response.json()) as SchemaResponse;
        if (!cancelled) {
          setSchema(payload);
          await loadTable("customers");
        }
      } catch (error) {
        if (!cancelled) {
          setSchemaError(error instanceof Error ? error.message : "Could not load the database schema.");
        }
      }
    }

    void loadSchema();
    return () => {
      cancelled = true;
    };
  }, [loadTable]);

  const visibleTables = useMemo(() => {
    const normalized = search.trim().toLowerCase();
    if (!normalized) return schema?.tables ?? [];
    return schema?.tables.filter((table) => table.name.toLowerCase().includes(normalized)) ?? [];
  }, [schema, search]);

  const activeTable = schema?.tables.find((table) => table.name === selectedTable);

  function browseTable(table: TableMeta) {
    setSelectedTable(table.name);
    void loadTable(table.name);
  }

  return (
    <div className="grid min-h-0 flex-1 overflow-hidden bg-white lg:grid-cols-[280px_minmax(0,1fr)]">
          <aside className="flex min-h-0 flex-col border-b border-[#e8e8e8] bg-[#f7f7f7] lg:border-r lg:border-b-0">
            <div className="shrink-0 border-b border-[#e9e9e9] px-4 py-5">
              <div className="flex items-center justify-between px-1">
                <p className="text-[14px] font-medium text-[#333]">Tables</p>
                <span className="text-[12px] tabular-nums text-[#999]">{schema?.tables.length ?? "—"}</span>
              </div>
              <label className="mt-4 flex h-10 items-center gap-2.5 rounded-xl border border-[#ededed] bg-white px-3 focus-within:border-[#bdbdbd]">
                <SearchIcon className="size-3.5 shrink-0 text-[#aaa]" strokeWidth={1.8} />
                <span className="sr-only">Search tables</span>
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Find a table"
                  className="min-w-0 flex-1 bg-transparent text-[13px] text-[#333] outline-none placeholder:text-[#aaa]"
                />
              </label>
            </div>

            <nav className="max-h-56 min-h-0 flex-1 overflow-y-auto p-2.5 lg:max-h-none" aria-label="Database tables">
              {schemaError ? (
                <p className="px-2 py-3 text-xs leading-5 text-red-600">{schemaError}</p>
              ) : !schema ? (
                <div className="space-y-1.5 p-1">
                  {Array.from({ length: 8 }, (_, index) => (
                    <div key={index} className="h-10 animate-pulse rounded-lg bg-[#eeeeee]" />
                  ))}
                </div>
              ) : visibleTables.length > 0 ? (
                visibleTables.map((table) => (
                  <button
                    key={table.name}
                    type="button"
                    onClick={() => browseTable(table)}
                    className={cn(
                      "flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left transition-colors",
                      selectedTable === table.name
                        ? "bg-[#e9e9e9] font-medium text-[#171717]"
                        : "text-[#606060] hover:bg-[#eeeeee] hover:text-[#242424]",
                    )}
                  >
                    <DatabaseIcon className="size-3.5 shrink-0" strokeWidth={1.65} />
                    <span className="min-w-0 flex-1 truncate text-[12px]">{table.name}</span>
                    <span className="text-[11px] tabular-nums text-[#999]">{formatCount(table.rowCount)}</span>
                  </button>
                ))
              ) : (
                <p className="px-2 py-3 text-xs text-[#999]">No matching tables.</p>
              )}
            </nav>
          </aside>

          <section className="flex min-h-[420px] min-w-0 flex-col">
            <div className="flex min-h-20 shrink-0 items-center justify-between gap-6 border-b border-[#e9e9e9] px-5 py-4 sm:px-6">
              <div className="min-w-0">
                <h2 className="truncate text-[15px] font-medium text-[#242424]">
                  {activeTable?.name ?? "Table"}
                </h2>
                {activeTable ? (
                  <p className="mt-1 text-[12px] text-[#888]">
                    {formatCount(activeTable.rowCount)} rows · {activeTable.columns.length} columns · Updated {formatSnapshotDate(schema?.dataSnapshotDate)}
                  </p>
                ) : null}
              </div>
              {preview && activeTable && preview.rows.length < activeTable.rowCount ? (
                <p className="shrink-0 text-[11px] text-[#999]">Showing first {preview.rows.length}</p>
              ) : null}
            </div>

            {previewError ? (
              <div className="m-6 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-[12px] leading-5 text-red-700">
                {previewError}
              </div>
            ) : !preview || isLoading ? (
              <div className="flex flex-1 items-center justify-center text-[12px] text-[#aaa]">Loading table…</div>
            ) : preview.rows.length === 0 ? (
              <div className="flex flex-1 items-center justify-center text-[12px] text-[#aaa]">This table is empty.</div>
            ) : (
              <div className="min-h-0 flex-1 overflow-auto">
                <table className="w-max min-w-full border-separate border-spacing-0 text-left">
                  <thead className="sticky top-0 z-10 bg-[#f8f8f8]">
                    <tr>
                      {preview.columns.map((column) => (
                        <th
                          key={column}
                          scope="col"
                          className="border-b border-[#e9e9e9] px-5 py-3.5 text-[12px] font-medium whitespace-nowrap text-[#555]"
                        >
                          {column}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((row, rowIndex) => (
                      <tr key={rowIndex} className="hover:bg-[#fdfdfd]">
                        {preview.columns.map((column) => (
                          <td
                            key={column}
                            className="max-w-80 border-b border-[#f0f0f0] px-5 py-3.5 text-[13px] whitespace-nowrap text-[#3f3f3f]"
                          >
                            <span className={cn(row[column] === null && "text-[#bbb]")}>
                              {formatCell(row[column])}
                            </span>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
    </div>
  );
}

function formatCount(value: number): string {
  return new Intl.NumberFormat("en", { notation: value >= 1_000 ? "compact" : "standard" }).format(value);
}

function formatSnapshotDate(value: string | undefined): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${value}T00:00:00Z`),
  );
}

function formatCell(value: QueryValue | undefined): string {
  if (value === null || value === undefined) return "null";
  return typeof value === "number" ? new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(value) : value;
}
