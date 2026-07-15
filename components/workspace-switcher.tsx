import Link from "next/link";

import { cn } from "@/lib/utils";

type Workspace = "chat" | "data";

export function WorkspaceSwitcher({ active }: { readonly active: Workspace }) {
  return (
    <nav
      className="flex items-center rounded-lg border border-[#e8e8e8] bg-white p-1"
      aria-label="Workspace"
    >
      {([
        { href: "/", label: "Chat", workspace: "chat" },
        { href: "/data", label: "Data", workspace: "data" },
      ] as const).map((item) => (
        <Link
          key={item.workspace}
          href={item.href}
          aria-current={active === item.workspace ? "page" : undefined}
          className={cn(
            "min-w-16 rounded-md px-3 py-1.5 text-center text-[14px] font-medium transition-colors",
            active === item.workspace
              ? "bg-[#242424] text-white"
              : "text-[#777] hover:text-[#242424]",
          )}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
