"use client";

import {
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CirclePauseIcon,
  DatabaseIcon,
  FileSearchIcon,
  LockKeyholeIcon,
  PlayIcon,
  RefreshCwIcon,
  ServerCogIcon,
  SparklesIcon,
  type LucideIcon,
  WorkflowIcon,
} from "lucide-react";
import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";

const STAGES = [
  {
    short: "Input",
    title: "Input arrives",
    location: "Channel",
    detail: "The channel normalizes the message and owns the continuation token.",
  },
  {
    short: "Start",
    title: "Durable run starts",
    location: "Eve runtime",
    detail: "session.started and turn.started are recorded before the workflow begins.",
  },
  {
    short: "Decide",
    title: "Model step 1",
    location: "Agent",
    detail: "Instructions and one focused skill shape the first action batch.",
  },
  {
    short: "Discover",
    title: "Discovery fans out",
    location: "Sandbox",
    detail: "Three semantic_discovery calls run concurrently; their Bash work is isolated in /workspace.",
  },
  {
    short: "Checkpoint",
    title: "Results checkpoint",
    location: "Eve runtime",
    detail: "action.result events are durable; the next model step receives verified definitions and joins.",
  },
  {
    short: "Query",
    title: "Queries fan out",
    location: "App runtime → Neon",
    detail: "Three run_sql calls execute concurrently against Neon. Credentials never enter the sandbox.",
  },
  {
    short: "Artifact",
    title: "Report is assembled",
    location: "App runtime → Sandbox",
    detail: "generate_report runs in the app runtime, then writes only the report artifact into /workspace.",
  },
  {
    short: "Respond",
    title: "Response streams",
    location: "Durable session",
    detail: "The answer and completion events are persisted, then session.waiting keeps the conversation resumable.",
  },
] as const;

type Tone = "blue" | "green" | "neutral" | "orange" | "purple";

type LaneEvent = {
  readonly chips?: readonly string[];
  readonly endStage?: number;
  readonly label: string;
  readonly meta?: string;
  readonly stage: number;
  readonly tone: Tone;
};

type Lane = {
  readonly boundary: string;
  readonly events: readonly LaneEvent[];
  readonly icon: LucideIcon;
  readonly label: string;
  readonly tone: Tone;
};

const LANES: readonly Lane[] = [
  {
    label: "Channel",
    boundary: "Request edge",
    icon: SparklesIcon,
    tone: "neutral",
    events: [
      { stage: 0, label: "user request", meta: "normalized", tone: "neutral" },
      { stage: 7, label: "assistant response", meta: "streamed", tone: "neutral" },
    ],
  },
  {
    label: "Durable workflow",
    boundary: "Eve runtime",
    icon: WorkflowIcon,
    tone: "blue",
    events: [
      {
        stage: 1,
        endStage: 7,
        label: "One durable turn",
        meta: "replayable · resumable · checkpointed",
        chips: ["step 1", "step 2", "step 3", "session.waiting"],
        tone: "blue",
      },
    ],
  },
  {
    label: "Agent + model",
    boundary: "Eve runtime",
    icon: SparklesIcon,
    tone: "blue",
    events: [
      { stage: 2, label: "decide", meta: "load skill", tone: "blue" },
      { stage: 4, label: "synthesize", meta: "use results", tone: "blue" },
      { stage: 6, label: "compose", meta: "final step", tone: "blue" },
    ],
  },
  {
    label: "Tool executor",
    boundary: "App runtime",
    icon: ServerCogIcon,
    tone: "purple",
    events: [
      {
        stage: 3,
        label: "semantic_discovery ×3",
        meta: "parallel calls",
        tone: "purple",
      },
      { stage: 5, label: "run_sql ×3", meta: "parallel calls", tone: "purple" },
      { stage: 6, label: "generate_report", meta: "typed tool", tone: "purple" },
    ],
  },
  {
    label: "Sandbox",
    boundary: "/workspace",
    icon: LockKeyholeIcon,
    tone: "orange",
    events: [
      {
        stage: 3,
        label: "Bash discovery",
        meta: "3 isolated commands",
        tone: "orange",
      },
      {
        stage: 6,
        label: "reports/brief.md",
        meta: "artifact only",
        tone: "orange",
      },
    ],
  },
  {
    label: "Warehouse",
    boundary: "Neon",
    icon: DatabaseIcon,
    tone: "green",
    events: [
      {
        stage: 5,
        label: "Read-only SQL",
        meta: "3 parallel queries",
        tone: "green",
      },
    ],
  },
];

const TONE_STYLES: Record<Tone, {
  readonly active: string;
  readonly badge: string;
  readonly dot: string;
  readonly icon: string;
}> = {
  neutral: {
    active: "border-[#f0f6fc] bg-[#21262d] shadow-[0_0_0_1px_#f0f6fc33]",
    badge: "border-[#6e7681] bg-[#21262d]",
    dot: "bg-[#f0f6fc]",
    icon: "text-[#c9d1d9]",
  },
  blue: {
    active: "border-[#58a6ff] bg-[#13233a] shadow-[0_0_0_1px_#58a6ff33]",
    badge: "border-[#1f6feb] bg-[#1f6feb1f]",
    dot: "bg-[#58a6ff]",
    icon: "text-[#79c0ff]",
  },
  purple: {
    active: "border-[#bc8cff] bg-[#2b1b3d] shadow-[0_0_0_1px_#bc8cff33]",
    badge: "border-[#8957e5] bg-[#8957e51f]",
    dot: "bg-[#bc8cff]",
    icon: "text-[#d2a8ff]",
  },
  orange: {
    active: "border-[#d29922] bg-[#2d2415] shadow-[0_0_0_1px_#d2992233]",
    badge: "border-[#9e6a03] bg-[#9e6a031f]",
    dot: "bg-[#d29922]",
    icon: "text-[#e3b341]",
  },
  green: {
    active: "border-[#3fb950] bg-[#142b1d] shadow-[0_0_0_1px_#3fb95033]",
    badge: "border-[#238636] bg-[#2386361f]",
    dot: "bg-[#3fb950]",
    icon: "text-[#56d364]",
  },
};

const LAST_STAGE = STAGES.length - 1;
const TIMELINE_COLUMNS = "164px repeat(8, minmax(128px, 1fr))";

export function RequestLifecycle() {
  const [stage, setStage] = useState(0);
  const [playing, setPlaying] = useState(false);
  const current = STAGES[stage];

  useEffect(() => {
    if (!playing) return;

    if (stage >= LAST_STAGE) {
      const stopTimer = window.setTimeout(() => setPlaying(false), 0);
      return () => window.clearTimeout(stopTimer);
    }

    const timer = window.setTimeout(() => setStage((value) => value + 1), 900);
    return () => window.clearTimeout(timer);
  }, [playing, stage]);

  function play() {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setStage(LAST_STAGE);
      setPlaying(false);
      return;
    }

    if (stage >= LAST_STAGE) setStage(0);
    setPlaying(true);
  }

  function selectStage(nextStage: number) {
    setPlaying(false);
    setStage(nextStage);
  }

  function stepStage(direction: -1 | 1) {
    setPlaying(false);
    setStage((value) => Math.max(0, Math.min(LAST_STAGE, value + direction)));
  }

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[#0d1117]" aria-label="Eve request lifecycle">
      <div className="shrink-0 border-b border-[#30363d] bg-[#010409] px-4 py-2 md:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <div className="mb-1 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6e7681]">
              <span className="size-1.5 rounded-full bg-[#58a6ff]" />
              Example request
            </div>
            <p className="truncate text-sm font-medium text-[#f0f6fc]">
              “Why did MRR fall this quarter, and which segments drove it?”
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Previous step"
              className="flex h-8 items-center gap-1 rounded-md border border-[#30363d] bg-[#161b22] px-2 text-xs font-medium text-[#c9d1d9] hover:border-[#8b949e] hover:bg-[#21262d] disabled:cursor-not-allowed disabled:opacity-40"
              disabled={stage === 0}
              onClick={() => stepStage(-1)}
            >
              <ChevronLeftIcon className="size-3.5" />
              <span className="hidden sm:inline">Previous</span>
            </button>
            {playing ? (
              <button
                type="button"
                className="flex h-8 items-center gap-2 rounded-md border border-[#30363d] bg-[#21262d] px-3 text-xs font-medium text-[#e6edf3] hover:border-[#8b949e] hover:bg-[#30363d]"
                onClick={() => setPlaying(false)}
              >
                <CirclePauseIcon className="size-3.5" />
                Pause
              </button>
            ) : (
              <button
                type="button"
                className="flex h-8 items-center gap-2 rounded-md border border-[#58a6ff] bg-[#1f6feb] px-3 text-xs font-medium text-white hover:bg-[#388bfd]"
                onClick={play}
              >
                {stage >= LAST_STAGE ? (
                  <RefreshCwIcon className="size-3.5" />
                ) : (
                  <PlayIcon className="size-3.5" fill="currentColor" />
                )}
                {stage >= LAST_STAGE ? "Replay" : "Play request"}
              </button>
            )}
            <button
              type="button"
              aria-label="Next step"
              className="flex h-8 items-center gap-1 rounded-md border border-[#30363d] bg-[#161b22] px-2 text-xs font-medium text-[#c9d1d9] hover:border-[#8b949e] hover:bg-[#21262d] disabled:cursor-not-allowed disabled:opacity-40"
              disabled={stage === LAST_STAGE}
              onClick={() => stepStage(1)}
            >
              <span className="hidden sm:inline">Next</span>
              <ChevronRightIcon className="size-3.5" />
            </button>
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] uppercase tracking-[0.08em] text-[#8b949e]">
          <Legend tone="blue" label="Eve orchestration" />
          <Legend tone="purple" label="App runtime" />
          <Legend tone="orange" label="Sandbox /workspace" />
          <Legend tone="green" label="External data" />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        <div className="min-w-[1188px]">
          <div
            className="sticky top-0 z-20 grid h-14 border-b border-[#30363d] bg-[#0d1117]/95 backdrop-blur"
            style={{ gridTemplateColumns: TIMELINE_COLUMNS }}
          >
            <div className="flex items-center border-r border-[#30363d] px-4 text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6e7681]">
              Execution lane
            </div>
            {STAGES.map((item, index) => {
              const isCurrent = index === stage;
              const isComplete = index < stage;
              return (
                <button
                  type="button"
                  key={item.short}
                  aria-pressed={isCurrent}
                  className="group relative flex flex-col items-center justify-center gap-1 border-r border-[#21262d] px-1 text-center"
                  onClick={() => selectStage(index)}
                >
                  <span
                    className={cn(
                      "flex size-5 items-center justify-center rounded-full border font-mono text-[11px] transition-colors",
                      isCurrent
                        ? "border-[#58a6ff] bg-[#1f6feb] text-white"
                        : isComplete
                          ? "border-[#238636] bg-[#142b1d] text-[#56d364]"
                          : "border-[#30363d] bg-[#161b22] text-[#6e7681] group-hover:border-[#6e7681] group-hover:text-[#c9d1d9]",
                    )}
                  >
                    {isComplete ? <CheckIcon className="size-2.5" /> : index + 1}
                  </span>
                  <span className={cn("text-[11px] font-medium", isCurrent ? "text-[#f0f6fc]" : "text-[#8b949e]")}>
                    {item.short}
                  </span>
                </button>
              );
            })}
          </div>

          {LANES.map((lane) => (
            <TimelineLane key={lane.label} lane={lane} currentStage={stage} onSelectStage={selectStage} />
          ))}
        </div>
      </div>

      <div className="flex min-h-12 shrink-0 items-center gap-3 border-t border-[#30363d] bg-[#010409] px-4 py-2 md:px-6" aria-live="polite">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-md border border-[#1f6feb] bg-[#1f6feb1f] text-[#79c0ff]">
          {stage === 3 ? (
            <FileSearchIcon className="size-3.5" />
          ) : stage === 5 ? (
            <DatabaseIcon className="size-3.5" />
          ) : (
            <WorkflowIcon className="size-3.5" />
          )}
        </span>
        <div className="min-w-0 text-xs">
          <span className="font-semibold text-[#f0f6fc]">{current.title}</span>
          <span className="mx-2 text-[#484f58]">·</span>
          <span className="text-[#8b949e]">{current.detail}</span>
        </div>
        <span className="ml-auto hidden shrink-0 rounded-full border border-[#30363d] bg-[#161b22] px-2 py-1 font-mono text-[11px] uppercase tracking-[0.08em] text-[#8b949e] md:inline">
          {current.location}
        </span>
      </div>
    </section>
  );
}

function TimelineLane({
  currentStage,
  lane,
  onSelectStage,
}: {
  readonly currentStage: number;
  readonly lane: Lane;
  readonly onSelectStage: (stage: number) => void;
}) {
  const Icon = lane.icon;
  const laneTone = TONE_STYLES[lane.tone];

  return (
    <div
      className="relative grid min-h-[76px] border-b border-[#21262d]"
      style={{ gridTemplateColumns: TIMELINE_COLUMNS }}
    >
      <div className="z-10 flex items-center gap-2 border-r border-[#30363d] bg-[#010409] px-3" style={{ gridColumn: 1, gridRow: 1 }}>
        <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-md border bg-[#161b22]", laneTone.badge, laneTone.icon)}>
          <Icon className="size-3.5" />
        </span>
        <div className="min-w-0">
          <div className="truncate text-[11px] font-semibold text-[#c9d1d9]">{lane.label}</div>
          <div className="truncate text-[11px] uppercase tracking-[0.07em] text-[#6e7681]">{lane.boundary}</div>
        </div>
      </div>

      {STAGES.map((item, index) => (
        <div
          key={item.short}
          className={cn(
            "border-r border-[#21262d] transition-colors",
            index === currentStage && "bg-[#161b22]",
          )}
          style={{ gridColumn: index + 2, gridRow: 1 }}
        />
      ))}

      {lane.events.map((event) => {
        const endStage = event.endStage ?? event.stage;
        const state = currentStage < event.stage
          ? "future"
          : currentStage > endStage
            ? "complete"
            : "active";
        const tone = TONE_STYLES[event.tone];

        return (
          <button
            type="button"
            key={`${event.stage}-${event.label}`}
            aria-pressed={state === "active"}
            className={cn(
              "relative z-10 m-1.5 flex min-h-[64px] min-w-0 flex-col justify-center rounded-md border border-[#30363d] bg-[#161b22] px-2 text-left transition-[opacity,border-color,background-color,box-shadow]",
              state === "future" && "opacity-35 hover:opacity-65",
              state === "complete" && "opacity-80 hover:opacity-100",
              state === "active" && tone.active,
            )}
            style={{
              gridColumn: `${event.stage + 2} / span ${endStage - event.stage + 1}`,
              gridRow: 1,
            }}
            onClick={() => onSelectStage(event.stage)}
          >
            <span className="flex min-w-0 items-center gap-1.5">
              <span className={cn("size-1.5 shrink-0 rounded-full", tone.dot)} />
              <span className="truncate font-mono text-[11px] font-semibold text-[#e6edf3]">{event.label}</span>
            </span>
            {event.meta ? (
              <span className="mt-1 truncate text-[11px] uppercase tracking-[0.07em] text-[#8b949e]">{event.meta}</span>
            ) : null}
            {event.chips ? (
              <span className="mt-1.5 flex flex-wrap gap-1">
                {event.chips.map((chip) => (
                  <span key={chip} className="rounded-sm border border-[#30363d] bg-[#0d1117] px-1.5 py-0.5 font-mono text-[11px] text-[#8b949e]">
                    {chip}
                  </span>
                ))}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

function Legend({ label, tone }: { readonly label: string; readonly tone: Tone }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={cn("size-1.5 rounded-full", TONE_STYLES[tone].dot)} />
      {label}
    </span>
  );
}
