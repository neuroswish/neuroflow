# Neuroflow

## Scope

- Maintain a standalone public coverflow for the owner&apos;s Spotify Liked Songs under the `neuroflow` identity.
- Preserve the original carousel&apos;s explicit drag/wheel gesture model, center-card snapping, transitions, search, list view, theme controls, accessibility, and responsive behavior.
- Keep Neuroflow isolated from every sibling repository and deployment.

## Architecture

- Use Next.js App Router, TypeScript, React, CSS, and Bun.
- Fetch the owner catalog and current playback only in server code with `user-library-read` and `user-read-currently-playing`; cache sanitized public responses for five minutes and ten seconds respectively.
- Use a completely separate visitor OAuth session for Spotify Web Playback. Visitor sessions must never gain access to the owner refresh token or owner-only scope.
- Keep all refresh tokens in encrypted, HttpOnly cookies or server-only environment variables. Never log tokens or render them into HTML.
- Keep Spotify artwork unchanged, link each track to Spotify, and retain visible Spotify attribution.
- Do not add dependencies without explicit approval.

## Validation

- Run `bun run typecheck`, `bun run lint`, and `bun run test`.
- Verify wheel navigation, hold-and-drag navigation, snap-to-center settling, list/search flows, theme switching, query-string deep links, setup/error states, and desktop/mobile layouts.
- For real playback, test with an allowlisted Spotify Premium account and verify account, authentication, autoplay, and quota errors remain actionable.

## Safety

- Never expose `SPOTIFY_CLIENT_SECRET`, `SPOTIFY_OWNER_REFRESH_TOKEN`, `SPOTIFY_SESSION_SECRET`, authorization codes, or visitor refresh tokens.
- Do not edit sibling projects in the workspace.
- Do not commit, push, deploy, or modify production resources without explicit user approval.
