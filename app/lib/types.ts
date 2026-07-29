export type PublicTrack = {
  id: string;
  uri: string | null;
  title: string;
  duration: string;
  durationMs: number;
  year: number;
  releaseDate: string;
  project: string;
  coverUrl: string | null;
  artists: string[];
  spotifyUrl: string | null;
  addedAt: string;
  explicit: boolean;
  playable: boolean;
};

export type CatalogStatus = "ready" | "not-configured" | "empty" | "error";

export type PublicCatalog = {
  status: CatalogStatus;
  tracks: PublicTrack[];
  fetchedAt: string | null;
  total: number;
  message?: string;
};

export type PublicNowPlaying = {
  id: string;
  title: string;
  project: string;
  artists: string[];
  coverUrl: string | null;
  spotifyUrl: string | null;
  progressMs: number;
  durationMs: number;
  capturedAt: number;
};
