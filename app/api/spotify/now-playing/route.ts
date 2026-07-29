import { NextResponse } from "next/server";
import { getPublicNowPlaying } from "@/app/lib/spotify-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const nowPlaying = await getPublicNowPlaying();
  return NextResponse.json(
    { nowPlaying },
    {
      headers: {
        "cache-control": "public, s-maxage=10, stale-while-revalidate=20",
      },
    },
  );
}
