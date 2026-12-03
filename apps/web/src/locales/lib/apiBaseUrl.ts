import { Capacitor } from "@capacitor/core";

// The native app has no same-origin backend to ride on (unlike the browser/
// dev-server workflow, where /trpc and /api/auth are same-origin or
// Vite-proxied) — a locally-bundled build needs the backend's real LAN
// address baked in at build time (see apps/mobile/build-native-bundle.sh's
// VITE_API_BASE_URL). Empty string on web keeps every existing relative-URL
// call (same-origin) exactly as it was.
export const API_BASE_URL = Capacitor.isNativePlatform()
  ? (import.meta.env.VITE_API_BASE_URL ?? "")
  : "";
