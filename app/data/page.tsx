import { DataExplorer } from "@/components/data-explorer";
import { DataWorkspaceShell } from "@/components/data-workspace-shell";

export default function DataPage() {
  return (
    <DataWorkspaceShell>
      <DataExplorer />
    </DataWorkspaceShell>
  );
}
