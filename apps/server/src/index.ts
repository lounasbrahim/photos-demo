import "dotenv/config";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { trpcServer } from "@hono/trpc-server";

import { env } from "./lib/env";
import { getLanIPv4 } from "./lib/lanIp";
import { auth } from "./auth/auth";
import { appRouter } from "./trpc/router";
import { createContextFactory } from "./trpc/context";
import { createServices } from "./services/index";
import { S3Storage } from "./storage/s3.storage";
import { ProviderRegistry } from "./providers/registry";
import { createWebhookHandler } from "./webhooks/provider-callback";
import { startWorkers } from "./jobs/workers";
import { UsersRepo } from "./repositories/users.repo";

// ─── Initialize dependencies ────────────────────────────────────────────────

// Signed URLs (photos, uploads) are handed to clients, not used by this
// server itself — S3_ENDPOINT is tuned for the server's own connection to
// MinIO (typically "localhost"), which a phone on the same LAN can't reach
// (its own "localhost" is itself). Falls back to swapping in this
// machine's own LAN IP so mobile testing works without hand-maintaining
// S3_PUBLIC_ENDPOINT across network changes; explicit env value (e.g. a
// real domain in production) always wins.
const s3PublicEndpoint = (() => {
  if (env.S3_PUBLIC_ENDPOINT) return env.S3_PUBLIC_ENDPOINT;
  const lanIp = getLanIPv4();
  if (!lanIp) return env.S3_ENDPOINT;
  return env.S3_ENDPOINT.replace(/localhost|127\.0\.0\.1/, lanIp);
})();

const storage = new S3Storage({
  endpoint: env.S3_ENDPOINT,
  publicEndpoint: s3PublicEndpoint,
  region: env.S3_REGION,
  bucket: env.S3_BUCKET,
  accessKey: env.S3_ACCESS_KEY,
  secretKey: env.S3_SECRET_KEY,
});

const providerRegistry = new ProviderRegistry();
const services = createServices(storage, providerRegistry);
const createContext = createContextFactory(services);
const usersRepo = new UsersRepo();

// ─── Create Hono app ────────────────────────────────────────────────────────

const app = new Hono();

// Middleware
app.use("*", logger());
app.use(
  "*",
  cors({
    // http://localhost is the locally-bundled Android build's origin (no
    // dev server involved — see apps/mobile's build-native-bundle.sh and
    // capacitor.config.ts's androidScheme) — a different origin than the
    // browser/dev-server-on-device workflow's http://localhost:3000.
    origin: [
      "http://localhost:3000",
      "http://localhost:3002",
      "http://localhost",
      "https://localhost",
    ],
    credentials: true,
    // Cross-origin responses hide every header from client JS except the
    // ones listed here — without this, auth-client.ts's onSuccess could
    // never actually read the bearer plugin's set-auth-token header (see
    // auth.ts's own comment on why the native app needs it at all).
    exposeHeaders: ["set-auth-token"],
  }),
);

// ─── Health check ───────────────────────────────────────────────────────────

app.get("/health", (c) => c.json({ status: "ok", timestamp: new Date().toISOString() }));

// ─── Better-Auth routes ─────────────────────────────────────────────────────

app.on(["POST", "GET"], "/api/auth/**", async (c) => {
  try {
    return await auth.handler(c.req.raw);
  } catch (error) {
    console.error("[auth] Error:", error);
    return c.json({ error: "Auth error" }, 500);
  }
});

// ─── Photo Upload (multipart — outside tRPC) ─────────────────────────────────

app.post("/api/photos/upload", async (c) => {
  try {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session?.user) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const dbUser = await usersRepo.findById(session.user.id);
    if (!dbUser || dbUser.accountStatus === "banned") {
      return c.json({ error: "Unauthorized" }, 401);
    }
    if (dbUser.accountStatus === "suspended") {
      return c.json({ error: "Account suspended" }, 403);
    }

    const formData = await c.req.formData();
    const file = formData.get("file") as File | null;
    if (!file) {
      return c.json({ error: "No file provided" }, 400);
    }

    const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/heic"];
    if (!allowedTypes.includes(file.type)) {
      return c.json({ error: "Unsupported file type" }, 400);
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const { photo, duplicate } = await services.photos.upload(session.user.id, {
      data: buffer,
      filename: file.name,
      mimeType: file.type,
    });

    return c.json({ photo, duplicate });
  } catch (error) {
    console.error("[upload] Error:", error);
    return c.json({ error: "Upload failed" }, 500);
  }
});

// ─── tRPC ───────────────────────────────────────────────────────────────────

app.use(
  "/trpc/*",
  trpcServer({
    router: appRouter,
    createContext,
    allowMethodOverride: true,
    onError({ path, error }) {
      console.error(`[tRPC] /${path} →`, error.cause ?? error.message);
    },
  }),
);

// ─── Webhooks ───────────────────────────────────────────────────────────────

app.route("/webhooks", createWebhookHandler(providerRegistry));

// ─── Start server ───────────────────────────────────────────────────────────

const port = env.PORT;

// 0.0.0.0 (not 127.0.0.1) so this is reachable directly from a phone on the
// same LAN — needed for the native mobile app's bundled production build,
// which talks to this port directly instead of riding through Vite's dev
// proxy (that proxy relays server-side, loopback-to-loopback, which is why
// 127.0.0.1 was enough for the browser/dev-server-on-device workflow).
serve({ fetch: app.fetch, port, hostname: "0.0.0.0" }, (info) => {
  console.log(`\n🚀 Server running at http://localhost:${info.port}`);
  console.log(`   tRPC:     http://localhost:${info.port}/trpc`);
  console.log(`   Auth:     http://localhost:${info.port}/api/auth`);
  console.log(`   Webhooks: http://localhost:${info.port}/webhooks/:providerId`);
  console.log(`   Health:   http://localhost:${info.port}/health`);
  console.log(`   S3 signed URLs use: ${s3PublicEndpoint}\n`);
});

// ─── Start workers ──────────────────────────────────────────────────────────

if (env.NODE_ENV !== "test") {
  startWorkers(services, storage);
}

// Export for type inference
export type { AppRouter } from "./trpc/router";
