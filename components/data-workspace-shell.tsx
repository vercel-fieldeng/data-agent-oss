import { WorkspaceSwitcher } from "@/components/workspace-switcher";

export function DataWorkspaceShell({ children }: { readonly children: React.ReactNode }) {
  return (
    <main className="flex h-svh w-full overflow-hidden bg-[#f7f7f7] text-[#242424]">
      <section className="flex min-w-0 flex-1 flex-col bg-white">
        <header className="flex h-14 shrink-0 items-center justify-center border-b border-[#eeeeee] bg-white px-16">
          <WorkspaceSwitcher active="data" />
        </header>
        {children}
      </section>
    </main>
  );
}
