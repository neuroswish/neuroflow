import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { access, readFile } from "node:fs/promises";
import net from "node:net";
import { fileURLToPath } from "node:url";
import test from "node:test";

const projectRoot = new URL("../", import.meta.url);
let server;
let baseUrl;
let serverLog = "";

async function availablePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close(() => resolve(address.port));
    });
  });
}

test.before(async () => {
  const port = await availablePort();
  baseUrl = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)], {
    cwd: fileURLToPath(projectRoot),
    env: {
      ...process.env,
      NODE_ENV: "production",
      NEUROFLOW_DEMO: "1",
      NEXT_PUBLIC_APP_URL: baseUrl,
      SPOTIFY_SESSION_SECRET: "test-only-session-secret-with-more-than-32-characters",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout.on("data", (chunk) => { serverLog += chunk; });
  server.stderr.on("data", (chunk) => { serverLog += chunk; });
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (server.exitCode !== null) throw new Error(`Next server exited early:\n${serverLog}`);
    try {
      const response = await fetch(baseUrl);
      if (response.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Next server did not become ready:\n${serverLog}`);
});

test.after(async () => {
  if (!server || server.exitCode !== null) return;
  server.kill("SIGTERM");
  await Promise.race([
    new Promise((resolve) => server.once("exit", resolve)),
    new Promise((resolve) => setTimeout(resolve, 2000)),
  ]);
});

async function render(pathname) {
  return fetch(new URL(pathname, baseUrl), { headers: { accept: "text/html" } });
}

test("server-renders the Neuroflow catalog and metadata", async () => {
  const layoutSource = await readFile(new URL("app/layout.tsx", projectRoot), "utf8");
  const response = await render("/");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);
  const html = await response.text();
  assert.match(html, /<title>neuroflow<\/title>/i);
  assert.match(html, /Explore a living coverflow of my Spotify liked songs/);
  assert.match(html, />neuroflow</);
  assert.match(html, />After Midnight</);
  assert.match(html, />Night Drive</);
  assert.match(html, />Maya Rivers</);
  assert.match(html, /aria-label="Cover flow"/);
  assert.doesNotMatch(html, /SPOTIFY_CLIENT_SECRET|SPOTIFY_OWNER_REFRESH_TOKEN|SPOTIFY_SESSION_SECRET/);
  assert.match(layoutSource, /https:\/\/neuroflow-beige\.vercel\.app/);
});

test("supports track query deep links and a noindex 404", async () => {
  const response = await render("/?track=demo-4");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, />Coastline</);
  assert.match(html, />Open Water</);

  const missing = await render("/not-a-track");
  assert.equal(missing.status, 404);
  const missingHtml = await missing.text();
  assert.match(missingHtml, /Track not found/);
  assert.match(missingHtml, /<meta(?=[^>]*name="robots")(?=[^>]*content="noindex")[^>]*>/);
});

test("ships the manifest, dynamic social image, live owner playback, and unauthenticated visitor state", async () => {
  const manifestResponse = await fetch(new URL("/manifest.webmanifest", baseUrl));
  assert.equal(manifestResponse.status, 200);
  const manifest = await manifestResponse.json();
  assert.equal(manifest.name, "neuroflow");
  assert.equal(manifest.short_name, "neuroflow");

  const imageResponse = await fetch(new URL("/opengraph-image", baseUrl));
  assert.equal(imageResponse.status, 200);
  assert.equal(imageResponse.headers.get("content-type"), "image/png");
  assert.ok((await imageResponse.arrayBuffer()).byteLength > 1000);

  const sessionResponse = await fetch(new URL("/api/spotify/playback/session", baseUrl));
  assert.equal(sessionResponse.status, 200);
  assert.deepEqual(await sessionResponse.json(), { authenticated: false });
  assert.equal(sessionResponse.headers.get("cache-control"), "no-store");

  const nowPlayingResponse = await fetch(new URL("/api/spotify/now-playing", baseUrl));
  assert.equal(nowPlayingResponse.status, 200);
  assert.match(nowPlayingResponse.headers.get("cache-control") ?? "", /s-maxage=10/);
  const nowPlaying = (await nowPlayingResponse.json()).nowPlaying;
  assert.equal(nowPlaying.title, "Sunday Light");
  assert.equal(nowPlaying.artists[0], "Iris Bell");
  assert.ok(nowPlaying.progressMs >= 0 && nowPlaying.progressMs <= nowPlaying.durationMs);
});

test("keeps gesture ownership, center snapping, and literal album transitions", async () => {
  const flowSource = await readFile(new URL("app/flow-experience.tsx", projectRoot), "utf8");
  const styles = await readFile(new URL("app/globals.css", projectRoot), "utf8");
  const settleStart = flowSource.indexOf("const settlePosition = useCallback");
  const settleEnd = flowSource.indexOf("const snapToIndex = useCallback", settleStart);
  assert.ok(settleStart >= 0 && settleEnd > settleStart);
  const settleSource = flowSource.slice(settleStart, settleEnd);
  assert.ok(settleSource.indexOf("programmaticRef.current = true") < settleSource.indexOf("setTarget(destination)"));
  assert.match(flowSource, /event\.buttons & 1/);
  assert.match(flowSource, /Math\.round\(position \/ spacing\) \* spacing/);
  assert.doesNotMatch(flowSource, /function\s+(?:ScrambledAlbum|randomCharacter)\b/);
  assert.match(flowSource, /data-meta-transition="album"/);
  assert.match(styles, /\.yf-title-layer,\s*\.yf-album-layer\s*\{/);
});

test("adds one shared selection haptic to user-driven coverflow changes", async () => {
  const flowSource = await readFile(new URL("app/flow-experience.tsx", projectRoot), "utf8");
  const packageJson = JSON.parse(await readFile(new URL("package.json", projectRoot), "utf8"));
  const commitStart = flowSource.indexOf("const commitIndex = useCallback");
  const commitEnd = flowSource.indexOf("const emitIndex = useCallback", commitStart);
  assert.ok(commitStart >= 0 && commitEnd > commitStart);
  const commitSource = flowSource.slice(commitStart, commitEnd);
  assert.equal(packageJson.dependencies["web-haptics"], "^0.0.6");
  assert.match(flowSource, /import \{ useWebHaptics \} from "web-haptics\/react"/);
  assert.equal(flowSource.match(/triggerHaptic\("selection"\)/g)?.length, 1);
  assert.equal(flowSource.match(/commitIndex\(/g)?.length, 3);
  assert.ok(commitSource.indexOf("triggerHaptic") < commitSource.indexOf("onChangeRef.current"));
});

test("isolates owner catalog authorization from visitor playback", async () => {
  const ownerSource = await readFile(new URL("app/lib/spotify-server.ts", projectRoot), "utf8");
  const playbackSource = await readFile(new URL("app/lib/playback-session.ts", projectRoot), "utf8");
  const sessionSource = await readFile(new URL("app/lib/session.ts", projectRoot), "utf8");
  const requestSecuritySource = await readFile(new URL("app/lib/request-security.ts", projectRoot), "utf8");
  const playerSource = await readFile(new URL("app/spotify-player.tsx", projectRoot), "utf8");
  const nowPlayingSource = await readFile(new URL("app/owner-now-playing.tsx", projectRoot), "utf8");
  const authScript = await readFile(new URL("scripts/authorize-owner.mjs", projectRoot), "utf8");
  assert.match(ownerSource, /SPOTIFY_OWNER_REFRESH_TOKEN/);
  assert.match(ownerSource, /\/me\/tracks\?limit=/);
  assert.match(ownerSource, /unstable_cache/);
  assert.match(authScript, /scope: "user-library-read user-read-currently-playing"/);
  assert.doesNotMatch(authScript, /\bstreaming\b/);
  assert.match(playbackSource, /"streaming"/);
  assert.match(playbackSource, /"user-modify-playback-state"/);
  assert.doesNotMatch(playbackSource, /user-library-read/);
  assert.match(playerSource, /https:\/\/sdk\.scdn\.co\/spotify-player\.js/);
  assert.doesNotMatch(playerSource, /localStorage/);
  assert.match(sessionSource, /value\.includes\("\\\\"\)/);
  assert.match(sessionSource, /target\.origin !== base\.origin/);
  assert.match(requestSecuritySource, /candidate\.origin === base\.origin/);
  assert.match(nowPlayingSource, /\/api\/spotify\/now-playing/);
  assert.match(nowPlayingSource, /POLL_INTERVAL = 15_000/);
});

test("contains no donor catalog, YouTube playback, or obsolete local artwork", async () => {
  const sourceFiles = [
    "AGENTS.md",
    "README.md",
    "package.json",
    "app/layout.tsx",
    "app/page.tsx",
    "app/flow-experience.tsx",
    "app/owner-now-playing.tsx",
    "app/spotify-player.tsx",
    "public/manifest.webmanifest",
  ];
  const text = (await Promise.all(sourceFiles.map((file) => readFile(new URL(file, projectRoot), "utf8")))).join("\n");
  assert.doesNotMatch(text, /Kanye West|yeezyflow|chief\s*keef|youtube\.com|YouTube IFrame/i);
  await assert.rejects(access(new URL("app/data/tracks.json", projectRoot)));
  await assert.rejects(access(new URL("public/covers", projectRoot)));
  await assert.rejects(access(new URL("public/og-tracks", projectRoot)));
});

test("uses Bun as the sole package manager", async () => {
  const packageJson = JSON.parse(await readFile(new URL("package.json", projectRoot), "utf8"));
  assert.match(packageJson.packageManager, /^bun@\d+\.\d+\.\d+$/);
  assert.doesNotMatch(JSON.stringify(packageJson.scripts), /\bnpm\b/);
  await access(new URL("bun.lockb", projectRoot));
  await assert.rejects(access(new URL("package-lock.json", projectRoot)));
});
