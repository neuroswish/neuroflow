import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  PLAYBACK_COOKIE,
  playbackAccess,
  playbackCookieOptions,
  type PlaybackSession,
} from "@/app/lib/playback-session";
import { sealSession, unsealSession } from "@/app/lib/session";

export const runtime = "nodejs";

export async function GET() {
  const cookieStore = await cookies();
  const session = await unsealSession<PlaybackSession>(cookieStore.get(PLAYBACK_COOKIE)?.value);
  if (!session || session.purpose !== "visitor_playback") {
    return NextResponse.json({ error: "not_authenticated" }, { status: 401, headers: { "cache-control": "no-store" } });
  }
  try {
    const token = await playbackAccess(session);
    const response = NextResponse.json(
      { accessToken: token.accessToken, expiresAt: token.expiresAt },
      { headers: { "cache-control": "no-store" } },
    );
    if (token.refreshToken !== session.refreshToken) {
      response.cookies.set(
        PLAYBACK_COOKIE,
        await sealSession({ ...session, refreshToken: token.refreshToken }),
        playbackCookieOptions(),
      );
    }
    return response;
  } catch {
    const response = NextResponse.json({ error: "reauthorize" }, { status: 401, headers: { "cache-control": "no-store" } });
    response.cookies.set(PLAYBACK_COOKIE, "", { ...playbackCookieOptions(), maxAge: 0 });
    return response;
  }
}
