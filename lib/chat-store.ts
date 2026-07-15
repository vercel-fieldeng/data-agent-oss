import "server-only";

import { neon } from "@neondatabase/serverless";

import type { ChatSummary, SavedChat } from "@/lib/chat-types";
import {
  deleteWebConversation,
  syncWebConversation,
} from "@/lib/conversation-store";

type JsonObject = Record<string, unknown>;

type ChatRow = {
  readonly id: string;
  readonly title: string;
  readonly events?: unknown;
  readonly messages?: unknown;
  readonly session?: unknown;
  readonly created_at: Date | string;
  readonly updated_at: Date | string;
};

export type ChatUpdate = {
  readonly events?: unknown;
  readonly messages?: unknown;
  readonly session?: unknown;
  readonly title?: string;
};

let initialization: Promise<void> | undefined;

export function isChatPersistenceEnabled(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

function getSql() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured");
  }

  return neon(connectionString);
}

async function ensureSchema(): Promise<void> {
  if (!initialization) {
    const sql = getSql();
    initialization = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS compass_chats (
          id TEXT PRIMARY KEY,
          owner_id TEXT NOT NULL,
          title TEXT NOT NULL,
          events JSONB NOT NULL DEFAULT '[]'::jsonb,
          session JSONB,
          messages JSONB NOT NULL DEFAULT '[]'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS compass_chats_owner_updated_idx
        ON compass_chats (owner_id, updated_at DESC)
      `;
    })().catch((error) => {
      initialization = undefined;
      throw error;
    });
  }

  await initialization;
}

export async function listChats(ownerId: string): Promise<readonly ChatSummary[]> {
  await ensureSchema();
  const sql = getSql();
  const rows = await sql.query(
    `SELECT id, title, created_at, updated_at
     FROM compass_chats
     WHERE owner_id = $1
     ORDER BY updated_at DESC
     LIMIT 15`,
    [ownerId],
  );

  return (rows as ChatRow[]).map(toSummary);
}

export async function getChat(ownerId: string, id: string): Promise<SavedChat | undefined> {
  await ensureSchema();
  const sql = getSql();
  const rows = await sql.query(
    `SELECT id, title, events, session, messages, created_at, updated_at
     FROM compass_chats
     WHERE owner_id = $1 AND id = $2
     LIMIT 1`,
    [ownerId, id],
  );
  const row = (rows as ChatRow[])[0];
  return row ? toSavedChat(row) : undefined;
}

export async function createChat(input: {
  readonly id: string;
  readonly ownerId: string;
  readonly title: string;
  readonly events?: unknown;
  readonly messages?: unknown;
  readonly session?: unknown;
}): Promise<SavedChat | undefined> {
  await ensureSchema();
  const sql = getSql();
  const rows = await sql.query(
    `INSERT INTO compass_chats (id, owner_id, title, events, session, messages)
     VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6::jsonb)
     ON CONFLICT (id) DO UPDATE SET
       title = EXCLUDED.title,
       events = EXCLUDED.events,
       session = EXCLUDED.session,
       messages = EXCLUDED.messages,
       updated_at = NOW()
     WHERE compass_chats.owner_id = EXCLUDED.owner_id
     RETURNING id, title, events, session, messages, created_at, updated_at`,
    [
      input.id,
      input.ownerId,
      input.title,
      asJson(input.events ?? []),
      input.session === undefined ? null : asJson(input.session),
      asJson(input.messages ?? []),
    ],
  );
  const row = (rows as ChatRow[])[0];
  if (row) {
    await syncWebConversation({
      chatId: input.id,
      ownerId: input.ownerId,
      title: input.title,
      sessionId: sessionId(input.session),
      messages: input.messages ?? [],
    });
  }
  return row ? toSavedChat(row) : undefined;
}

export async function updateChat(
  ownerId: string,
  id: string,
  update: ChatUpdate,
): Promise<SavedChat | undefined> {
  await ensureSchema();
  const sql = getSql();
  const hasEvents = Object.hasOwn(update, "events");
  const hasMessages = Object.hasOwn(update, "messages");
  const hasSession = Object.hasOwn(update, "session");
  const hasTitle = Object.hasOwn(update, "title");
  const rows = await sql.query(
    `UPDATE compass_chats SET
       title = CASE WHEN $3 THEN $4 ELSE title END,
       events = CASE WHEN $5 THEN $6::jsonb ELSE events END,
       session = CASE WHEN $7 THEN $8::jsonb ELSE session END,
       messages = CASE WHEN $9 THEN $10::jsonb ELSE messages END,
       updated_at = NOW()
     WHERE owner_id = $1 AND id = $2
     RETURNING id, title, events, session, messages, created_at, updated_at`,
    [
      ownerId,
      id,
      hasTitle,
      update.title ?? "",
      hasEvents,
      asJson(update.events ?? []),
      hasSession,
      update.session === undefined ? null : asJson(update.session),
      hasMessages,
      asJson(update.messages ?? []),
    ],
  );
  const row = (rows as ChatRow[])[0];
  if (row && hasMessages) {
    await syncWebConversation({
      chatId: id,
      ownerId,
      title: hasTitle && update.title ? update.title : row.title,
      sessionId: sessionId(hasSession ? update.session : row.session),
      messages: update.messages ?? [],
    });
  }
  return row ? toSavedChat(row) : undefined;
}

export async function deleteChat(ownerId: string, id: string): Promise<boolean> {
  await ensureSchema();
  const sql = getSql();
  const rows = await sql.query(
    `DELETE FROM compass_chats
     WHERE owner_id = $1 AND id = $2
     RETURNING id`,
    [ownerId, id],
  );
  if (rows.length > 0) {
    await deleteWebConversation({ chatId: id, ownerId });
  }
  return rows.length > 0;
}

function asJson(value: unknown): string {
  return JSON.stringify(value);
}

function toSummary(row: ChatRow): ChatSummary {
  return {
    id: row.id,
    title: row.title,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function toSavedChat(row: ChatRow): SavedChat {
  const summary = toSummary(row);
  return {
    ...summary,
    events: asArray(row.events) as SavedChat["events"],
    messages: asArray(row.messages) as SavedChat["messages"],
    ...(isObject(row.session)
      ? { session: row.session as unknown as SavedChat["session"] }
      : {}),
  };
}

function asArray(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function sessionId(value: unknown): string | undefined {
  if (!isObject(value)) return undefined;
  return typeof value.sessionId === "string" ? value.sessionId : undefined;
}
