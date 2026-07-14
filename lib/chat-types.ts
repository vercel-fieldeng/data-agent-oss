import type { HandleMessageStreamEvent, SessionState } from "eve/client";
import type { EveMessage } from "eve/react";

export type ChatSummary = {
  readonly id: string;
  readonly title: string;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type SavedChat = ChatSummary & {
  readonly events: readonly HandleMessageStreamEvent[];
  readonly messages: readonly EveMessage[];
  readonly session?: SessionState;
};

export type ChatListResponse = {
  readonly chats: readonly ChatSummary[];
  readonly persistence: "neon" | "disabled";
};

