# neuroflow

Neuroflow turns one Spotify account&apos;s Liked Songs into a public, responsive coverflow. Anyone can browse the owner&apos;s catalog. Browser playback is deliberately isolated: each listener connects their own Spotify Premium account, and the owner&apos;s playback token is never shared.

## Stack

- Next.js App Router, React, and TypeScript
- Bun for installs and scripts
- Spotify Web API for the public catalog
- Spotify Web Playback SDK for visitor-scoped browser playback
- Vercel for hosting

## Spotify setup

Create one application in the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard). Register these exact redirect URIs:

```text
http://127.0.0.1:4387/callback
http://127.0.0.1:3000/api/spotify/playback/callback
https://neuroflow-beige.vercel.app/api/spotify/playback/callback
```

Spotify requires the explicit loopback IP for local callbacks; `localhost` is not accepted. Copy `.env.example` to `.env.local`, then enter the app&apos;s client ID and secret locally. Never paste secrets into chat or commit them.

Authorize the owner library once:

```bash
bun install
bun run authorize:owner
```

The script opens Spotify, requests only `user-library-read` and `user-read-currently-playing`, and prints the owner refresh token in your terminal. The first scope publishes the liked-song catalog; the second powers the public live “Listening now” card. Add that token to `.env.local` as `SPOTIFY_OWNER_REFRESH_TOKEN`, then generate a session secret:

```bash
openssl rand -base64 48
```

Store it as `SPOTIFY_SESSION_SECRET`.

## Local development

```bash
bun run dev --hostname 127.0.0.1
```

Open `http://127.0.0.1:3000`. Catalog changes are refreshed every five minutes, and the live now-playing state updates about every 15 seconds. To exercise the UI without Spotify credentials, run:

```bash
NEUROFLOW_DEMO=1 NEXT_PUBLIC_APP_URL=http://127.0.0.1:3000 bun run dev --hostname 127.0.0.1
```

## Playback and Spotify quota

Web playback uses the listener&apos;s own authorization with `streaming`, `user-read-email`, `user-read-private`, and `user-modify-playback-state`. Spotify Premium is required.

In Spotify Development Mode, only five manually allowlisted authenticated users can use playback. Everyone else can still browse the public catalog and open tracks in Spotify. Removing the allowlist requires Spotify approval for extended quota; approval is not automatic.

## Vercel

Add every value from `.env.example` to the Vercel project for Production, Preview, and Development as appropriate. Set `NEXT_PUBLIC_APP_URL` to `https://neuroflow-beige.vercel.app` in production. The owner refresh token and client secret are server-only.

## Validation

```bash
bun run typecheck
bun run lint
bun run test
```
