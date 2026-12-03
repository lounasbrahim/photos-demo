import { createTRPCReact } from "@trpc/react-query";
import { httpBatchLink } from "@trpc/client";
import type { TRPCLink } from "@trpc/client";
import { Capacitor } from "@capacitor/core";
import type { AppRouter } from "@photos/server";
import { API_BASE_URL } from "./apiBaseUrl";
import { getNativeAuthToken } from "./nativeAuthToken";
import { getSharedPassword } from "./sharePassword";

export const trpc = createTRPCReact<AppRouter>();

const isNative = Capacitor.isNativePlatform();

const sharePasswordLink: TRPCLink<AppRouter> = () => ({ op, next }) => {
  const input = op.input;
  if (
    input &&
    typeof input === "object" &&
    "token" in input &&
    typeof input.token === "string" &&
    (!("password" in input) || input.password === undefined)
  ) {
    const password = getSharedPassword(input.token);
    if (password) return next({ ...op, input: { ...input, password } });
  }
  return next(op);
};

export function createTRPCClient() {
  return trpc.createClient({
    links: [
      sharePasswordLink,
      httpBatchLink({
        url: `${API_BASE_URL}/trpc`,
        // Share passwords are injected into token-scoped inputs above. Force
        // queries into POST bodies so credentials never appear in URLs,
        // proxy access logs, or browser history.
        methodOverride: "POST",
        // Without a cap, tRPC batches every query fired in the same tick
        // into one GET request — a page rendering many individual queries
        // at once (e.g. one signed-URL fetch per photo in a large shared
        // book's sidebar) can build a URL long enough to get rejected with
        // "431 Request Header Fields Too Large", silently failing the
        // *entire* batch. This makes it split into multiple smaller
        // requests instead once a batch's URL would exceed the limit.
        maxURLLength: 2000,
        fetch(url, options) {
          // Native can't rely on the session cookie at all (see auth-client.ts/
          // apps/server/src/auth/auth.ts) — attach the bearer token better-auth
          // issued at sign-in instead. `credentials: "include"` stays on for
          // web, where it's still the actual auth mechanism.
          const token = isNative ? getNativeAuthToken() : null;
          return fetch(url, {
            ...options,
            credentials: "include",
            headers: token
              ? { ...options?.headers, Authorization: `Bearer ${token}` }
              : options?.headers,
          });
        },
      }),
    ],
  });
}
