import { NextResponse } from "next/server";
import { OAUTH_COOKIE, PLAYBACK_SCOPES, oauthCookieOptions, type PlaybackOAuthState } from "@/app/lib/playback-session";
import { configuredAppUrl, pkceChallenge, randomToken, safeReturnTo, sealSession } from "@/app/lib/session";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const clientId = process.env.SPOTIFY_CLIENT_ID?.trim();
  if (!clientId) return NextResponse.redirect(new URL("/?playback=not-configured", configuredAppUrl()));
  const requestUrl = new URL(request.url);
  const returnTo = safeReturnTo(requestUrl.searchParams.get("returnTo"));
  const state = randomToken();
  const verifier = randomToken(64);
  const payload: PlaybackOAuthState = {
    purpose: "visitor_playback_oauth",
    state,
    verifier,
    returnTo,
    issuedAt: Date.now(),
  };
  const base = configuredAppUrl();
  const redirectUri = `${base}/api/spotify/playback/callback`;
  const authorize = new URL("https://accounts.spotify.com/authorize");
  authorize.search = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: redirectUri,
    scope: PLAYBACK_SCOPES.join(" "),
    state,
    code_challenge_method: "S256",
    code_challenge: await pkceChallenge(verifier),
  }).toString();
  const response = NextResponse.redirect(authorize);
  response.cookies.set(OAUTH_COOKIE, await sealSession(payload), oauthCookieOptions());
  response.headers.set("cache-control", "no-store");
  return response;
}
