import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  PLAYBACK_COOKIE,
  playbackAccess,
  playbackCookieOptions,
  type PlaybackSession,
} from "@/app/lib/playback-session";
import { requestHasTrustedOrigin } from "@/app/lib/request-security";
import { spotifyApi } from "@/app/lib/spotify-server";
import { sealSession, unsealSession } from "@/app/lib/session";

export const runtime = "nodejs";

type PlayBody = { deviceId?: string; uri?: string };

export async function POST(request: Request) {
  if (!requestHasTrustedOrigin(request)) return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
  let body: PlayBody;
  try {
    body = await request.json() as PlayBody;
  } catch {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }
  if (!body.deviceId || !/^[A-Za-z0-9_-]{8,128}$/.test(body.deviceId) || !body.uri || !/^spotify:track:[A-Za-z0-9]+$/.test(body.uri)) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }
  const cookieStore = await cookies();
  const session = await unsealSession<PlaybackSession>(cookieStore.get(PLAYBACK_COOKIE)?.value);
  if (!session || session.purpose !== "visitor_playback") {
    return NextResponse.json({ error: "not_authenticated" }, { status: 401 });
  }
  try {
    const token = await playbackAccess(session);
    await spotifyApi("/me/player", token.accessToken, {
      method: "PUT",
      body: JSON.stringify({ device_ids: [body.deviceId], play: false }),
    });
    await spotifyApi(`/me/player/play?device_id=${encodeURIComponent(body.deviceId)}`, token.accessToken, {
      method: "PUT",
      body: JSON.stringify({ uris: [body.uri] }),
    });
    const response = new NextResponse(null, { status: 204, headers: { "cache-control": "no-store" } });
    if (token.refreshToken !== session.refreshToken) {
      response.cookies.set(
        PLAYBACK_COOKIE,
        await sealSession({ ...session, refreshToken: token.refreshToken }),
        playbackCookieOptions(),
      );
    }
    return response;
  } catch (error) {
    const status = error && typeof error === "object" && "status" in error && typeof error.status === "number" ? error.status : 502;
    const response = NextResponse.json(
      { error: status === 403 ? "beta_or_account_restricted" : status === 401 ? "reauthorize" : "playback_failed" },
      { status: status === 401 ? 401 : status === 403 ? 403 : 502, headers: { "cache-control": "no-store" } },
    );
    if (status === 401) response.cookies.set(PLAYBACK_COOKIE, "", { ...playbackCookieOptions(), maxAge: 0 });
    return response;
  }
}
