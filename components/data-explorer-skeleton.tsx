const SKELETON_COLUMNS = ["w-12", "w-24", "w-20", "w-24", "w-20"] as const;

export function DataExplorerSkeleton() {
  return (
    <div
      className="grid min-h-0 flex-1 overflow-hidden bg-white lg:grid-cols-[280px_minmax(0,1fr)]"
      role="status"
      aria-label="Loading data explorer"
    >
      <span className="sr-only">Loading data explorer</span>

      <aside
        className="flex min-h-0 flex-col border-b border-[#e8e8e8] bg-[#f7f7f7] lg:border-r lg:border-b-0"
        aria-hidden="true"
      >
        <div className="shrink-0 border-b border-[#e9e9e9] px-4 py-5">
          <div className="flex items-center justify-between px-1">
            <div className="h-4 w-12 animate-pulse rounded-full bg-[#e7e7e7]" />
            <div className="h-3 w-5 animate-pulse rounded-full bg-[#e7e7e7]" />
          </div>
          <div className="mt-4 h-10 animate-pulse rounded-xl border border-[#ededed] bg-white" />
        </div>

        <div className="max-h-56 min-h-0 flex-1 space-y-1 p-2.5 lg:max-h-none">
          {Array.from({ length: 12 }, (_, index) => (
            <div key={index} className="flex h-9 items-center gap-2.5 rounded-lg px-3">
              <div className="size-3.5 animate-pulse rounded bg-[#e3e3e3]" />
              <div
                className={`h-3 animate-pulse rounded-full bg-[#e3e3e3] ${
                  index % 3 === 0 ? "w-28" : index % 3 === 1 ? "w-20" : "w-24"
                }`}
              />
              <div className="ml-auto h-3 w-7 animate-pulse rounded-full bg-[#e3e3e3]" />
            </div>
          ))}
        </div>
      </aside>

      <section className="flex min-h-[420px] min-w-0 flex-col" aria-hidden="true">
        <div className="flex min-h-20 shrink-0 flex-col justify-center gap-2 border-b border-[#e9e9e9] px-5 py-4 sm:px-6">
          <div className="h-4 w-24 animate-pulse rounded-full bg-[#e7e7e7]" />
          <div className="h-3 w-52 animate-pulse rounded-full bg-[#eeeeee]" />
        </div>

        <div className="min-h-0 flex-1 overflow-hidden">
          <table className="w-max min-w-full border-separate border-spacing-0 text-left">
            <thead className="bg-[#f8f8f8]">
              <tr>
                {SKELETON_COLUMNS.map((width, index) => (
                  <th key={index} className="border-b border-[#e9e9e9] px-5 py-[18px]">
                    <div className={`h-3 animate-pulse rounded-full bg-[#e3e3e3] ${width}`} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: 10 }, (_, rowIndex) => (
                <tr key={rowIndex}>
                  {SKELETON_COLUMNS.map((_, columnIndex) => (
                    <td key={columnIndex} className="border-b border-[#f0f0f0] px-5 py-[18px]">
                      <div
                        className={`h-3 animate-pulse rounded-full bg-[#eeeeee] ${
                          columnIndex % 3 === 0
                            ? "w-16"
                            : columnIndex % 3 === 1
                              ? "w-28"
                              : "w-20"
                        }`}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
