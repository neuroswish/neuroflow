import type { PublicCatalog } from "./types";

const demoNames = [
  ["After Midnight", "Night Drive", "Maya Rivers"],
  ["Soft Focus", "Polaroids", "Juniper Lane"],
  ["Static Bloom", "Signal Gardens", "Glass House"],
  ["Coastline", "Open Water", "Northbound"],
  ["Sunday Light", "Room Tones", "Iris Bell"],
  ["Half Awake", "Dream Logic", "Parallel Lines"],
  ["Blue Hour", "Cities at Dusk", "Noah Vale"],
] as const;

export const demoCatalog: PublicCatalog = {
  status: "ready",
  fetchedAt: "2026-07-29T12:00:00.000Z",
  total: demoNames.length,
  tracks: demoNames.map(([title, project, artist], index) => ({
    id: `demo-${index + 1}`,
    uri: null,
    title,
    duration: `${3 + (index % 2)}:${String(7 + index * 5).padStart(2, "0")}`,
    durationMs: (187 + index * 5) * 1000,
    year: 2026 - (index % 4),
    releaseDate: String(2026 - (index % 4)),
    project,
    coverUrl: null,
    artists: [artist],
    spotifyUrl: "https://open.spotify.com/",
    addedAt: new Date(Date.UTC(2026, 6, 29 - index)).toISOString(),
    explicit: false,
    playable: false,
  })),
};
