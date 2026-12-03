import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { bearer } from "better-auth/plugins";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db, eq } from "@photos/db";
import { users, sessions, accounts, verifications, authEvents } from "@photos/db/schema";
import { env } from "../lib/env";

export const auth = betterAuth({
  secret: env.BETTER_AUTH_SECRET,
  // Must match the browser-facing origin (Vite dev server proxies /api to this app).
  baseURL: env.BETTER_AUTH_URL,
  basePath: "/api/auth",

  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: users,
      session: sessions,
      account: accounts,
      verification: verifications,
    },
  }),

  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
  },

  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // Refresh every 24h
  },

  trustedOrigins: [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:3002",
    "http://127.0.0.1:3002",
    // The locally-bundled Android build's origin (capacitor.config.ts's
    // androidScheme: "http" — kept https:// too in case anything still
    // resolves that way).
    "http://localhost",
    "https://localhost",
    // Android's dev-mode build (CAPACITOR_DEV_URL, see
    // apps/mobile/rebuild-android.sh) points the WebView straight at this
    // machine's `pnpm dev` over the LAN — so its actual request origin is
    // the dev machine's current LAN IP, not localhost. That IP changes
    // across networks/reboots, so this wildcards the common private
    // ranges instead of hardcoding one address; gated to non-production so
    // it never loosens origin checks on the real deployment.
    ...(env.NODE_ENV !== "production"
      ? [
          "http://192.168.*.*:3000",
          "http://10.*.*.*:3000",
          "http://172.*.*.*:3000",
        ]
      : []),
  ],

  // The native app's session cookie is cross-origin (https://localhost →
  // this server's LAN address) and SameSite defaults to "lax", which
  // browsers/WebViews never send on cross-origin fetch — only "none" would,
  // and that in turn requires `Secure`, which requires HTTPS, which this
  // plain-HTTP LAN dev backend doesn't have. Rather than standing up TLS
  // for local dev, the bearer plugin sidesteps cookies for native entirely:
  // it returns the session token as a `set-auth-token` response header (see
  // auth-client.ts's onSuccess) and accepts it back as a plain
  // `Authorization: Bearer` header — not subject to SameSite at all. Web
  // keeps using cookies unchanged; this only kicks in when a request
  // actually carries that header.
  plugins: [bearer()],

  databaseHooks: {
    session: {
      create: {
        before: async (session) => {
          const user = await db.query.users.findFirst({
            where: eq(users.id, session.userId),
            columns: { accountStatus: true },
          });
          if (user?.accountStatus === "banned") {
            throw new APIError("FORBIDDEN", {
              message: "This account has been banned",
            });
          }
        },
        after: async (session) => {
          await db.insert(authEvents).values({
            id: crypto.randomUUID(),
            userId: session.userId,
            sessionId: session.id,
            type: "sign_in",
            ipAddress: session.ipAddress,
            userAgent: session.userAgent,
          });
        },
      },
      delete: {
        after: async (session) => {
          await db.insert(authEvents).values({
            id: crypto.randomUUID(),
            userId: session.userId,
            sessionId: session.id,
            type: "sign_out",
            ipAddress: session.ipAddress,
            userAgent: session.userAgent,
          });
        },
      },
    },
  },

  user: {
    additionalFields: {
      avatarUrl: {
        type: "string",
        fieldName: "avatar_url",
        required: false,
      },
      role: {
        type: "string",
        fieldName: "role",
        required: false,
        defaultValue: "customer",
        // Role is server-managed only (pro.upgrade, admin). Never accept from signup body.
        input: false,
      },
      accountStatus: {
        type: "string",
        fieldName: "account_status",
        required: false,
        defaultValue: "active",
        input: false,
      },
    },
  },
});

export type Auth = typeof auth;
