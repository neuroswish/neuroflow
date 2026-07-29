import "server-only";

import { createHash } from "node:crypto";
import { refreshSpotifyAccessToken } from "./spotify-server";

export const OAUTH_COOKIE = "neuroflow_oauth_state";
export const PLAYBACK_COOKIE = "neuroflow_playback_session";
export const PLAYBACK_SCOPES = [
  "streaming",
  "user-read-email",
  "user-read-private",
  "user-modify-playback-state",
] as const;

export type PlaybackSession = {
  purpose: "visitor_playback";
  refreshToken: string;
  authorizedAt: number;
};

export type PlaybackOAuthState = {
  purpose: "visitor_playback_oauth";
  state: string;
  verifier: string;
  returnTo: string;
  issuedAt: number;
};

type CachedAccess = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
};

const accessCache = new Map<string, CachedAccess>();

function cacheKey(refreshToken: string) {
  return createHash("sha256").update(refreshToken).digest("hex");
}

export async function playbackAccess(session: PlaybackSession) {
  const key = cacheKey(session.refreshToken);
  const cached = accessCache.get(key);
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached;
  const refreshed = await refreshSpotifyAccessToken(session.refreshToken);
  const value: CachedAccess = {
    accessToken: refreshed.accessToken,
    refreshToken: refreshed.refreshToken,
    expiresAt: Date.now() + refreshed.expiresIn * 1000,
  };
  accessCache.set(key, value);
  if (refreshed.refreshToken !== session.refreshToken) accessCache.set(cacheKey(refreshed.refreshToken), value);
  return value;
}

export function secureCookies() {
  return process.env.NODE_ENV === "production";
}

export function playbackCookieOptions() {
  return {
    httpOnly: true,
    secure: secureCookies(),
    sameSite: "lax" as const,
    path: "/",
    maxAge: 60 * 60 * 24 * 180,
  };
}

export function oauthCookieOptions() {
  return {
    httpOnly: true,
    secure: secureCookies(),
    sameSite: "lax" as const,
    path: "/api/spotify/playback",
    maxAge: 60 * 10,
  };
}
