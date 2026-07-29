import "server-only";

import { configuredAppUrl } from "./session";

export function requestHasTrustedOrigin(request: Request) {
  const origin = request.headers.get("origin");
  return Boolean(origin && origin === configuredAppUrl());
}

export function appendStatus(path: string, key: string, value: string) {
  const target = new URL(path, configuredAppUrl());
  target.searchParams.set(key, value);
  return target;
}
