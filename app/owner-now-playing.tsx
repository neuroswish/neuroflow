"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import type { PublicNowPlaying } from "./lib/types";

const POLL_INTERVAL = 15_000;

export function OwnerNowPlaying({ playerOpen = false }: { playerOpen?: boolean }) {
  const [nowPlaying, setNowPlaying] = useState<PublicNowPlaying | null>(null);
  const [clock, setClock] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      try {
        const response = await fetch("/api/spotify/now-playing", { cache: "no-store" });
        if (!response.ok) return;
        const body = await response.json() as { nowPlaying?: PublicNowPlaying | null };
        if (!cancelled) {
          setNowPlaying(body.nowPlaying ?? null);
          setClock(Date.now());
        }
      } catch {
        // Keep the last known state through brief network interruptions.
      }
    };
    void refresh();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, POLL_INTERVAL);
    const onVisibility = () => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  useEffect(() => {
    if (!nowPlaying) return;
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [nowPlaying]);

  if (!nowPlaying) return null;
  const elapsed = Math.max(0, clock - nowPlaying.capturedAt);
  const progress = Math.min(nowPlaying.durationMs, nowPlaying.progressMs + elapsed);
  const percent = nowPlaying.durationMs > 0 ? (progress / nowPlaying.durationMs) * 100 : 0;
  const artist = nowPlaying.artists.join(", ") || nowPlaying.project;
  const content = (
    <>
      <span className="nf-now-playing-cover">
        {nowPlaying.coverUrl ? (
          <Image src={nowPlaying.coverUrl} alt="" fill sizes="44px" quality={70} />
        ) : (
          <span className="nf-now-playing-fallback" aria-hidden="true">n</span>
        )}
      </span>
      <span className="nf-now-playing-copy">
        <span className="nf-now-playing-label"><i aria-hidden="true" />Listening now</span>
        <strong>{nowPlaying.title}</strong>
        <span>{artist}</span>
      </span>
      <span className="nf-now-playing-progress" aria-hidden="true"><i style={{ width: `${percent}%` }} /></span>
    </>
  );

  return (
    <aside className="nf-now-playing" data-player-open={playerOpen ? "true" : "false"} aria-live="polite" aria-label={`Currently listening to ${nowPlaying.title} by ${artist}`}>
      {nowPlaying.spotifyUrl ? (
        <a className="nf-now-playing-inner" href={nowPlaying.spotifyUrl} target="_blank" rel="noopener noreferrer" aria-label={`Open ${nowPlaying.title} in Spotify`}>
          {content}
        </a>
      ) : <div className="nf-now-playing-inner">{content}</div>}
    </aside>
  );
}
