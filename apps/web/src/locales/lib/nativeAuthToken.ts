// Native-only session storage for better-auth's bearer plugin (see
// apps/server/src/auth/auth.ts's own comment on why native can't use
// cookies at all) — the web app keeps using cookies unchanged and never
// touches this.
const STORAGE_KEY = "gb-native-auth-token";

export function getNativeAuthToken(): string | null {
  return localStorage.getItem(STORAGE_KEY);
}

export function setNativeAuthToken(token: string): void {
  localStorage.setItem(STORAGE_KEY, token);
}

export function clearNativeAuthToken(): void {
  localStorage.removeItem(STORAGE_KEY);
}
