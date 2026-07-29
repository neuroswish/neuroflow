import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  OAUTH_COOKIE,
  PLAYBACK_COOKIE,
  oauthCookieOptions,
  playbackCookieOptions,
  type PlaybackOAuthState,
  type PlaybackSession,
} from "@/app/lib/playback-session";
import { appendStatus } from "@/app/lib/request-security";
import { exchangeSpotifyCode } from "@/app/lib/spotify-server";
import { configuredAppUrl, sealSession, unsealSession } from "@/app/lib/session";

export const runtime = "nodejs";

function equalState(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const cookieStore = await cookies();
  const oauth = await unsealSession<PlaybackOAuthState>(cookieStore.get(OAUTH_COOKIE)?.value);
  const fallback = "/";
  const returnTo = oauth?.returnTo || fallback;
  const fail = (reason: string) => {
    const response = NextResponse.redirect(appendStatus(returnTo, "playback", reason));
    response.cookies.set(OAUTH_COOKIE, "", { ...oauthCookieOptions(), maxAge: 0 });
    response.headers.set("cache-control", "no-store");
    return response;
  };
  if (requestUrl.searchParams.get("error")) return fail("denied");
  const code = requestUrl.searchParams.get("code");
  const state = requestUrl.searchParams.get("state");
  if (
    !code || !state || !oauth || oauth.purpose !== "visitor_playback_oauth" ||
    Date.now() - oauth.issuedAt > 10 * 60 * 1000 || !equalState(state, oauth.state)
  ) return fail("invalid-state");
  try {
    const redirectUri = `${configuredAppUrl()}/api/spotify/playback/callback`;
    const token = await exchangeSpotifyCode(code, redirectUri, oauth.verifier);
    const session: PlaybackSession = {
      purpose: "visitor_playback",
      refreshToken: token.refreshToken,
      authorizedAt: Date.now(),
    };
    const response = NextResponse.redirect(appendStatus(returnTo, "playback", "connected"));
    response.cookies.set(PLAYBACK_COOKIE, await sealSession(session), playbackCookieOptions());
    response.cookies.set(OAUTH_COOKIE, "", { ...oauthCookieOptions(), maxAge: 0 });
    response.headers.set("cache-control", "no-store");
    return response;
  } catch {
    return fail("authorization-failed");
  }
}
