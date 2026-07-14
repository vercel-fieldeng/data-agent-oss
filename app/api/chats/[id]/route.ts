import { NextRequest, NextResponse } from "next/server";

import { attachChatOwnerCookie, getChatOwner } from "@/lib/chat-owner";
import {
  deleteChat,
  getChat,
  isChatPersistenceEnabled,
  updateChat,
} from "@/lib/chat-store";

export const runtime = "nodejs";

export async function GET(request: NextRequest, context: RouteContext<"/api/chats/[id]">) {
  const owner = getChatOwner(request);
  const { id } = await context.params;

  if (!isChatPersistenceEnabled()) {
    return attachChatOwnerCookie(
      NextResponse.json({ error: "Chat persistence is not configured" }, { status: 404 }),
      owner,
    );
  }

  try {
    const chat = await getChat(owner.id, id);
    return attachChatOwnerCookie(
      chat
        ? NextResponse.json({ chat, persistence: "neon" })
        : NextResponse.json({ error: "Chat not found" }, { status: 404 }),
      owner,
    );
  } catch (error) {
    console.error("Failed to load chat", error);
    return attachChatOwnerCookie(
      NextResponse.json({ error: "Could not load the chat" }, { status: 500 }),
      owner,
    );
  }
}

export async function PUT(request: NextRequest, context: RouteContext<"/api/chats/[id]">) {
  const owner = getChatOwner(request);
  const { id } = await context.params;

  try {
    const body = await request.json();
    if (!isRecord(body)) {
      return attachChatOwnerCookie(
        NextResponse.json({ error: "Invalid request body" }, { status: 400 }),
        owner,
      );
    }

    if (!isChatPersistenceEnabled()) {
      return attachChatOwnerCookie(
        NextResponse.json({ chat: null, persistence: "disabled" }),
        owner,
      );
    }

    const chat = await updateChat(owner.id, id, {
      ...(Object.hasOwn(body, "events") ? { events: body.events } : {}),
      ...(Object.hasOwn(body, "messages") ? { messages: body.messages } : {}),
      ...(Object.hasOwn(body, "session") ? { session: body.session } : {}),
      ...(typeof body.title === "string" ? { title: body.title.slice(0, 120) } : {}),
    });

    return attachChatOwnerCookie(
      chat
        ? NextResponse.json({ chat, persistence: "neon" })
        : NextResponse.json({ error: "Chat not found" }, { status: 404 }),
      owner,
    );
  } catch (error) {
    console.error("Failed to update chat", error);
    return attachChatOwnerCookie(
      NextResponse.json({ error: "Could not update the chat" }, { status: 500 }),
      owner,
    );
  }
}

export async function DELETE(request: NextRequest, context: RouteContext<"/api/chats/[id]">) {
  const owner = getChatOwner(request);
  const { id } = await context.params;

  try {
    const deleted = isChatPersistenceEnabled() ? await deleteChat(owner.id, id) : false;
    return attachChatOwnerCookie(
      deleted
        ? new NextResponse(null, { status: 204 })
        : NextResponse.json({ error: "Chat not found" }, { status: 404 }),
      owner,
    );
  } catch (error) {
    console.error("Failed to delete chat", error);
    return attachChatOwnerCookie(
      NextResponse.json({ error: "Could not delete the chat" }, { status: 500 }),
      owner,
    );
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

