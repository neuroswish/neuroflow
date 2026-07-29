"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { PublicTrack } from "./lib/types";

type SpotifyPlaybackState = {
  paused: boolean;
  track_window?: { current_track?: { uri?: string } };
};

type SpotifyPlayer = {
  addListener(event: "ready", listener: (value: { device_id: string }) => void): boolean;
  addListener(event: "not_ready", listener: (value: { device_id: string }) => void): boolean;
  addListener(event: "player_state_changed", listener: (state: SpotifyPlaybackState | null) => void): boolean;
  addListener(
    event: "initialization_error" | "authentication_error" | "account_error" | "playback_error" | "autoplay_failed",
    listener: (value: { message?: string }) => void,
  ): boolean;
  connect(): Promise<boolean>;
  disconnect(): void;
  activateElement?(): Promise<void>;
  togglePlay(): Promise<void>;
  pause(): Promise<void>;
};

type SpotifyNamespace = {
  Player: new (options: {
    name: string;
    getOAuthToken(callback: (token: string) => void): void;
    volume?: number;
  }) => SpotifyPlayer;
};

declare global {
  interface Window {
    Spotify?: SpotifyNamespace;
    onSpotifyWebPlaybackSDKReady?: () => void;
  }
}

export type PlayerStatus = "checking" | "disconnected" | "connecting" | "ready" | "restricted" | "error";

export type PlayerValue = {
  activeSong: PublicTrack | null;
  isPlaying: boolean;
  status: PlayerStatus;
  statusMessage: string | null;
  selectSong(id: string): void;
  togglePlay(): void;
  clearSong(): void;
  connect(): void;
  logout(): Promise<void>;
};

const PlayerContext = createContext<PlayerValue | null>(null);

export function usePlayer() {
  const value = useContext(PlayerContext);
  if (!value) throw new Error("usePlayer must be used inside PlayerProvider");
  return value;
}

let sdkPromise: Promise<SpotifyNamespace> | null = null;

function loadSpotifySdk() {
  if (window.Spotify?.Player) return Promise.resolve(window.Spotify);
  sdkPromise ??= new Promise<SpotifyNamespace>((resolve, reject) => {
    const previous = window.onSpotifyWebPlaybackSDKReady;
    window.onSpotifyWebPlaybackSDKReady = () => {
      previous?.();
      if (window.Spotify?.Player) resolve(window.Spotify);
      else reject(new Error("Spotify Web Playback SDK failed to initialize"));
    };
    if (!document.querySelector('script[src="https://sdk.scdn.co/spotify-player.js"]')) {
      const script = document.createElement("script");
      script.src = "https://sdk.scdn.co/spotify-player.js";
      script.async = true;
      script.onerror = () => {
        sdkPromise = null;
        reject(new Error("Spotify Web Playback SDK could not be loaded"));
      };
      document.head.appendChild(script);
    }
  });
  return sdkPromise;
}

function currentReturnTo(trackId: string | null) {
  const url = new URL(window.location.href);
  if (trackId) url.searchParams.set("track", trackId);
  url.searchParams.delete("playback");
  return `${url.pathname}${url.search}`;
}

export function PlayerProvider({ tracks, children }: { tracks: PublicTrack[]; children: ReactNode }) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [status, setStatus] = useState<PlayerStatus>("checking");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const playerRef = useRef<SpotifyPlayer | null>(null);
  const deviceIdRef = useRef<string | null>(null);
  const activeIdRef = useRef<string | null>(null);
  const desiredPlayRef = useRef(false);
  const currentUriRef = useRef<string | null>(null);
  const initializeRef = useRef<Promise<void> | null>(null);
  const tokenRef = useRef<{ value: string; expiresAt: number } | null>(null);
  const tracksRef = useRef(tracks);
  const activeSong = activeId ? tracks.find((track) => track.id === activeId) ?? null : null;

  useEffect(() => { tracksRef.current = tracks; }, [tracks]);
  useEffect(() => { activeIdRef.current = activeId; }, [activeId]);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/spotify/playback/session", { cache: "no-store" })
      .then(async (response) => response.ok ? response.json() as Promise<{ authenticated?: boolean }> : { authenticated: false })
      .then((session) => {
        if (cancelled) return;
        setStatus(session.authenticated ? "ready" : "disconnected");
        const pending = window.sessionStorage.getItem("neuroflow-pending-track");
        if (pending && tracksRef.current.some((track) => track.id === pending)) setActiveId(pending);
        window.sessionStorage.removeItem("neuroflow-pending-track");
      })
      .catch(() => { if (!cancelled) setStatus("disconnected"); });
    return () => { cancelled = true; };
  }, []);

  const getAccessToken = useCallback(async () => {
    const cached = tokenRef.current;
    if (cached && cached.expiresAt > Date.now() + 60_000) return cached.value;
    const response = await fetch("/api/spotify/playback/token", { cache: "no-store" });
    if (!response.ok) throw new Error("Spotify authorization expired");
    const body = await response.json() as { accessToken?: string; expiresAt?: number };
    if (!body.accessToken || !body.expiresAt) throw new Error("Spotify token response was incomplete");
    tokenRef.current = { value: body.accessToken, expiresAt: body.expiresAt };
    return body.accessToken;
  }, []);

  const playSelected = useCallback(async () => {
    const id = activeIdRef.current;
    const track = tracksRef.current.find((candidate) => candidate.id === id);
    const deviceId = deviceIdRef.current;
    if (!track?.playable || !track.uri) {
      desiredPlayRef.current = false;
      setIsPlaying(false);
      setStatusMessage("This track can only be opened in Spotify.");
      return;
    }
    if (!deviceId) return;
    setStatusMessage(null);
    const response = await fetch("/api/spotify/playback/play", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ deviceId, uri: track.uri }),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({})) as { error?: string };
      if (response.status === 401) {
        setStatus("disconnected");
        setStatusMessage("Your Spotify connection expired. Connect again to listen.");
      } else if (response.status === 403 || body.error === "beta_or_account_restricted") {
        setStatus("restricted");
        setStatusMessage("Web playback is limited to allowlisted Premium accounts while this app is in Spotify beta.");
      } else {
        setStatus("error");
        setStatusMessage("Spotify could not start this track. You can still open it in Spotify.");
      }
      desiredPlayRef.current = false;
      setIsPlaying(false);
      return;
    }
    currentUriRef.current = track.uri;
    setIsPlaying(true);
  }, []);

  const initializePlayer = useCallback(() => {
    if (playerRef.current && deviceIdRef.current) return Promise.resolve();
    if (initializeRef.current) return initializeRef.current;
    setStatus("connecting");
    setStatusMessage("Connecting to Spotify…");
    initializeRef.current = loadSpotifySdk()
      .then(async (spotify) => {
        const player = new spotify.Player({
          name: "neuroflow web player",
          volume: 0.8,
          getOAuthToken: (callback) => {
            void getAccessToken().then(callback).catch(() => {
              setStatus("disconnected");
              setStatusMessage("Your Spotify connection expired. Connect again to listen.");
            });
          },
        });
        playerRef.current = player;
        player.addListener("ready", ({ device_id }) => {
          deviceIdRef.current = device_id;
          setStatus("ready");
          setStatusMessage(null);
          if (desiredPlayRef.current) void playSelected();
        });
        player.addListener("not_ready", () => {
          deviceIdRef.current = null;
          setStatus("error");
          setStatusMessage("The Spotify player went offline. Tap play to reconnect.");
        });
        player.addListener("player_state_changed", (state) => {
          if (!state) return;
          currentUriRef.current = state.track_window?.current_track?.uri ?? null;
          setIsPlaying(!state.paused);
        });
        player.addListener("authentication_error", () => {
          tokenRef.current = null;
          setStatus("disconnected");
          setIsPlaying(false);
          setStatusMessage("Your Spotify connection expired. Connect again to listen.");
        });
        player.addListener("account_error", () => {
          setStatus("restricted");
          setIsPlaying(false);
          setStatusMessage("Web playback requires an allowlisted Spotify Premium account during beta.");
        });
        player.addListener("initialization_error", ({ message }) => {
          setStatus("error");
          setStatusMessage(message || "Spotify playback is not supported in this browser.");
        });
        player.addListener("playback_error", ({ message }) => {
          setStatus("error");
          setIsPlaying(false);
          setStatusMessage(message || "Spotify could not play this track.");
        });
        player.addListener("autoplay_failed", () => {
          setIsPlaying(false);
          setStatusMessage("Tap play once more to allow audio in this browser.");
        });
        try { await player.activateElement?.(); } catch { /* SDK will surface autoplay state. */ }
        const connected = await player.connect();
        if (!connected) throw new Error("Spotify player did not connect");
      })
      .catch((error: unknown) => {
        setStatus("error");
        setStatusMessage(error instanceof Error ? error.message : "Spotify playback could not connect.");
      })
      .finally(() => { initializeRef.current = null; });
    return initializeRef.current;
  }, [getAccessToken, playSelected]);

  const connect = useCallback(() => {
    const id = activeIdRef.current;
    if (id) window.sessionStorage.setItem("neuroflow-pending-track", id);
    const returnTo = currentReturnTo(id);
    window.location.assign(`/api/spotify/playback/login?returnTo=${encodeURIComponent(returnTo)}`);
  }, []);

  const selectSong = useCallback((id: string) => {
    const track = tracksRef.current.find((candidate) => candidate.id === id);
    if (!track) return;
    if (activeIdRef.current === id) {
      if (status === "disconnected" || status === "restricted") {
        connect();
        return;
      }
      if (!track.playable) {
        setStatusMessage("This track can only be opened in Spotify.");
        return;
      }
      desiredPlayRef.current = !isPlaying;
      if (playerRef.current && deviceIdRef.current && currentUriRef.current === track.uri) {
        void playerRef.current.togglePlay();
      } else {
        void initializePlayer().then(() => { if (desiredPlayRef.current) void playSelected(); });
      }
      return;
    }
    activeIdRef.current = id;
    setActiveId(id);
    setIsPlaying(false);
    setStatusMessage(null);
    if (status === "ready" && track.playable) {
      desiredPlayRef.current = true;
      void initializePlayer().then(() => { if (desiredPlayRef.current) void playSelected(); });
    } else {
      desiredPlayRef.current = false;
    }
  }, [connect, initializePlayer, isPlaying, playSelected, status]);

  const togglePlay = useCallback(() => {
    const id = activeIdRef.current;
    if (!id) return;
    const track = tracksRef.current.find((candidate) => candidate.id === id);
    if (!track?.playable) {
      setStatusMessage("This track can only be opened in Spotify.");
      return;
    }
    if (status === "checking" || status === "connecting") return;
    if (status === "disconnected" || status === "restricted") {
      connect();
      return;
    }
    if (playerRef.current && deviceIdRef.current && currentUriRef.current === track.uri) {
      desiredPlayRef.current = !isPlaying;
      void playerRef.current.togglePlay();
      return;
    }
    desiredPlayRef.current = true;
    void initializePlayer().then(() => { if (desiredPlayRef.current) void playSelected(); });
  }, [connect, initializePlayer, isPlaying, playSelected, status]);

  const clearSong = useCallback(() => {
    desiredPlayRef.current = false;
    if (playerRef.current && isPlaying) void playerRef.current.pause().catch(() => undefined);
    currentUriRef.current = null;
    activeIdRef.current = null;
    setIsPlaying(false);
    setActiveId(null);
    setStatusMessage(null);
  }, [isPlaying]);

  const logout = useCallback(async () => {
    desiredPlayRef.current = false;
    playerRef.current?.disconnect();
    playerRef.current = null;
    deviceIdRef.current = null;
    currentUriRef.current = null;
    tokenRef.current = null;
    await fetch("/api/spotify/playback/logout", { method: "POST" }).catch(() => undefined);
    setIsPlaying(false);
    setStatus("disconnected");
    setStatusMessage("Spotify disconnected.");
  }, []);

  useEffect(() => () => {
    desiredPlayRef.current = false;
    playerRef.current?.disconnect();
    playerRef.current = null;
  }, []);

  const value = useMemo<PlayerValue>(() => ({
    activeSong,
    isPlaying,
    status,
    statusMessage,
    selectSong,
    togglePlay,
    clearSong,
    connect,
    logout,
  }), [activeSong, clearSong, connect, isPlaying, logout, selectSong, status, statusMessage, togglePlay]);

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
}
