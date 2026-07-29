import { NextResponse } from "next/server";
import { PLAYBACK_COOKIE, playbackCookieOptions } from "@/app/lib/playback-session";
import { requestHasTrustedOrigin } from "@/app/lib/request-security";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!requestHasTrustedOrigin(request)) return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
  const response = NextResponse.json({ ok: true }, { headers: { "cache-control": "no-store" } });
  response.cookies.set(PLAYBACK_COOKIE, "", { ...playbackCookieOptions(), maxAge: 0 });
  return response;
}
