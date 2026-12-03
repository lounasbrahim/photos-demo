import { createAuthClient } from "better-auth/react";
import { Capacitor } from "@capacitor/core";
import { API_BASE_URL } from "./apiBaseUrl";
import { clearNativeAuthToken, getNativeAuthToken, setNativeAuthToken } from "./nativeAuthToken";

// Native only — see apps/server/src/auth/auth.ts's own comment. The web
// app's session is a same-origin/dev-proxied cookie and needs none of this.
const isNative = Capacitor.isNativePlatform();

export const authClient = createAuthClient({
  baseURL: `${API_BASE_URL || window.location.origin}/api/auth`,
  fetchOptions: isNative
    ? {
        auth: {
          type: "Bearer",
          token: () => getNativeAuthToken() ?? undefined,
        },
        onSuccess: (ctx) => {
          const token = ctx.response.headers.get("set-auth-token");
          if (token) setNativeAuthToken(token);
        },
      }
    : undefined,
});

export const { useSession, signIn, signUp } = authClient;

// Wrapped so every call site clears the stored bearer token on native — the
// server-side session gets invalidated by authClient.signOut() itself, but
// nothing else would ever clear this client-side copy.
export const signOut: typeof authClient.signOut = async (...args) => {
  const result = await authClient.signOut(...args);
  if (isNative) clearNativeAuthToken();
  return result;
};
