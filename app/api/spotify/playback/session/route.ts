import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { PLAYBACK_COOKIE, type PlaybackSession } from "@/app/lib/playback-session";
import { unsealSession } from "@/app/lib/session";

export const runtime = "nodejs";

export async function GET() {
  const cookieStore = await cookies();
  const session = await unsealSession<PlaybackSession>(cookieStore.get(PLAYBACK_COOKIE)?.value);
  const authenticated = Boolean(
    session?.purpose === "visitor_playback" &&
    session.refreshToken &&
    Date.now() - session.authorizedAt < 185 * 24 * 60 * 60 * 1000,
  );
  return NextResponse.json({ authenticated }, { headers: { "cache-control": "no-store" } });
}
