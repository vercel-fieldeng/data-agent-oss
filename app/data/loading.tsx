import { DataExplorerSkeleton } from "@/components/data-explorer-skeleton";
import { DataWorkspaceShell } from "@/components/data-workspace-shell";

export default function Loading() {
  return (
    <DataWorkspaceShell>
      <DataExplorerSkeleton />
    </DataWorkspaceShell>
  );
}
