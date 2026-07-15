"use client";

import type { HandleMessageStreamEvent, SessionState } from "eve/client";
import type {
  EveDynamicToolPart,
  EveMessage,
  EveMessageInputRequest,
  EveMessagePart,
} from "eve/react";
import { useEveAgent } from "eve/react";
import {
  ArrowUpIcon,
  BookOpenIcon,
  ChevronDownIcon,
  Code2Icon,
  DatabaseIcon,
  FileTextIcon,
  LoaderCircleIcon,
  PanelLeftIcon,
  SearchIcon,
  SquarePenIcon,
  SquareIcon,
  SquareTerminalIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { WorkspaceSwitcher } from "@/components/workspace-switcher";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputSubmit,
  PromptInputTextarea,
  type PromptInputMessage,
} from "@/components/ai-elements/prompt-input";
import { Shimmer } from "@/components/ai-elements/shimmer";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { InputGroupAddon } from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import type { ChatListResponse, ChatSummary, SavedChat } from "@/lib/chat-types";
import { cn } from "@/lib/utils";

const STARTERS = [
  "How has contracted MRR changed over the last six months?",
  "What are the strongest leading indicators of churn?",
  "Show logo churn by signup cohort and plan tier.",
  "Compare seat activation and feature adoption for active vs. churned customers.",
  "Which campaigns produced the best first-touch pipeline ROI?",
  "How much invoiced revenue is overdue, and which customer segments drive it?",
  "Compare enterprise win rate and ACV by sales rep.",
  "Build a weekly business health brief for leadership.",
] as const;

const MAX_RECENT_CHATS = 15;

type AgentInputResponse = {
  readonly requestId: string;
  readonly optionId?: string;
  readonly text?: string;
};

type ChatThread = SavedChat & {
  readonly persisted: boolean;
};

type PersistenceUpdate = {
  readonly events?: readonly HandleMessageStreamEvent[];
  readonly messages?: readonly EveMessage[];
  readonly session?: SessionState;
};

export function ChatApp() {
  const pathname = usePathname();
  const routeChatId = chatIdFromPathname(pathname);
  const [activeChat, setActiveChat] = useState<ChatThread | undefined>(() =>
    routeChatId ? undefined : createDraft(),
  );
  const [chats, setChats] = useState<readonly ChatSummary[]>([]);
  const [historyMode, setHistoryMode] = useState<"neon" | "disabled">("disabled");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [chatLoadError, setChatLoadError] = useState<string>();
  const [chatToDelete, setChatToDelete] = useState<ChatSummary>();
  const [deleteChatError, setDeleteChatError] = useState<string>();
  const [isDeletingChat, setIsDeletingChat] = useState(false);
  const activeChatRef = useRef(activeChat);

  useEffect(() => {
    activeChatRef.current = activeChat;
  }, [activeChat]);

  useEffect(() => {
    let cancelled = false;

    async function loadChats() {
      try {
        const response = await fetch("/api/chats", { cache: "no-store" });
        if (!response.ok) throw new Error("Could not load chats");
        const payload = (await response.json()) as ChatListResponse;
        if (cancelled) return;

        setChats(payload.chats.slice(0, MAX_RECENT_CHATS));
        setHistoryMode(payload.persistence);
      } catch {
        // The current chat remains usable if history cannot be reached.
      }
    }

    void loadChats();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function syncChatRoute() {
      if (!routeChatId) {
        if (!activeChatRef.current || activeChatRef.current.persisted) {
          const draft = createDraft();
          activeChatRef.current = draft;
          setActiveChat(draft);
        }
        setChatLoadError(undefined);
        return;
      }

      if (activeChatRef.current?.id === routeChatId) {
        setChatLoadError(undefined);
        return;
      }

      activeChatRef.current = undefined;
      setActiveChat(undefined);
      setChatLoadError(undefined);

      try {
        const response = await fetch(`/api/chats/${encodeURIComponent(routeChatId)}`, {
          cache: "no-store",
        });
        if (!response.ok) throw new Error("Could not load chat");
        const payload = (await response.json()) as { readonly chat: SavedChat };
        if (cancelled) return;

        const chat = { ...payload.chat, persisted: true };
        activeChatRef.current = chat;
        setActiveChat(chat);
      } catch {
        if (!cancelled) setChatLoadError("This conversation could not be found.");
      }
    }

    void syncChatRoute();
    return () => {
      cancelled = true;
    };
  }, [routeChatId]);

  useEffect(() => {
    function handleSidebarShortcut(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "b") return;
      event.preventDefault();
      if (window.matchMedia("(min-width: 768px)").matches) {
        setSidebarCollapsed((collapsed) => !collapsed);
      } else {
        setSidebarCollapsed(false);
        setSidebarOpen((open) => !open);
      }
    }

    window.addEventListener("keydown", handleSidebarShortcut);
    return () => window.removeEventListener("keydown", handleSidebarShortcut);
  }, []);

  const openChat = useCallback((id: string) => {
    setSidebarOpen(false);
    if (activeChatRef.current?.id === id) return;

    activeChatRef.current = undefined;
    setActiveChat(undefined);
    setChatLoadError(undefined);
    window.history.pushState(null, "", chatHref(id));
  }, []);

  const createNewChat = useCallback(() => {
    const draft = createDraft();
    activeChatRef.current = draft;
    setActiveChat(draft);
    setChatLoadError(undefined);
    setSidebarOpen(false);
    if (window.location.pathname !== "/") {
      window.history.pushState(null, "", "/");
    }
  }, []);

  const handleChatStarted = useCallback((id: string) => {
    const href = chatHref(id);
    if (window.location.pathname !== href) {
      window.history.pushState(null, "", href);
    }
  }, []);

  const handleCreated = useCallback(
    (summary: ChatSummary, persistence: "neon" | "disabled") => {
      setHistoryMode(persistence);
      setChats((current) =>
        [summary, ...current.filter((chat) => chat.id !== summary.id)].slice(
          0,
          MAX_RECENT_CHATS,
        ),
      );
      setActiveChat((current) =>
        current?.id === summary.id
          ? { ...current, ...summary, persisted: true }
          : current,
      );
    },
    [],
  );

  const handleUpdated = useCallback((summary: ChatSummary) => {
    setChats((current) =>
      [summary, ...current.filter((chat) => chat.id !== summary.id)].slice(
        0,
        MAX_RECENT_CHATS,
      ),
    );
    setActiveChat((current) =>
      current?.id === summary.id ? { ...current, ...summary } : current,
    );
  }, []);

  async function confirmDeleteChat() {
    if (!chatToDelete || isDeletingChat) return;

    setIsDeletingChat(true);
    setDeleteChatError(undefined);

    try {
      const response = await fetch(`/api/chats/${encodeURIComponent(chatToDelete.id)}`, {
        method: "DELETE",
      });
      if (!response.ok) throw new Error("Could not delete the conversation.");

      setChats((current) => current.filter((chat) => chat.id !== chatToDelete.id));

      if (activeChatRef.current?.id === chatToDelete.id) {
        const draft = createDraft();
        activeChatRef.current = draft;
        setActiveChat(draft);
        setChatLoadError(undefined);
        if (window.location.pathname !== "/") {
          window.history.pushState(null, "", "/");
        }
      }

      setChatToDelete(undefined);
    } catch (error) {
      setDeleteChatError(
        error instanceof Error ? error.message : "Could not delete the conversation.",
      );
    } finally {
      setIsDeletingChat(false);
    }
  }

  return (
    <main className="flex h-svh w-full overflow-hidden bg-[#f7f7f7] text-[#242424]">
      {sidebarOpen ? (
        <button
          type="button"
          aria-label="Close conversations"
          className="fixed inset-0 z-20 bg-black/20 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      ) : null}

      <aside
        aria-hidden={sidebarCollapsed || undefined}
        inert={sidebarCollapsed || undefined}
        className={cn(
          "fixed inset-y-0 left-0 z-30 w-[280px] shrink-0 overflow-hidden border-r border-[#e5e5e5] bg-[#f7f7f7] transition-[transform,width,border] duration-200 ease-out md:static md:translate-x-0",
          sidebarOpen ? "translate-x-0" : "-translate-x-full",
          sidebarCollapsed ? "md:w-0 md:border-r-0" : "md:w-[280px]",
        )}
      >
        <div className="flex h-full w-[280px] flex-col">
          <div className="flex h-14 shrink-0 items-center justify-between px-3.5">
            <span className="px-1 text-[17px] font-semibold tracking-[-0.02em]">Data Agent</span>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              title="Toggle sidebar (⌘B)"
              aria-label="Toggle sidebar"
              aria-keyshortcuts="Meta+B Control+B"
              className="size-9 rounded-lg text-[#666] hover:bg-[#e9e9e9] hover:text-[#242424]"
              onClick={() => {
                setSidebarOpen(false);
                setSidebarCollapsed(true);
              }}
            >
              <PanelLeftIcon className="size-[18px]" strokeWidth={1.7} />
            </Button>
          </div>

          <div className="px-2 pb-4">
            <button
              type="button"
              className="flex h-10 w-full items-center gap-3 rounded-lg px-3 text-left text-[14px] text-[#333] hover:bg-[#e9e9e9]"
              onClick={createNewChat}
            >
              <SquarePenIcon className="size-[18px] shrink-0" strokeWidth={1.65} />
              <span>New chat</span>
            </button>
          </div>

          <nav className="min-h-0 flex-1 overflow-y-auto px-2" aria-label="Recent chats">
            <p className="px-3 pb-2 text-[13px] text-[#9a9a9a]">Recent</p>
            {chats.length > 0 ? (
              <div className="space-y-0.5">
                {chats.map((chat) => (
                  <div
                    key={chat.id}
                    className={cn(
                      "group relative flex h-9 w-full items-center rounded-lg",
                      activeChat?.id === chat.id && "bg-[#e7e7e7] text-[#242424]",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => openChat(chat.id)}
                      className="flex h-full min-w-0 flex-1 items-center rounded-lg px-3 pr-10 text-left text-[14px] text-[#555] hover:bg-[#ebebeb] hover:text-[#242424]"
                    >
                      <span className="truncate">{chat.title}</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete chat: ${chat.title}`}
                      title="Delete chat"
                      onClick={() => {
                        setDeleteChatError(undefined);
                        setChatToDelete(chat);
                      }}
                      className="absolute right-1 flex size-7 items-center justify-center rounded-md text-[#888] opacity-60 transition-[color,background-color,opacity] hover:bg-red-50 hover:text-red-600 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-200 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
                    >
                      <Trash2Icon className="size-3.5" strokeWidth={1.7} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="px-3 py-2 text-xs leading-5 text-[#aaa]">Your conversations will appear here.</p>
            )}
          </nav>

          {historyMode === "disabled" ? (
            <p className="px-5 py-4 text-[11px] leading-5 text-[#aaa]">
              Add <code>DATABASE_URL</code> to save history.
            </p>
          ) : null}
        </div>
      </aside>

      <section className="relative flex min-w-0 flex-1 flex-col bg-white">
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          title="Toggle sidebar (⌘B)"
          className={cn(
            "absolute top-3 left-3 z-10 size-10 rounded-xl text-[#666] hover:bg-[#f0f0f0] hover:text-[#242424]",
            !sidebarCollapsed && "md:hidden",
          )}
          aria-label="Toggle sidebar"
          aria-keyshortcuts="Meta+B Control+B"
          onClick={() => {
            setSidebarCollapsed(false);
            setSidebarOpen(true);
          }}
        >
          <PanelLeftIcon className="size-5" strokeWidth={1.7} />
        </Button>

        <header className="relative flex h-14 shrink-0 items-center justify-center border-b border-[#eeeeee] bg-white px-16">
          <WorkspaceSwitcher active="chat" />
          {pathname === "/" ? (
            <Link
              href="/code"
              aria-label="View source code"
              title="View source code"
              className="absolute right-3 flex size-8 items-center justify-center rounded-lg text-[#999] transition-colors hover:bg-[#f0f0f0] hover:text-[#242424]"
            >
              <Code2Icon className="size-4" strokeWidth={1.7} />
            </Link>
          ) : null}
        </header>

        {activeChat ? (
          <ChatSession
            key={activeChat.id}
            chat={activeChat}
            onCreated={handleCreated}
            onStarted={handleChatStarted}
            onUpdated={handleUpdated}
          />
        ) : chatLoadError ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
            <p className="text-sm text-slate-500">{chatLoadError}</p>
            <Button type="button" variant="outline" onClick={createNewChat}>
              Start a new chat
            </Button>
          </div>
        ) : (
          <div className="flex flex-1 items-center justify-center text-slate-400">
            <LoaderCircleIcon className="size-5 animate-spin" />
          </div>
        )}
      </section>

      <Dialog
        open={Boolean(chatToDelete)}
        onOpenChange={(open) => {
          if (!open && !isDeletingChat) {
            setChatToDelete(undefined);
            setDeleteChatError(undefined);
          }
        }}
      >
        <DialogContent showCloseButton={!isDeletingChat}>
          <DialogHeader>
            <DialogTitle>Delete conversation?</DialogTitle>
            <DialogDescription>
              “{chatToDelete?.title}” and all of its messages will be permanently deleted.
              This can’t be undone.
            </DialogDescription>
          </DialogHeader>
          {deleteChatError ? (
            <p role="alert" className="text-sm text-red-600">
              {deleteChatError}
            </p>
          ) : null}
          <DialogFooter>
            <DialogClose render={<Button variant="outline" disabled={isDeletingChat} />}>
              Cancel
            </DialogClose>
            <Button
              type="button"
              variant="destructive"
              disabled={isDeletingChat}
              onClick={() => void confirmDeleteChat()}
            >
              {isDeletingChat ? (
                <LoaderCircleIcon className="size-4 animate-spin" />
              ) : (
                <Trash2Icon className="size-4" />
              )}
              {isDeletingChat ? "Deleting…" : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}

function ChatSession({
  chat,
  onCreated,
  onStarted,
  onUpdated,
}: {
  readonly chat: ChatThread;
  readonly onCreated: (summary: ChatSummary, persistence: "neon" | "disabled") => void;
  readonly onStarted: (id: string) => void;
  readonly onUpdated: (summary: ChatSummary) => void;
}) {
  const [isStarting, setIsStarting] = useState(false);
  const [saveError, setSaveError] = useState<string>();
  const rowReadyRef = useRef(chat.persisted);
  const eventsRef = useRef<readonly HandleMessageStreamEvent[]>(chat.events);
  const sessionRef = useRef<SessionState | undefined>(chat.session);
  const queuedUpdateRef = useRef<PersistenceUpdate>({});
  const saveTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const creationPromiseRef = useRef<Promise<void> | undefined>(undefined);

  const persistNow = useCallback(
    async (update: PersistenceUpdate) => {
      if (Object.keys(update).length === 0) return;
      if (!rowReadyRef.current && creationPromiseRef.current) {
        await creationPromiseRef.current;
      }
      if (!rowReadyRef.current) return;

      try {
        const response = await fetch(`/api/chats/${encodeURIComponent(chat.id)}`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(update),
        });
        if (!response.ok) throw new Error("Could not save chat");
        const payload = (await response.json()) as {
          readonly chat: SavedChat | null;
          readonly persistence: "neon" | "disabled";
        };
        if (payload.chat) onUpdated(payload.chat);
        setSaveError(undefined);
      } catch {
        setSaveError("Chat history could not be saved.");
      }
    },
    [chat.id, onUpdated],
  );

  const schedulePersist = useCallback(
    (update: PersistenceUpdate) => {
      queuedUpdateRef.current = { ...queuedUpdateRef.current, ...update };
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        const queued = queuedUpdateRef.current;
        queuedUpdateRef.current = {};
        void persistNow(queued);
      }, 250);
    },
    [persistNow],
  );

  useEffect(
    () => () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      const queued = queuedUpdateRef.current;
      queuedUpdateRef.current = {};
      void persistNow(queued);
    },
    [persistNow],
  );

  const agent = useEveAgent({
    initialEvents: chat.events,
    initialSession: chat.session,
    onEvent(event) {
      eventsRef.current = [...eventsRef.current, event];
      schedulePersist({ events: eventsRef.current, session: sessionRef.current });
    },
    onSessionChange(session) {
      sessionRef.current = session;
      schedulePersist({ events: eventsRef.current, session });
    },
    onFinish(snapshot) {
      eventsRef.current = snapshot.events;
      sessionRef.current = snapshot.session;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      queuedUpdateRef.current = {};
      void persistNow({
        events: snapshot.events,
        messages: snapshot.data.messages,
        session: snapshot.session,
      });
    },
  });

  const status = agent.status;
  const isGenerating = status === "submitted" || status === "streaming";
  const hasMessages = agent.data.messages.length > 0;
  const lastMessage = agent.data.messages.at(-1);
  const isWaitingForFirstToken =
    isGenerating &&
    (!lastMessage ||
      lastMessage.role !== "assistant" ||
      !lastMessage.parts.some((part) => part.type === "text" && part.text.trim().length > 0));

  async function ensureChat(message: string): Promise<void> {
    if (rowReadyRef.current) return;
    if (creationPromiseRef.current) return creationPromiseRef.current;

    const creation = (async () => {
      const now = new Date().toISOString();
      const title = titleFromMessage(message);
      try {
        const response = await fetch("/api/chats", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            id: chat.id,
            title,
            events: eventsRef.current,
            session: sessionRef.current,
            messages: [
              {
                id: `pending-${crypto.randomUUID()}`,
                role: "user",
                parts: [{ type: "text", text: message }],
              },
            ],
          }),
        });
        if (!response.ok) throw new Error("Could not create chat");
        const payload = (await response.json()) as {
          readonly chat: SavedChat | null;
          readonly persistence: "neon" | "disabled";
        };
        rowReadyRef.current = true;
        onCreated(
          payload.chat ?? { id: chat.id, title, createdAt: now, updatedAt: now },
          payload.persistence,
        );
        setSaveError(undefined);
      } catch {
        setSaveError("Chat history could not be saved.");
      }
    })();

    creationPromiseRef.current = creation;
    try {
      await creation;
    } finally {
      if (creationPromiseRef.current === creation) creationPromiseRef.current = undefined;
    }
  }

  async function sendMessage(message: string) {
    const text = message.trim();
    if (!text || isGenerating || isStarting) return;

    setIsStarting(true);
    if (!rowReadyRef.current) onStarted(chat.id);
    void ensureChat(text);
    const send = agent.send({ message: text });
    setIsStarting(false);
    await send;
  }

  function handleSubmit({ text }: PromptInputMessage) {
    void sendMessage(text);
  }

  function handleInputResponses(responses: readonly AgentInputResponse[]) {
    void agent.send({ inputResponses: [...responses] });
  }

  const displayStatus = isStarting && status === "ready" ? "submitted" : status;
  const submitIcon =
    displayStatus === "submitted" ? (
      <Spinner />
    ) : displayStatus === "streaming" ? (
      <SquareIcon className="size-4" />
    ) : displayStatus === "error" ? (
      <XIcon className="size-4" />
    ) : (
      <ArrowUpIcon className="size-4" />
    );

  const composer = (
    <PromptInput
      onSubmit={handleSubmit}
      className="rounded-[20px] border-[#dedede] bg-white p-2.5 shadow-[0_1px_3px_rgba(0,0,0,0.08)]"
    >
      <PromptInputTextarea
        placeholder="Ask Data Agent about your business…"
        className="min-h-12 py-3 pr-2 pl-3 text-[17px]"
        rows={1}
      />
      <InputGroupAddon align="inline-end" className="pr-1">
        <PromptInputSubmit
          status={displayStatus}
          onStop={() => agent.stop()}
          className="size-11 rounded-[15px]"
        >
          {submitIcon}
        </PromptInputSubmit>
      </InputGroupAddon>
    </PromptInput>
  );

  if (!hasMessages) {
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-6 sm:px-10">
        <div className="mx-auto grid min-h-0 w-full max-w-[960px] flex-1 grid-rows-[minmax(0,1fr)_auto_minmax(0,1fr)] py-8 sm:py-12">
          <div aria-hidden="true" />
          <div>
            <div className="mb-10 text-center">
              <h1 className="text-3xl font-semibold tracking-[-0.035em] sm:text-[44px] sm:leading-[1.08]">
                What do you want to know?
              </h1>
            </div>
            {composer}
            {saveError ? <p className="mt-3 text-center text-xs text-red-600">{saveError}</p> : null}
          </div>
          <div className="min-h-0">
            <details className="group mt-5">
              <summary className="mx-auto flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-900">
                <span className="group-open:hidden">Show examples</span>
                <span className="hidden group-open:inline">Hide examples</span>
                <ChevronDownIcon className="size-4 transition-transform duration-150 group-open:rotate-180" />
              </summary>
              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {STARTERS.map((prompt) => (
                  <button
                    type="button"
                    key={prompt}
                    onClick={() => void sendMessage(prompt)}
                    className="min-h-12 cursor-pointer rounded-xl border border-slate-200 px-4 py-3 text-left text-[13px] leading-5 text-slate-500 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 sm:text-sm"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </details>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <Conversation className="flex-1">
        <ConversationContent className="mx-auto w-full max-w-5xl gap-7 px-5 py-10 sm:px-8 lg:px-10">
          {agent.data.messages.map((message) => (
            <AgentMessage
              key={message.id}
              message={message}
              canRespond={!isGenerating}
              onInputResponses={handleInputResponses}
            />
          ))}

          {isWaitingForFirstToken ? (
            <Message from="assistant">
              <MessageContent className="text-sm leading-7 text-slate-500">
                <Shimmer>Thinking…</Shimmer>
              </MessageContent>
            </Message>
          ) : null}

          {agent.error ? <p className="text-sm text-red-600">{agent.error.message}</p> : null}
          {saveError ? <p className="text-xs text-red-600">{saveError}</p> : null}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>

      <div className="shrink-0 border-t border-slate-100 bg-white px-5 py-5 sm:px-8">
        <div className="mx-auto w-full max-w-5xl">{composer}</div>
      </div>
    </>
  );
}

function AgentMessage({
  canRespond,
  message,
  onInputResponses,
}: {
  readonly canRespond: boolean;
  readonly message: EveMessage;
  readonly onInputResponses: (responses: readonly AgentInputResponse[]) => void;
}) {
  return (
    <Message from={message.role}>
      <MessageContent
        className={cn(
          "text-[16px] leading-7",
          message.role === "user"
            ? "max-w-[85%] rounded-2xl bg-slate-100 px-4 py-2.5 text-slate-900"
            : "w-full max-w-full text-slate-700",
        )}
      >
        {orderedMessageParts(message.parts).map(({ part, index }) => (
          <AgentMessagePart
            key={partKey(part, index)}
            part={part}
            canRespond={canRespond}
            onInputResponses={onInputResponses}
          />
        ))}
      </MessageContent>
    </Message>
  );
}

function AgentMessagePart({
  canRespond,
  onInputResponses,
  part,
}: {
  readonly canRespond: boolean;
  readonly onInputResponses: (responses: readonly AgentInputResponse[]) => void;
  readonly part: EveMessagePart;
}) {
  switch (part.type) {
    case "step-start":
      return null;
    case "text":
      return part.text ? <MessageResponse>{part.text}</MessageResponse> : null;
    case "reasoning":
      return part.text ? (
        <details className="my-2 text-xs text-slate-400">
          <summary className="w-fit cursor-pointer select-none py-1 hover:text-slate-600">Analysis</summary>
          <p className="mt-1 border-l border-slate-200 pl-3 whitespace-pre-wrap leading-5 text-slate-500">
            {part.text}
          </p>
        </details>
      ) : null;
    case "file":
      return (
        <div className="my-2 flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm">
          <FileTextIcon className="size-4" />
          <span>{part.filename ?? "Attachment"}</span>
        </div>
      );
    case "authorization":
      return (
        <div className="my-3 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm">
          <p className="font-medium">Connect {part.displayName}</p>
          <p className="mt-1 text-blue-800/75">{part.description}</p>
          {part.state === "required" && part.authorization?.url ? (
            <a
              href={part.authorization.url}
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-flex rounded-md bg-blue-700 px-3 py-1.5 font-medium text-white"
            >
              Continue
            </a>
          ) : null}
        </div>
      );
    case "dynamic-tool":
      return (
        <ToolActivity
          part={part}
          canRespond={canRespond}
          onInputResponses={onInputResponses}
        />
      );
  }
}

function ToolActivity({
  canRespond,
  onInputResponses,
  part,
}: {
  readonly canRespond: boolean;
  readonly onInputResponses: (responses: readonly AgentInputResponse[]) => void;
  readonly part: EveDynamicToolPart;
}) {
  const metadata = part.toolMetadata?.eve;
  const request = metadata?.inputRequest;
  const response = metadata?.inputResponse;
  const activity = toolPresentation(metadata?.kind, part.toolName, part.input);
  const output = "output" in part ? part.output : undefined;
  const errorText = "errorText" in part ? part.errorText : undefined;

  const content =
    activity.variant === "skill" ? (
      <SkillActivity activity={activity} state={part.state} />
    ) : (
      <PlainToolActivity
        activity={activity}
        errorText={errorText}
        input={part.input}
        output={output}
        state={part.state}
      />
    );

  return (
    <div className="my-2">
      {content}
      {request ? (
        <InputRequestActions
          request={request}
          response={response}
          canRespond={canRespond}
          onInputResponses={onInputResponses}
        />
      ) : null}
    </div>
  );
}

type ActivityPresentation = {
  readonly detail?: string;
  readonly icon?: "database" | "document" | "search" | "terminal";
  readonly label: string;
  readonly variant: "default" | "skill";
};

function SkillActivity({
  activity,
  state,
}: {
  readonly activity: ActivityPresentation;
  readonly state: EveDynamicToolPart["state"];
}) {
  const isError = state === "output-error" || state === "output-denied";

  return (
    <div
      className={cn(
        "flex min-h-8 items-center gap-2.5 text-sm",
        isError ? "text-red-600" : "text-[#777]",
      )}
    >
      <BookOpenIcon className="size-[18px] shrink-0 stroke-[1.6]" />
      <span>{activity.label}</span>
    </div>
  );
}

function PlainToolActivity({
  activity,
  errorText,
  input,
  output,
  state,
}: {
  readonly activity: ActivityPresentation;
  readonly errorText: string | undefined;
  readonly input: unknown;
  readonly output: unknown;
  readonly state: EveDynamicToolPart["state"];
}) {
  const isError = state === "output-error" || state === "output-denied";

  return (
    <details className="group text-[13px]">
      <summary
        className={cn(
          "flex min-h-8 cursor-pointer list-none items-center gap-2.5 text-sm hover:text-slate-700",
          isError ? "text-red-600" : "text-[#777]",
        )}
      >
        <ToolActivityIcon icon={activity.icon} />
        <span>{activity.label}</span>
        {activity.detail ? <span className="truncate text-xs text-slate-400">{activity.detail}</span> : null}
      </summary>
      <div className="mt-1 ml-[9px] space-y-2 border-l border-slate-200 py-1 pl-5">
        <JsonBlock label="Input" value={input} />
        {output !== undefined ? <JsonBlock label="Result" value={output} /> : null}
        {errorText ? <p className="text-xs text-red-600">{errorText}</p> : null}
      </div>
    </details>
  );
}

function ToolActivityIcon({ icon }: { readonly icon: ActivityPresentation["icon"] }) {
  const className = "size-[18px] shrink-0 stroke-[1.6]";
  if (icon === "database") return <DatabaseIcon className={className} />;
  if (icon === "document") return <FileTextIcon className={className} />;
  if (icon === "search") return <SearchIcon className={className} />;
  return <SquareTerminalIcon className={className} />;
}

function InputRequestActions({
  canRespond,
  onInputResponses,
  request,
  response,
}: {
  readonly canRespond: boolean;
  readonly onInputResponses: (responses: readonly AgentInputResponse[]) => void;
  readonly request: EveMessageInputRequest;
  readonly response: { readonly optionId?: string; readonly text?: string } | undefined;
}) {
  const selected = request.options?.find((option) => option.id === response?.optionId);

  return (
    <div className="my-2 border-l-2 border-amber-300 py-1 pl-3">
      <div className="min-w-0">
        <p className="text-xs font-medium text-amber-800">Approval required</p>
        <p className="mt-1 text-sm text-slate-700">{request.prompt}</p>
        {response ? (
          <p className="mt-2 text-xs text-slate-500">
            Response recorded: {selected?.label ?? response.text ?? response.optionId}
          </p>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            {request.options?.map((option) => (
              <Button
                key={option.id}
                type="button"
                size="sm"
                disabled={!canRespond}
                variant={option.style === "danger" ? "destructive" : "default"}
                onClick={() =>
                  onInputResponses([{ requestId: request.requestId, optionId: option.id }])
                }
              >
                {option.label}
              </Button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function JsonBlock({ label, value }: { readonly label: string; readonly value: unknown }) {
  return (
    <div>
      <p className="mb-1 text-[10px] text-slate-400">{label}</p>
      <pre className="max-h-60 overflow-auto rounded-md border border-slate-100 bg-slate-50 p-2.5 font-mono text-[11px] leading-5 text-slate-600">
        {JSON.stringify(value, null, 2)}
      </pre>
    </div>
  );
}

function toolPresentation(
  kind: string | undefined,
  toolName: string,
  input: unknown,
): ActivityPresentation {
  if (kind === "load-skill" || toolName === "load_skill") {
    const skill = skillNameFromInput(input);
    return {
      label: skill ? `Loaded ${humanize(skill)} skill` : "Loaded analysis skill",
      variant: "skill" as const,
    };
  }
  if (toolName === "semantic_discovery") {
    return {
      icon: "search",
      label: semanticDiscoveryLabel(input),
      variant: "default" as const,
    };
  }
  if (toolName === "run_sql") {
    return { icon: "database", label: queryActivityLabel(input), variant: "default" as const };
  }
  if (toolName === "generate_report") {
    return { icon: "document", label: "Preparing the report", variant: "default" as const };
  }
  if (toolName === "bash" || toolName === "read_file" || toolName === "grep") {
    return { icon: "terminal", label: "Inspecting the workspace", variant: "default" as const };
  }
  return { icon: "terminal", label: humanize(toolName), variant: "default" as const };
}

function semanticDiscoveryLabel(input: unknown): string {
  const command = toolInputText(input, "command");

  if (/\b(ls|find|tree)\b/i.test(command) && !/grep|sed|awk|cat|head|tail/i.test(command)) {
    return "Locating available business data";
  }
  if (/\.schema|pragma|sqlite3/i.test(command)) {
    if (/subscription|contract|plan|invoice|payment/i.test(command)) {
      return "Mapping recurring revenue data";
    }
    if (/campaign|touch|deal/i.test(command)) return "Mapping campaign relationships";
    if (/workspace|usage|ticket|nps|churn/i.test(command)) {
      return "Mapping customer health data";
    }
    return "Checking how the business data connects";
  }
  if (/mrr|arr|revenue|billing|payment|invoice|contract/i.test(command)) {
    return "Finding the revenue definition";
  }
  if (/churn|retention|cohort|renewal/i.test(command)) {
    return "Finding the retention definition";
  }
  if (/campaign|attribution|pipeline|deal|win.rate|acv/i.test(command)) {
    return "Reviewing campaign measurement rules";
  }
  if (/workspace|usage|adoption|seat|ticket|nps|health/i.test(command)) {
    return "Reviewing customer health signals";
  }
  if (/business_context|semantic_layer|samples/i.test(command)) {
    return "Reviewing relevant business definitions";
  }
  return "Understanding the business data";
}

function queryActivityLabel(input: unknown): string {
  const sql = toolInputText(input, "sql");

  if (/pragma|sqlite_master|information_schema/i.test(sql)) {
    return "Checking available business data";
  }
  if (/having\s+count|duplicate|overlap|match_count/i.test(sql)) {
    return "Validating the underlying records";
  }
  if (/mrr|monthly_price|discount_percent|contracted/i.test(sql)) {
    return "Calculating the recurring revenue trend";
  }
  if (/churn|retention|canceled_at|churn_events/i.test(sql)) {
    return "Measuring customer retention";
  }
  if (/campaign|campaign_touches|pipeline|\bdeals\b|win.rate/i.test(sql)) {
    return "Measuring go-to-market performance";
  }
  if (/feature_usage|workspace_members|support_tickets|nps_responses/i.test(sql)) {
    return "Comparing customer health signals";
  }
  if (/invoice|payment|credit_note|due_at/i.test(sql)) {
    return "Measuring billing and collections";
  }
  return "Analyzing the relevant business data";
}

function toolInputText(input: unknown, key: string): string {
  if (!input || typeof input !== "object" || Array.isArray(input)) return "";
  const value = (input as Record<string, unknown>)[key];
  return typeof value === "string" ? value : "";
}

function skillNameFromInput(input: unknown): string | undefined {
  if (!input || typeof input !== "object" || Array.isArray(input)) return undefined;
  const record = input as Record<string, unknown>;
  for (const key of ["skill", "name", "id"]) {
    if (typeof record[key] === "string") return record[key];
  }
  return undefined;
}

function humanize(value: string): string {
  return value.replaceAll("_", " ").replaceAll("-", " ");
}

function createDraft(): ChatThread {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    title: "New chat",
    createdAt: now,
    updatedAt: now,
    events: [],
    messages: [],
    persisted: false,
  };
}

function chatHref(id: string): string {
  return `/c/${encodeURIComponent(id)}`;
}

function chatIdFromPathname(pathname: string): string | undefined {
  const match = /^\/c\/([^/]+)\/?$/.exec(pathname);
  if (!match) return undefined;

  try {
    return decodeURIComponent(match[1]!);
  } catch {
    return match[1];
  }
}

function titleFromMessage(message: string): string {
  const normalized = message.trim().replace(/\s+/g, " ");
  return normalized.length > 52 ? `${normalized.slice(0, 51)}…` : normalized;
}

function partKey(part: EveMessagePart, index: number): string {
  if (part.type === "dynamic-tool") return part.toolCallId;
  if (part.type === "authorization") return `${part.turnId}:${part.stepIndex}:${part.name}`;
  return `${part.type}:${index}`;
}

function orderedMessageParts(
  parts: readonly EveMessagePart[],
): readonly { readonly index: number; readonly part: EveMessagePart }[] {
  const indexed = parts.map((part, index) => ({ index, part }));
  const ordered: { index: number; part: EveMessagePart }[] = [];

  for (let cursor = 0; cursor < indexed.length; ) {
    const current = indexed[cursor]!;
    if (current.part.type !== "dynamic-tool") {
      ordered.push(current);
      cursor += 1;
      continue;
    }

    let end = cursor + 1;
    while (end < indexed.length && indexed[end]!.part.type === "dynamic-tool") end += 1;

    ordered.push(
      ...indexed.slice(cursor, end).sort((left, right) => {
        const priority = toolPartPriority(left.part) - toolPartPriority(right.part);
        return priority === 0 ? left.index - right.index : priority;
      }),
    );
    cursor = end;
  }

  return ordered;
}

function toolPartPriority(part: EveMessagePart): number {
  if (part.type !== "dynamic-tool") return 3;
  const kind = part.toolMetadata?.eve?.kind;
  if (kind === "load-skill" || part.toolName === "load_skill") return 0;
  if (part.toolName === "semantic_discovery") return 1;
  return 2;
}
