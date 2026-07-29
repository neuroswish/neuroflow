import "server-only";

import { createHash } from "node:crypto";
import { unstable_cache } from "next/cache";
import { demoCatalog } from "./demo-catalog";
import type { PublicCatalog, PublicNowPlaying, PublicTrack } from "./types";

const SPOTIFY_API = "https://api.spotify.com/v1";
const SPOTIFY_ACCOUNTS = "https://accounts.spotify.com/api/token";
const PAGE_SIZE = 50;
const MAX_TRACKS = 10_000;

type SpotifyTokenResponse = {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  error?: string;
  error_description?: string;
};

type SpotifyImage = { url?: string; width?: number | null; height?: number | null };

type SpotifyTrack = {
  id?: string | null;
  uri?: string | null;
  name?: string;
  duration_ms?: number;
  explicit?: boolean;
  is_local?: boolean;
  artists?: Array<{ name?: string }>;
  external_urls?: { spotify?: string };
  album?: {
    name?: string;
    release_date?: string;
    images?: SpotifyImage[];
  };
};

type SavedTrackItem = { added_at?: string; track?: SpotifyTrack | null };

type SavedTracksPage = {
  items?: SavedTrackItem[];
  next?: string | null;
  total?: number;
};

type CurrentlyPlayingResponse = {
  is_playing?: boolean;
  progress_ms?: number | null;
  timestamp?: number;
  currently_playing_type?: string;
  item?: (SpotifyTrack & { type?: string }) | null;
};

export class SpotifyServerError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly reason?: string,
  ) {
    super(message);
    this.name = "SpotifyServerError";
  }
}

function credentials() {
  return {
    clientId: process.env.SPOTIFY_CLIENT_ID?.trim() ?? "",
    clientSecret: process.env.SPOTIFY_CLIENT_SECRET?.trim() ?? "",
    ownerRefreshToken: process.env.SPOTIFY_OWNER_REFRESH_TOKEN?.trim() ?? "",
  };
}

export function spotifyIsConfigured() {
  const value = credentials();
  return Boolean(value.clientId && value.clientSecret && value.ownerRefreshToken);
}

function parseRetryAfter(value: string | null, attempt: number) {
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, 30_000);
  return Math.min(750 * 2 ** attempt, 8_000) + Math.floor(Math.random() * 250);
}

async function spotifyFetch(url: string, init: RequestInit, attempt = 0): Promise<Response> {
  const response = await fetch(url, { ...init, cache: "no-store" });
  if (response.status === 429 && attempt < 3) {
    await new Promise((resolve) => setTimeout(resolve, parseRetryAfter(response.headers.get("retry-after"), attempt)));
    return spotifyFetch(url, init, attempt + 1);
  }
  return response;
}

async function responseError(response: Response) {
  let reason: string | undefined;
  let message = `Spotify returned ${response.status}`;
  try {
    const body = await response.json() as {
      error?: string | { message?: string; reason?: string };
      error_description?: string;
    };
    if (typeof body.error === "string") {
      reason = body.error;
      message = body.error_description || body.error;
    } else if (body.error) {
      reason = body.error.reason;
      message = body.error.message || message;
    }
  } catch {
    // Spotify occasionally returns an empty error response.
  }
  return new SpotifyServerError(message, response.status, reason);
}

export async function refreshSpotifyAccessToken(refreshToken: string) {
  const { clientId, clientSecret } = credentials();
  if (!clientId || !clientSecret) throw new SpotifyServerError("Spotify application credentials are missing");
  const response = await spotifyFetch(SPOTIFY_ACCOUNTS, {
    method: "POST",
    headers: {
      authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refreshToken }),
  });
  if (!response.ok) throw await responseError(response);
  const body = await response.json() as SpotifyTokenResponse;
  if (!body.access_token) throw new SpotifyServerError("Spotify did not return an access token");
  return {
    accessToken: body.access_token,
    expiresIn: Math.max(60, body.expires_in ?? 3600),
    refreshToken: body.refresh_token || refreshToken,
  };
}

let ownerAccessCache: { accessToken: string; expiresAt: number } | null = null;

async function ownerAccessToken() {
  if (ownerAccessCache && ownerAccessCache.expiresAt > Date.now() + 60_000) return ownerAccessCache.accessToken;
  const { ownerRefreshToken } = credentials();
  const refreshed = await refreshSpotifyAccessToken(ownerRefreshToken);
  ownerAccessCache = {
    accessToken: refreshed.accessToken,
    expiresAt: Date.now() + refreshed.expiresIn * 1000,
  };
  return refreshed.accessToken;
}

export async function exchangeSpotifyCode(code: string, redirectUri: string, verifier: string) {
  const { clientId, clientSecret } = credentials();
  if (!clientId || !clientSecret) throw new SpotifyServerError("Spotify application credentials are missing");
  const response = await spotifyFetch(SPOTIFY_ACCOUNTS, {
    method: "POST",
    headers: {
      authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      code_verifier: verifier,
    }),
  });
  if (!response.ok) throw await responseError(response);
  const body = await response.json() as SpotifyTokenResponse;
  if (!body.access_token || !body.refresh_token) throw new SpotifyServerError("Spotify authorization did not return a complete session");
  return {
    accessToken: body.access_token,
    expiresIn: Math.max(60, body.expires_in ?? 3600),
    refreshToken: body.refresh_token,
  };
}

export async function spotifyApi(pathOrUrl: string, accessToken: string, init: RequestInit = {}) {
  const url = pathOrUrl.startsWith("https://") ? pathOrUrl : `${SPOTIFY_API}${pathOrUrl}`;
  const headers = new Headers(init.headers);
  headers.set("authorization", `Bearer ${accessToken}`);
  if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  const response = await spotifyFetch(url, { ...init, headers });
  if (!response.ok) throw await responseError(response);
  return response;
}

function durationLabel(durationMs: number) {
  const seconds = Math.max(0, Math.round(durationMs / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function stableLocalId(item: SavedTrackItem) {
  const track = item.track;
  return `local-${createHash("sha256")
    .update(`${track?.uri ?? ""}|${track?.name ?? ""}|${item.added_at ?? ""}`)
    .digest("hex")
    .slice(0, 20)}`;
}

export function mapSavedTrack(item: SavedTrackItem): PublicTrack | null {
  const track = item.track;
  if (!track?.name) return null;
  const durationMs = Math.max(0, track.duration_ms ?? 0);
  const releaseDate = track.album?.release_date?.trim() || "";
  const parsedYear = Number(releaseDate.slice(0, 4));
  const id = track.id || stableLocalId(item);
  const uri = track.uri?.startsWith("spotify:track:") ? track.uri : null;
  const spotifyUrl = track.external_urls?.spotify || (track.id ? `https://open.spotify.com/track/${track.id}` : null);
  return {
    id,
    uri,
    title: track.name,
    duration: durationLabel(durationMs),
    durationMs,
    year: Number.isFinite(parsedYear) ? parsedYear : 0,
    releaseDate,
    project: track.album?.name?.trim() || "Unknown album",
    coverUrl: track.album?.images?.find((image) => image.url)?.url ?? null,
    artists: (track.artists ?? []).map((artist) => artist.name?.trim()).filter((name): name is string => Boolean(name)),
    spotifyUrl,
    addedAt: item.added_at || new Date(0).toISOString(),
    explicit: Boolean(track.explicit),
    playable: Boolean(uri && !track.is_local),
  };
}

async function fetchOwnerCatalog(): Promise<PublicCatalog> {
  const accessToken = await ownerAccessToken();
  const tracks: PublicTrack[] = [];
  let next: string | null = `${SPOTIFY_API}/me/tracks?limit=${PAGE_SIZE}&offset=0`;
  let total = 0;
  while (next && tracks.length < MAX_TRACKS) {
    const response = await spotifyApi(next, accessToken);
    const page = await response.json() as SavedTracksPage;
    total = page.total ?? total;
    for (const item of page.items ?? []) {
      const mapped = mapSavedTrack(item);
      if (mapped) tracks.push(mapped);
    }
    next = page.next ?? null;
  }
  if (next) throw new SpotifyServerError(`The library exceeds the ${MAX_TRACKS.toLocaleString()} track safety limit`);
  return {
    status: tracks.length ? "ready" : "empty",
    tracks,
    fetchedAt: new Date().toISOString(),
    total: total || tracks.length,
  };
}

async function fetchOwnerNowPlaying(): Promise<PublicNowPlaying | null> {
  const accessToken = await ownerAccessToken();
  const response = await spotifyApi("/me/player/currently-playing", accessToken);
  if (response.status === 204) return null;
  const playback = await response.json() as CurrentlyPlayingResponse;
  const track = playback.item;
  if (!playback.is_playing || !track || (track.type && track.type !== "track") || !track.name || !track.id) return null;
  return {
    id: track.id,
    title: track.name,
    project: track.album?.name?.trim() || "Unknown album",
    artists: (track.artists ?? []).map((artist) => artist.name?.trim()).filter((name): name is string => Boolean(name)),
    coverUrl: track.album?.images?.find((image) => image.url)?.url ?? null,
    spotifyUrl: track.external_urls?.spotify || `https://open.spotify.com/track/${track.id}`,
    progressMs: Math.max(0, playback.progress_ms ?? 0),
    durationMs: Math.max(0, track.duration_ms ?? 0),
    capturedAt: Date.now(),
  };
}

const getCachedOwnerCatalog = unstable_cache(fetchOwnerCatalog, ["neuroflow-owner-library-v1"], {
  revalidate: 300,
  tags: ["neuroflow-owner-library"],
});

const getCachedOwnerNowPlaying = unstable_cache(fetchOwnerNowPlaying, ["neuroflow-owner-now-playing-v1"], {
  revalidate: 10,
  tags: ["neuroflow-owner-now-playing"],
});

export async function getPublicCatalog(): Promise<PublicCatalog> {
  if (process.env.NEUROFLOW_DEMO === "1") return demoCatalog;
  if (!spotifyIsConfigured()) {
    return {
      status: "not-configured",
      tracks: [],
      fetchedAt: null,
      total: 0,
      message: "Connect the owner Spotify account to publish this library.",
    };
  }
  try {
    return await getCachedOwnerCatalog();
  } catch (error) {
    const spotifyError = error instanceof SpotifyServerError ? error : null;
    const quota = spotifyError?.reason === "QUOTA_EXCEEDED";
    return {
      status: "error",
      tracks: [],
      fetchedAt: null,
      total: 0,
      message: quota
        ? "Spotify's development quota is temporarily exhausted. Try again later."
        : "The Spotify library could not be refreshed. Try again shortly.",
    };
  }
}

export async function getPublicNowPlaying(): Promise<PublicNowPlaying | null> {
  if (process.env.NEUROFLOW_DEMO === "1") {
    const track = demoCatalog.tracks[4];
    if (!track) return null;
    return {
      id: track.id,
      title: track.title,
      project: track.project,
      artists: track.artists,
      coverUrl: track.coverUrl,
      spotifyUrl: track.spotifyUrl,
      progressMs: Date.now() % Math.max(track.durationMs, 1),
      durationMs: track.durationMs,
      capturedAt: Date.now(),
    };
  }
  if (!spotifyIsConfigured()) return null;
  try {
    return await getCachedOwnerNowPlaying();
  } catch {
    return null;
  }
}
