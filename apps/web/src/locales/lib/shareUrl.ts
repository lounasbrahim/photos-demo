import { Capacitor } from "@capacitor/core";

const configuredWebOrigin = (import.meta.env.VITE_PUBLIC_WEB_URL as string | undefined)?.trim();

/** Origin recipients can open in a normal browser. Capacitor's own
 * window.location.origin points at the bundled app and must never be copied
 * into a share URL, and the API origin does not serve the web application.
 * Bundled native builds therefore require an explicit browser-facing web
 * origin; a development app loaded from a real HTTP(S) web server may use
 * that non-local server origin directly. */
function publicWebOrigin(): string {
  const value = configuredWebOrigin || window.location.origin;
  if (!value) {
    throw new Error("VITE_PUBLIC_WEB_URL is required to create share links in a native build");
  }

  const url = new URL(value);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("VITE_PUBLIC_WEB_URL must use http or https");
  }
  if (
    Capacitor.isNativePlatform() &&
    !configuredWebOrigin &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  ) {
    throw new Error("VITE_PUBLIC_WEB_URL is required when the native app runs from a local bundle");
  }
  return url.origin;
}

export const buildShareUrl = (path: string): string =>
  `${publicWebOrigin()}${path.startsWith("/") ? path : `/${path}`}`;
