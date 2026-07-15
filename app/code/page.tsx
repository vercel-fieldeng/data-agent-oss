import type { Metadata } from "next";

import { CodeViewer } from "@/components/code-viewer";
import { loadCodeFiles } from "@/lib/code-source";

export const metadata: Metadata = {
  title: "Eve source — Data Agent",
  description: "A read-only view of the Eve source behind Data Agent.",
  robots: {
    index: false,
    follow: false,
    googleBot: {
      index: false,
      follow: false,
    },
  },
};

export default async function CodePage() {
  const files = await loadCodeFiles();

  return <CodeViewer files={files} />;
}
