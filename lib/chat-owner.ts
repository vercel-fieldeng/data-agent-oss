import type { NextRequest, NextResponse } from "next/server";

const VISITOR_COOKIE = "compass_visitor_id";
const ONE_YEAR = 60 * 60 * 24 * 365;

export type ChatOwner = {
  readonly id: string;
  readonly shouldSetCookie: boolean;
};

export function getChatOwner(request: NextRequest): ChatOwner {
  const existing = request.cookies.get(VISITOR_COOKIE)?.value;

  return existing
    ? { id: existing, shouldSetCookie: false }
    : { id: crypto.randomUUID(), shouldSetCookie: true };
}

export function attachChatOwnerCookie(response: NextResponse, owner: ChatOwner): NextResponse {
  if (owner.shouldSetCookie) {
    response.cookies.set(VISITOR_COOKIE, owner.id, {
      httpOnly: true,
      maxAge: ONE_YEAR,
      path: "/",
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    });
  }

  return response;
}

