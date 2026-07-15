import { neon } from "@neondatabase/serverless";

type ConversationSource = "slack" | "web";
type MessageRole = "assistant" | "user";

type StoredMessageInput = {
  readonly id: string;
  readonly role: MessageRole;
  readonly authorId?: string;
  readonly externalMessageId?: string;
  readonly sequenceIndex?: number;
  readonly text: string;
  readonly content: unknown;
  readonly occurredAt?: string;
};

type ConversationInput = {
  readonly id: string;
  readonly source: ConversationSource;
  readonly ownerId: string;
  readonly title: string;
  readonly externalChannelId?: string;
  readonly externalThreadId?: string;
  readonly sessionId?: string;
};

let initialization: Promise<void> | undefined;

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
        CREATE TABLE IF NOT EXISTS compass_conversations (
          id TEXT PRIMARY KEY,
          source TEXT NOT NULL CHECK (source IN ('web', 'slack')),
          owner_id TEXT NOT NULL,
          title TEXT NOT NULL DEFAULT '',
          external_channel_id TEXT,
          external_thread_id TEXT,
          session_id TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS compass_conversations_owner_updated_idx
        ON compass_conversations (owner_id, updated_at DESC)
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS compass_conversations_external_thread_idx
        ON compass_conversations (source, external_channel_id, external_thread_id)
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS compass_messages (
          id TEXT PRIMARY KEY,
          conversation_id TEXT NOT NULL REFERENCES compass_conversations(id) ON DELETE CASCADE,
          role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
          author_id TEXT,
          external_message_id TEXT,
          sequence_index INTEGER,
          body_text TEXT NOT NULL DEFAULT '',
          content JSONB NOT NULL DEFAULT '{}'::jsonb,
          occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        ALTER TABLE compass_messages
        ADD COLUMN IF NOT EXISTS sequence_index INTEGER
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS compass_messages_conversation_order_idx
        ON compass_messages (conversation_id, sequence_index, occurred_at, created_at)
      `;
      await sql`
        CREATE UNIQUE INDEX IF NOT EXISTS compass_messages_external_id_idx
        ON compass_messages (conversation_id, external_message_id)
        WHERE external_message_id IS NOT NULL
      `;
    })().catch((error) => {
      initialization = undefined;
      throw error;
    });
  }

  await initialization;
}

async function upsertConversation(input: ConversationInput): Promise<void> {
  await ensureSchema();
  const sql = getSql();
  await sql.query(
    `INSERT INTO compass_conversations (
       id, source, owner_id, title, external_channel_id, external_thread_id, session_id
     ) VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (id) DO UPDATE SET
       title = CASE
         WHEN EXCLUDED.title = '' THEN compass_conversations.title
         ELSE EXCLUDED.title
       END,
       external_channel_id = COALESCE(EXCLUDED.external_channel_id, compass_conversations.external_channel_id),
       external_thread_id = COALESCE(EXCLUDED.external_thread_id, compass_conversations.external_thread_id),
       session_id = COALESCE(EXCLUDED.session_id, compass_conversations.session_id),
       updated_at = NOW()`,
    [
      input.id,
      input.source,
      input.ownerId,
      input.title,
      input.externalChannelId ?? null,
      input.externalThreadId ?? null,
      input.sessionId ?? null,
    ],
  );
}

async function upsertMessages(
  conversationId: string,
  messages: readonly StoredMessageInput[],
): Promise<void> {
  if (messages.length === 0) return;

  const sql = getSql();
  await sql.query(
    `INSERT INTO compass_messages (
       id, conversation_id, role, author_id, external_message_id, sequence_index,
       body_text, content, occurred_at
     )
     SELECT
       row.id,
       $1,
       row.role,
       row.author_id,
       row.external_message_id,
       row.sequence_index,
       row.body_text,
       row.content,
       COALESCE(row.occurred_at, NOW())
     FROM jsonb_to_recordset($2::jsonb) AS row(
       id TEXT,
       role TEXT,
       author_id TEXT,
       external_message_id TEXT,
       sequence_index INTEGER,
       body_text TEXT,
       content JSONB,
       occurred_at TIMESTAMPTZ
     )
     ON CONFLICT (id) DO UPDATE SET
       role = EXCLUDED.role,
       author_id = EXCLUDED.author_id,
       external_message_id = EXCLUDED.external_message_id,
       sequence_index = EXCLUDED.sequence_index,
       body_text = EXCLUDED.body_text,
       content = EXCLUDED.content,
       updated_at = NOW()`,
    [conversationId, JSON.stringify(messages.map(toDatabaseMessage))],
  );
}

export async function syncWebConversation(input: {
  readonly chatId: string;
  readonly ownerId: string;
  readonly title: string;
  readonly sessionId?: string;
  readonly messages: unknown;
}): Promise<void> {
  const conversationId = `web:${input.chatId}`;
  const messages = webMessages(input.chatId, input.ownerId, input.messages);

  await upsertConversation({
    id: conversationId,
    source: "web",
    ownerId: input.ownerId,
    title: input.title,
    sessionId: input.sessionId,
  });
  await upsertMessages(conversationId, messages);

  const sql = getSql();
  const retainedIds = messages.map((message) => message.id);
  await sql.query(
    `DELETE FROM compass_messages
     WHERE conversation_id = $1
       AND NOT (id = ANY($2::text[]))`,
    [conversationId, retainedIds],
  );
}

export async function deleteWebConversation(input: {
  readonly chatId: string;
  readonly ownerId: string;
}): Promise<void> {
  await ensureSchema();
  const sql = getSql();
  await sql.query(
    `DELETE FROM compass_conversations
     WHERE id = $1 AND owner_id = $2 AND source = 'web'`,
    [`web:${input.chatId}`, input.ownerId],
  );
}

export async function saveSlackUserMessage(input: {
  readonly teamId?: string;
  readonly channelId: string;
  readonly threadTs: string;
  readonly messageTs: string;
  readonly authorId?: string;
  readonly text: string;
  readonly markdown: string;
  readonly attachments: unknown;
}): Promise<void> {
  const conversationId = slackConversationId(input);
  await upsertConversation({
    id: conversationId,
    source: "slack",
    ownerId: `slack:${input.teamId ?? "unknown"}`,
    title: firstLine(input.markdown),
    externalChannelId: input.channelId,
    externalThreadId: input.threadTs,
  });
  await upsertMessages(conversationId, [
    {
      id: slackMessageId(input.teamId, input.channelId, input.messageTs),
      role: "user",
      authorId: input.authorId,
      externalMessageId: input.messageTs,
      text: input.text,
      content: {
        id: input.messageTs,
        role: "user",
        text: input.text,
        markdown: input.markdown,
        attachments: input.attachments,
        authorId: input.authorId ?? null,
      },
      occurredAt: slackTimestamp(input.messageTs),
    },
  ]);
}

export async function saveSlackAssistantMessage(input: {
  readonly teamId?: string;
  readonly channelId: string;
  readonly threadTs: string;
  readonly messageTs: string;
  readonly sessionId: string;
  readonly text: string;
  readonly finishReason: string;
}): Promise<void> {
  const conversationId = slackConversationId(input);
  await upsertConversation({
    id: conversationId,
    source: "slack",
    ownerId: `slack:${input.teamId ?? "unknown"}`,
    title: firstLine(input.text),
    externalChannelId: input.channelId,
    externalThreadId: input.threadTs,
    sessionId: input.sessionId,
  });
  await upsertMessages(conversationId, [
    {
      id: slackMessageId(input.teamId, input.channelId, input.messageTs),
      role: "assistant",
      authorId: "data-agent-demo",
      externalMessageId: input.messageTs,
      text: input.text,
      content: {
        id: input.messageTs,
        role: "assistant",
        text: input.text,
        finishReason: input.finishReason,
      },
      occurredAt: slackTimestamp(input.messageTs),
    },
  ]);
}

function webMessages(
  chatId: string,
  ownerId: string,
  value: unknown,
): readonly StoredMessageInput[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((item, sequenceIndex) => {
    if (!isRecord(item) || (item.role !== "user" && item.role !== "assistant")) {
      return [];
    }
    if (typeof item.id !== "string" || item.id.length === 0) return [];

    return [
      {
        id: `web:${chatId}:${item.id}`,
        role: item.role,
        authorId: item.role === "user" ? ownerId : "data-agent",
        externalMessageId: item.id,
        sequenceIndex,
        text: textFromMessageParts(item.parts),
        content: item,
      },
    ];
  });
}

function textFromMessageParts(value: unknown): string {
  if (!Array.isArray(value)) return "";
  return value
    .flatMap((part) =>
      isRecord(part) && part.type === "text" && typeof part.text === "string"
        ? [part.text]
        : [],
    )
    .join("\n\n")
    .trim();
}

function slackConversationId(input: {
  readonly teamId?: string;
  readonly channelId: string;
  readonly threadTs: string;
}): string {
  return `slack:${input.teamId ?? "unknown"}:${input.channelId}:${input.threadTs}`;
}

function slackMessageId(teamId: string | undefined, channelId: string, messageTs: string) {
  return `slack:${teamId ?? "unknown"}:${channelId}:${messageTs}`;
}

function slackTimestamp(value: string): string | undefined {
  const milliseconds = Number.parseFloat(value) * 1000;
  if (!Number.isFinite(milliseconds)) return undefined;
  return new Date(milliseconds).toISOString();
}

function firstLine(value: string): string {
  return value
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .find(Boolean)
    ?.slice(0, 120) ?? "Slack conversation";
}

function toDatabaseMessage(message: StoredMessageInput) {
  return {
    id: message.id,
    role: message.role,
    author_id: message.authorId ?? null,
    external_message_id: message.externalMessageId ?? null,
    sequence_index: message.sequenceIndex ?? null,
    body_text: message.text,
    content: message.content,
    occurred_at: message.occurredAt ?? null,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
