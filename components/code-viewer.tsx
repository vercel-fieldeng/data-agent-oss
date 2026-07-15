"use client";

import {
  ArrowLeftIcon,
  BracesIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ClipboardIcon,
  Code2Icon,
  FileCode2Icon,
  FileJson2Icon,
  FileTextIcon,
  FolderIcon,
  FolderOpenIcon,
  MenuIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  WorkflowIcon,
  XIcon,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { RequestLifecycle } from "@/components/request-lifecycle";
import type { CodeFile, CodeToken } from "@/lib/code-source";
import { cn } from "@/lib/utils";

const DEFAULT_FILE_PATH = "agent/agent.ts";

type LineSelection = {
  readonly anchor: number;
  readonly end: number;
  readonly focus: number;
  readonly path: string;
  readonly start: number;
};

type CodeView = "lifecycle" | "source";

type TreeDirectory = {
  readonly children: readonly TreeNode[];
  readonly name: string;
  readonly path: string;
  readonly type: "directory";
};

type TreeFile = {
  readonly file: CodeFile;
  readonly name: string;
  readonly type: "file";
};

type TreeNode = TreeDirectory | TreeFile;

type MutableDirectory = {
  children: Map<string, MutableDirectory | TreeFile>;
  name: string;
  path: string;
};

export function CodeViewer({ files }: { readonly files: readonly CodeFile[] }) {
  const fileByPath = useMemo(
    () => new Map(files.map((file) => [file.path, file])),
    [files],
  );
  const tree = useMemo(() => buildTree(files), [files]);
  const defaultPath = fileByPath.has(DEFAULT_FILE_PATH)
    ? DEFAULT_FILE_PATH
    : files[0]?.path;

  const [activePath, setActivePath] = useState(defaultPath);
  const [view, setView] = useState<CodeView>("source");
  const [openTabs, setOpenTabs] = useState<readonly string[]>(
    defaultPath ? [defaultPath] : [],
  );
  const [selection, setSelection] = useState<LineSelection>();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileTreeOpen, setMobileTreeOpen] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle");
  const [expandedPaths, setExpandedPaths] = useState<ReadonlySet<string>>(
    () => new Set(listDirectoryPaths(tree)),
  );
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activeFile = (activePath && fileByPath.get(activePath)) || files[0];

  const applyLocation = useCallback(() => {
    if (!defaultPath) return;

    const params = new URLSearchParams(window.location.search);
    const nextView = params.get("view") === "lifecycle" ? "lifecycle" : "source";
    setView(nextView);
    setMobileTreeOpen(false);
    if (nextView === "lifecycle") return;

    const requestedPath = params.get("file");
    const path = requestedPath && fileByPath.has(requestedPath)
      ? requestedPath
      : defaultPath;
    const file = fileByPath.get(path);
    if (!file) return;

    const nextSelection = parseLineHash(window.location.hash, path, file.tokens.length);
    setActivePath(path);
    setOpenTabs((current) => current.includes(path) ? current : [...current, path]);
    setSelection(nextSelection);
  }, [defaultPath, fileByPath]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(applyLocation);
    window.addEventListener("hashchange", applyLocation);
    window.addEventListener("popstate", applyLocation);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", applyLocation);
      window.removeEventListener("popstate", applyLocation);
    };
  }, [applyLocation]);

  useEffect(() => {
    if (!selection || selection.path !== activePath) return;

    const frame = window.requestAnimationFrame(() => {
      document.getElementById(`code-line-${selection.focus}`)?.scrollIntoView({
        block: "center",
        inline: "nearest",
      });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [activePath, selection]);

  useEffect(() => () => {
    if (copyTimer.current) clearTimeout(copyTimer.current);
  }, []);

  if (!activeFile || !defaultPath) return null;

  function openFile(path: string) {
    if (!fileByPath.has(path)) return;

    setOpenTabs((current) => current.includes(path) ? current : [...current, path]);
    setMobileTreeOpen(false);
    if (path === activePath) return;

    setActivePath(path);
    setSelection(undefined);
    replaceLocation(path);
  }

  function selectView(nextView: CodeView) {
    setView(nextView);
    setMobileTreeOpen(false);

    const url = new URL(window.location.href);
    if (nextView === "lifecycle") {
      url.searchParams.set("view", "lifecycle");
      url.searchParams.delete("file");
      url.hash = "";
    } else {
      url.searchParams.delete("view");
      url.searchParams.set("file", activePath);
      const selected = selection?.path === activePath ? selection : undefined;
      url.hash = selected
        ? selected.start === selected.end
          ? `L${selected.start}`
          : `L${selected.start}-L${selected.end}`
        : "";
    }
    window.history.replaceState(null, "", url);
  }

  function closeTab(path: string) {
    if (openTabs.length <= 1) return;

    const closingIndex = openTabs.indexOf(path);
    const remaining = openTabs.filter((tabPath) => tabPath !== path);
    setOpenTabs(remaining);

    if (path !== activePath) return;

    const nextPath = remaining[Math.min(closingIndex, remaining.length - 1)] ?? defaultPath;
    setActivePath(nextPath);
    setSelection(undefined);
    replaceLocation(nextPath);
  }

  function selectLine(line: number, extend: boolean) {
    const anchor = extend && selection?.path === activePath ? selection.anchor : line;
    const nextSelection: LineSelection = {
      path: activePath,
      anchor,
      focus: line,
      start: Math.min(anchor, line),
      end: Math.max(anchor, line),
    };
    setSelection(nextSelection);
    replaceLocation(activePath, nextSelection);
  }

  async function copyCode() {
    const selected = selection?.path === activePath ? selection : undefined;
    const text = selected
      ? sliceLineRange(activeFile.source, selected.start, selected.end)
      : activeFile.source;

    try {
      await navigator.clipboard.writeText(text);
      setCopyState("copied");
    } catch {
      setCopyState("error");
    }

    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopyState("idle"), 1800);
  }

  function toggleDirectory(path: string) {
    setExpandedPaths((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  const treeContent = (
    <FileTree
      activePath={activePath}
      expandedPaths={expandedPaths}
      nodes={tree}
      onOpenFile={openFile}
      onToggleDirectory={toggleDirectory}
    />
  );

  return (
    <main className="flex h-svh min-h-0 w-full flex-col overflow-hidden bg-[#0d1117] text-[#e6edf3]">
      <header className="flex h-12 shrink-0 items-center border-b border-[#30363d] bg-[#010409] px-2 md:px-3">
        {view === "source" ? (
          <>
            <button
              type="button"
              aria-label="Open file explorer"
              className="mr-1 flex size-9 items-center justify-center rounded-md text-[#8b949e] hover:bg-[#21262d] hover:text-[#f0f6fc] md:hidden"
              onClick={() => setMobileTreeOpen(true)}
            >
              <MenuIcon className="size-[18px]" />
            </button>
            <button
              type="button"
              aria-label={sidebarCollapsed ? "Show file explorer" : "Hide file explorer"}
              className="mr-1 hidden size-9 items-center justify-center rounded-md text-[#8b949e] hover:bg-[#21262d] hover:text-[#f0f6fc] md:flex"
              onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
            >
              {sidebarCollapsed ? (
                <PanelLeftOpenIcon className="size-[18px]" />
              ) : (
                <PanelLeftCloseIcon className="size-[18px]" />
              )}
            </button>
          </>
        ) : null}

        <div className="flex min-w-0 items-center gap-1.5">
          <Link
            href="/"
            aria-label="Back to Data Agent"
            title="Back to Data Agent"
            className="group flex shrink-0 items-center gap-2 rounded-md px-1.5 py-1 text-[#f0f6fc] hover:bg-[#21262d]"
          >
            <ArrowLeftIcon className="size-3.5 text-[#6e7681] transition-colors group-hover:text-[#f0f6fc]" />
            <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-[#f0f6fc] text-[#0d1117]">
              <BracesIcon className="size-3.5" strokeWidth={2.2} />
            </span>
            <span className="hidden text-[13px] font-semibold tracking-[-0.01em] sm:inline">
              Data Agent
            </span>
          </Link>

          <div className="ml-1 flex h-8 shrink-0 items-center rounded-md border border-[#30363d] bg-[#0d1117] p-0.5" role="tablist" aria-label="Code presentation view">
            <button
              type="button"
              role="tab"
              aria-label="Source"
              aria-selected={view === "source"}
              className={cn(
                "flex h-6 items-center gap-1.5 rounded px-2 text-[11px] font-medium transition-colors",
                view === "source"
                  ? "bg-[#30363d] text-[#f0f6fc]"
                  : "text-[#8b949e] hover:bg-[#21262d] hover:text-[#c9d1d9]",
              )}
              onClick={() => selectView("source")}
            >
              <Code2Icon className="size-3.5" />
              <span className="hidden lg:inline">Source</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-label="Lifecycle"
              aria-selected={view === "lifecycle"}
              className={cn(
                "flex h-6 items-center gap-1.5 rounded px-2 text-[11px] font-medium transition-colors",
                view === "lifecycle"
                  ? "bg-[#30363d] text-[#f0f6fc]"
                  : "text-[#8b949e] hover:bg-[#21262d] hover:text-[#c9d1d9]",
              )}
              onClick={() => selectView("lifecycle")}
            >
              <WorkflowIcon className="size-3.5" />
              <span className="hidden lg:inline">Lifecycle</span>
            </button>
          </div>

          <span className="hidden text-[#484f58] xl:inline">/</span>
          <span className="hidden truncate font-mono text-xs text-[#8b949e] xl:inline">
            {view === "source" ? activePath : "request lifecycle"}
          </span>
        </div>

        {view === "source" ? (
          <button
            type="button"
            className="ml-auto flex h-8 shrink-0 items-center gap-2 rounded-md border border-[#30363d] bg-[#21262d] px-2.5 text-xs font-medium text-[#e6edf3] hover:border-[#8b949e] hover:bg-[#30363d]"
            onClick={() => void copyCode()}
            title={copyState === "error" ? "Clipboard access failed" : "Copy code"}
          >
            {copyState === "copied" ? (
              <CheckIcon className="size-3.5 text-[#3fb950]" />
            ) : (
              <ClipboardIcon className="size-3.5" />
            )}
            <span className="hidden sm:inline">
              {copyState === "copied"
                ? "Copied"
                : copyState === "error"
                  ? "Copy failed"
                  : selection?.path === activePath
                    ? "Copy selection"
                    : "Copy file"}
            </span>
          </button>
        ) : null}
      </header>

      {view === "lifecycle" ? <RequestLifecycle /> : (
        <>
          <div className="flex min-h-0 flex-1">
        {!sidebarCollapsed ? (
          <aside className="hidden w-64 shrink-0 flex-col border-r border-[#30363d] bg-[#010409] md:flex">
            <div className="px-4 pb-2 pt-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#8b949e]">
              Explorer
            </div>
            <nav className="min-h-0 flex-1 overflow-y-auto px-1 pb-4" aria-label="Source files">
              {treeContent}
            </nav>
          </aside>
        ) : null}

        <section className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-10 shrink-0 overflow-x-auto border-b border-[#30363d] bg-[#010409]" role="tablist" aria-label="Open files">
            {openTabs.map((path) => {
              const file = fileByPath.get(path);
              if (!file) return null;
              const isActive = path === activePath;

              return (
                <div
                  key={path}
                  className={cn(
                    "group flex h-full shrink-0 items-center border-r border-[#30363d]",
                    isActive ? "border-t-2 border-t-[#58a6ff] bg-[#0d1117]" : "border-t-2 border-t-transparent bg-[#010409]",
                  )}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    className={cn(
                      "flex h-full items-center gap-2 pl-3 text-xs",
                      isActive ? "text-[#f0f6fc]" : "text-[#8b949e] hover:text-[#c9d1d9]",
                    )}
                    onClick={() => openFile(path)}
                  >
                    <FileIcon file={file} className="size-3.5 shrink-0" />
                    <span>{file.displayName}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Close ${file.displayName}`}
                    className={cn(
                      "mx-1.5 flex size-5 items-center justify-center rounded text-[#8b949e] hover:bg-[#30363d] hover:text-[#f0f6fc]",
                      openTabs.length <= 1 && "pointer-events-none opacity-0",
                    )}
                    onClick={() => closeTab(path)}
                    tabIndex={openTabs.length <= 1 ? -1 : 0}
                  >
                    <XIcon className="size-3.5" />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="min-h-0 flex-1 overflow-auto bg-[#0d1117]" aria-label={activePath}>
            <div className="min-w-max py-4 font-mono text-[13px] leading-6">
              {activeFile.tokens.map((lineTokens, index) => {
                const lineNumber = index + 1;
                const isSelected = selection?.path === activePath
                  && lineNumber >= selection.start
                  && lineNumber <= selection.end;

                return (
                  <div
                    id={`code-line-${lineNumber}`}
                    key={lineNumber}
                    className={cn(
                      "group flex min-h-6 min-w-full w-max cursor-default",
                      isSelected ? "bg-[#1f6feb33]" : "hover:bg-[#161b22]",
                    )}
                    onClick={(event) => selectLine(lineNumber, event.shiftKey)}
                  >
                    <button
                      type="button"
                      aria-label={`Select line ${lineNumber}`}
                      className={cn(
                        "sticky left-0 z-10 w-14 shrink-0 border-r border-transparent pr-3 text-right text-xs tabular-nums select-none",
                        isSelected
                          ? "bg-[#13233a] text-[#79c0ff]"
                          : "bg-[#0d1117] text-[#484f58] group-hover:bg-[#161b22] group-hover:text-[#6e7681]",
                      )}
                      onClick={(event) => {
                        event.stopPropagation();
                        selectLine(lineNumber, event.shiftKey);
                      }}
                    >
                      {lineNumber}
                    </button>
                    <code className="whitespace-pre px-4 pr-10">
                      {lineTokens.length > 0
                        ? lineTokens.map((token, tokenIndex) => (
                            <Token key={`${lineNumber}-${tokenIndex}`} token={token} />
                          ))
                        : "\u00a0"}
                    </code>
                  </div>
                );
              })}
            </div>
          </div>

          <footer className="flex h-6 shrink-0 items-center justify-end gap-4 border-t border-[#30363d] bg-[#010409] px-3 font-mono text-[10px] uppercase tracking-[0.06em] text-[#6e7681]">
            <span>{activeFile.language}</span>
            <span>{activeFile.tokens.length} lines</span>
          </footer>
        </section>
          </div>

          {mobileTreeOpen ? (
            <div className="fixed inset-x-0 bottom-0 top-12 z-30 md:hidden">
          <button
            type="button"
            aria-label="Close file explorer"
            className="absolute inset-0 bg-black/60"
            onClick={() => setMobileTreeOpen(false)}
          />
          <aside className="relative flex h-full w-[min(84vw,320px)] flex-col border-r border-[#30363d] bg-[#010409] shadow-2xl">
            <div className="flex h-11 shrink-0 items-center justify-between border-b border-[#21262d] px-4">
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#8b949e]">
                Explorer
              </span>
              <button
                type="button"
                aria-label="Close file explorer"
                className="flex size-8 items-center justify-center rounded-md text-[#8b949e] hover:bg-[#21262d] hover:text-[#f0f6fc]"
                onClick={() => setMobileTreeOpen(false)}
              >
                <XIcon className="size-4" />
              </button>
            </div>
            <nav className="min-h-0 flex-1 overflow-y-auto px-1 py-2" aria-label="Source files">
              {treeContent}
            </nav>
          </aside>
            </div>
          ) : null}
        </>
      )}
    </main>
  );
}

function FileTree({
  activePath,
  expandedPaths,
  nodes,
  onOpenFile,
  onToggleDirectory,
  depth = 0,
}: {
  readonly activePath: string;
  readonly depth?: number;
  readonly expandedPaths: ReadonlySet<string>;
  readonly nodes: readonly TreeNode[];
  readonly onOpenFile: (path: string) => void;
  readonly onToggleDirectory: (path: string) => void;
}) {
  return nodes.map((node) => {
    if (node.type === "file") {
      const isActive = node.file.path === activePath;
      return (
        <button
          type="button"
          key={node.file.path}
          title={node.file.path}
          className={cn(
            "flex h-7 w-full items-center gap-1.5 rounded-sm pr-2 text-left text-xs",
            isActive
              ? "bg-[#1f6feb33] text-[#f0f6fc]"
              : "text-[#b1bac4] hover:bg-[#21262d] hover:text-[#f0f6fc]",
          )}
          style={{ paddingLeft: `${8 + depth * 14}px` }}
          onClick={() => onOpenFile(node.file.path)}
        >
          <FileIcon file={node.file} className="size-3.5 shrink-0" />
          <span className="truncate">{node.name}</span>
        </button>
      );
    }

    const isExpanded = expandedPaths.has(node.path);
    return (
      <div key={node.path}>
        <button
          type="button"
          aria-expanded={isExpanded}
          className="flex h-7 w-full items-center gap-1 pr-2 text-left text-xs font-medium text-[#b1bac4] hover:bg-[#21262d] hover:text-[#f0f6fc]"
          style={{ paddingLeft: `${4 + depth * 14}px` }}
          onClick={() => onToggleDirectory(node.path)}
        >
          {isExpanded ? (
            <ChevronDownIcon className="size-3.5 shrink-0 text-[#6e7681]" />
          ) : (
            <ChevronRightIcon className="size-3.5 shrink-0 text-[#6e7681]" />
          )}
          {isExpanded ? (
            <FolderOpenIcon className="size-3.5 shrink-0 text-[#d29922]" />
          ) : (
            <FolderIcon className="size-3.5 shrink-0 text-[#d29922]" />
          )}
          <span className="truncate">{node.name}</span>
        </button>
        {isExpanded ? (
          <FileTree
            activePath={activePath}
            depth={depth + 1}
            expandedPaths={expandedPaths}
            nodes={node.children}
            onOpenFile={onOpenFile}
            onToggleDirectory={onToggleDirectory}
          />
        ) : null}
      </div>
    );
  });
}

function FileIcon({ file, className }: { readonly className?: string; readonly file: CodeFile }) {
  if (file.language === "json") return <FileJson2Icon className={cn(className, "text-[#f2cc60]")} />;
  if (file.language === "markdown") return <FileTextIcon className={cn(className, "text-[#79c0ff]")} />;
  return <FileCode2Icon className={cn(className, "text-[#a5d6ff]")} />;
}

function Token({ token }: { readonly token: CodeToken }) {
  const fontStyle = token.fontStyle && token.fontStyle > 0 ? token.fontStyle : 0;
  return (
    <span
      style={{
        backgroundColor: token.backgroundColor,
        color: token.color,
        fontStyle: fontStyle & 1 ? "italic" : undefined,
        fontWeight: fontStyle & 2 ? 600 : undefined,
        textDecoration: fontStyle & 4 ? "underline" : undefined,
      }}
    >
      {token.content}
    </span>
  );
}

function buildTree(files: readonly CodeFile[]): readonly TreeNode[] {
  const root: MutableDirectory = { name: "", path: "", children: new Map() };

  for (const file of files) {
    const segments = file.path.split("/");
    let directory = root;

    segments.forEach((segment, index) => {
      const isFile = index === segments.length - 1;
      if (isFile) {
        directory.children.set(`file:${segment}`, { type: "file", name: segment, file });
        return;
      }

      const directoryPath = segments.slice(0, index + 1).join("/");
      const key = `directory:${segment}`;
      const existing = directory.children.get(key);
      if (existing && "children" in existing) {
        directory = existing;
        return;
      }

      const child: MutableDirectory = {
        name: segment,
        path: directoryPath,
        children: new Map(),
      };
      directory.children.set(key, child);
      directory = child;
    });
  }

  return freezeChildren(root);
}

function freezeChildren(directory: MutableDirectory): readonly TreeNode[] {
  return [...directory.children.values()]
    .map<TreeNode>((node) => {
      if (!("children" in node)) return node;
      return {
        type: "directory",
        name: node.name,
        path: node.path,
        children: freezeChildren(node),
      };
    })
    .sort((left, right) => {
      if (left.type !== right.type) return left.type === "directory" ? -1 : 1;
      return left.name.localeCompare(right.name);
    });
}

function listDirectoryPaths(nodes: readonly TreeNode[]): readonly string[] {
  return nodes.flatMap((node) =>
    node.type === "directory"
      ? [node.path, ...listDirectoryPaths(node.children)]
      : [],
  );
}

function parseLineHash(
  hash: string,
  path: string,
  lineCount: number,
): LineSelection | undefined {
  const match = /^#L(\d+)(?:-L(\d+))?$/.exec(hash);
  if (!match || lineCount < 1) return undefined;

  const first = clamp(Number(match[1]), 1, lineCount);
  const second = clamp(Number(match[2] ?? match[1]), 1, lineCount);
  return {
    path,
    anchor: first,
    focus: second,
    start: Math.min(first, second),
    end: Math.max(first, second),
  };
}

function replaceLocation(path: string, selection?: LineSelection) {
  const url = new URL(window.location.href);
  url.searchParams.set("file", path);
  url.hash = selection
    ? selection.start === selection.end
      ? `L${selection.start}`
      : `L${selection.start}-L${selection.end}`
    : "";
  window.history.replaceState(null, "", url);
}

function sliceLineRange(source: string, start: number, end: number): string {
  const starts = [0];
  for (const match of source.matchAll(/\r\n|\n|\r/g)) {
    starts.push((match.index ?? 0) + match[0].length);
  }

  const startOffset = starts[start - 1] ?? 0;
  const endOffset = starts[end] ?? source.length;
  return source.slice(startOffset, endOffset).replace(/(?:\r\n|\n|\r)$/, "");
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum);
}
