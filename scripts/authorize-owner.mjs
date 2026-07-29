import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { spawn } from "node:child_process";

const clientId = process.env.SPOTIFY_CLIENT_ID?.trim();
const clientSecret = process.env.SPOTIFY_CLIENT_SECRET?.trim();
const port = Number(process.env.SPOTIFY_OWNER_AUTH_PORT || 4387);
const redirectUri = `http://127.0.0.1:${port}/callback`;

if (!clientId || !clientSecret) {
  console.error("Set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET before running this command.");
  process.exit(1);
}

const base64url = (value) => Buffer.from(value).toString("base64url");
const state = base64url(randomBytes(32));
const verifier = base64url(randomBytes(64));
const challenge = createHash("sha256").update(verifier).digest("base64url");

const authorize = new URL("https://accounts.spotify.com/authorize");
authorize.search = new URLSearchParams({
  client_id: clientId,
  response_type: "code",
  redirect_uri: redirectUri,
  scope: "user-library-read user-read-currently-playing",
  state,
  code_challenge_method: "S256",
  code_challenge: challenge,
}).toString();

const result = new Promise((resolve, reject) => {
  const timeout = setTimeout(() => reject(new Error("Spotify authorization timed out")), 5 * 60 * 1000);
  const server = createServer((request, response) => {
    const url = new URL(request.url || "/", redirectUri);
    if (url.pathname !== "/callback") {
      response.writeHead(404).end("Not found");
      return;
    }
    const error = url.searchParams.get("error");
    const code = url.searchParams.get("code");
    const returnedState = url.searchParams.get("state");
    if (error || !code || returnedState !== state) {
      response.writeHead(400, { "content-type": "text/plain; charset=utf-8" }).end("Authorization failed. You can close this tab.");
      clearTimeout(timeout);
      server.close();
      reject(new Error(error || "Spotify returned an invalid authorization response"));
      return;
    }
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end("<h1>Neuroflow is connected.</h1><p>You can close this tab and return to the terminal.</p>");
    clearTimeout(timeout);
    server.close();
    resolve(code);
  });
  server.on("error", reject);
  server.listen(port, "127.0.0.1");
});

await new Promise((resolve) => setTimeout(resolve, 40));
console.log(`Opening Spotify authorization:\n${authorize}\n`);
const opener = process.platform === "darwin" ? ["open", authorize.toString()] : process.platform === "win32" ? ["cmd", "/c", "start", authorize.toString()] : ["xdg-open", authorize.toString()];
spawn(opener[0], opener.slice(1), { detached: true, stdio: "ignore" }).unref();

try {
  const code = await result;
  const tokenResponse = await fetch("https://accounts.spotify.com/api/token", {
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
  const token = await tokenResponse.json();
  if (!tokenResponse.ok || !token.refresh_token) throw new Error(token.error_description || token.error || "Spotify did not return a refresh token");
  console.log("\nAdd this value to your local .env.local and Vercel environment:\n");
  console.log(`SPOTIFY_OWNER_REFRESH_TOKEN=${token.refresh_token}`);
  console.log("\nTreat this token like a password. Do not commit or share it.");
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
