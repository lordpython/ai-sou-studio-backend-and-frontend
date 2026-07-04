function trimTrailingSlash(value: string): string {
  return value.replace(/\/+$/, "");
}

function getEnvServerUrl(): string | undefined {
  const browserEnv = typeof import.meta !== "undefined"
    ? (import.meta as { env?: Record<string, string> }).env?.VITE_SERVER_URL
    : undefined;

  return browserEnv || process.env.VITE_SERVER_URL || process.env.SERVER_URL;
}

/**
 * Read `globalThis.window`/`globalThis.navigator` without referencing the DOM
 * globals directly, so this module stays DOM-lib-free and isomorphic
 * (server-safe). On the server both are undefined.
 */
function getMaybeWindow(): unknown {
  return (globalThis as { window?: unknown }).window;
}

function getUserAgent(): string {
  const navigator = (globalThis as { navigator?: { userAgent?: string } }).navigator;
  return navigator?.userAgent ?? "";
}

export function getServerBaseUrl(): string {
  const envUrl = getEnvServerUrl();
  if (envUrl) {
    return trimTrailingSlash(envUrl);
  }

  // Server / non-browser: default to localhost
  const maybeWindow = getMaybeWindow();
  if (typeof maybeWindow === "undefined" || maybeWindow === null) {
    return "http://localhost:3001";
  }

  // Browser: Android emulator needs the host-loopback alias (10.0.2.2)
  // because `localhost` inside the emulator refers to the emulator itself.
  if (/android/i.test(getUserAgent())) {
    return "http://10.0.2.2:3001";
  }

  // Same-origin browser: relative URL goes through the dev proxy
  return "";
}

export function buildServerUrl(path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${getServerBaseUrl()}${normalizedPath}`;
}

export function resolveServerAssetUrl(url: string): string {
  if (!url) return url;

  if (/^https?:\/\//i.test(url) || url.startsWith("blob:") || url.startsWith("data:")) {
    return url;
  }

  return buildServerUrl(url);
}
