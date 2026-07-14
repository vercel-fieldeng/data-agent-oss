import { NextRequest, NextResponse } from "next/server";

import { attachChatOwnerCookie, getChatOwner } from "@/lib/chat-owner";
import {
  createChat,
  isChatPersistenceEnabled,
  listChats,
} from "@/lib/chat-store";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const owner = getChatOwner(request);
  const persistence = isChatPersistenceEnabled() ? "neon" : "disabled";

  try {
    const chats = persistence === "neon" ? await listChats(owner.id) : [];
    return attachChatOwnerCookie(NextResponse.json({ chats, persistence }), owner);
  } catch (error) {
    console.error("Failed to list chats", error);
    return attachChatOwnerCookie(
      NextResponse.json({ error: "Could not load chat history" }, { status: 500 }),
      owner,
    );
  }
}

export async function POST(request: NextRequest) {
  const owner = getChatOwner(request);

  try {
    const body = await request.json();
    if (!isRecord(body) || typeof body.id !== "string" || typeof body.title !== "string") {
      return attachChatOwnerCookie(
        NextResponse.json({ error: "id and title are required" }, { status: 400 }),
        owner,
      );
    }

    if (!isChatPersistenceEnabled()) {
      return attachChatOwnerCookie(
        NextResponse.json({ chat: null, persistence: "disabled" }),
        owner,
      );
    }

    const chat = await createChat({
      id: body.id,
      ownerId: owner.id,
      title: body.title.slice(0, 120),
      events: body.events,
      messages: body.messages,
      session: body.session,
    });
    if (!chat) {
      return attachChatOwnerCookie(
        NextResponse.json({ error: "Chat id is already in use" }, { status: 409 }),
        owner,
      );
    }

    return attachChatOwnerCookie(
      NextResponse.json({ chat, persistence: "neon" }, { status: 201 }),
      owner,
    );
  } catch (error) {
    console.error("Failed to create chat", error);
    return attachChatOwnerCookie(
      NextResponse.json({ error: "Could not save the chat" }, { status: 500 }),
      owner,
    );
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

