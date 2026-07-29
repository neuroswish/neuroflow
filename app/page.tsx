import type { Metadata } from "next";
import { FlowExperience } from "./flow-experience";
import { getPublicCatalog } from "./lib/spotify-server";

const description = "Explore a living coverflow of my Spotify liked songs.";

export const metadata: Metadata = {
  title: "neuroflow",
  description,
  openGraph: {
    title: "neuroflow",
    description,
    url: "/",
    siteName: "neuroflow",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "neuroflow",
    description,
  },
};

export const dynamic = "force-dynamic";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [values, catalog] = await Promise.all([searchParams, getPublicCatalog()]);
  const requested = typeof values.track === "string" ? values.track : undefined;
  const initialTrackId = requested && catalog.tracks.some((track) => track.id === requested) ? requested : undefined;
  return <FlowExperience catalog={catalog} initialTrackId={initialTrackId} />;
}
