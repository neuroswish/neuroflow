import "server-only";

import { configuredAppUrl } from "./session";

export function requestHasTrustedOrigin(request: Request) {
  const origin = request.headers.get("origin");
  return Boolean(origin && origin === configuredAppUrl());
}

export function appendStatus(path: string, key: string, value: string) {
  const base = new URL(configuredAppUrl());
  const candidate = new URL(path, base);
  const target = candidate.origin === base.origin ? candidate : new URL("/", base);
  target.searchParams.set(key, value);
  return target;
}
