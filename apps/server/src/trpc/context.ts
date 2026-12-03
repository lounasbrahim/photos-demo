import type { FetchCreateContextFnOptions } from "@trpc/server/adapters/fetch";
import { parseAccountStatus, parseUserRole, type AccountStatus, type UserRole } from "@photos/shared";
import { auth } from "../auth/auth";
import { db, eq } from "@photos/db";
import { users } from "@photos/db/schema";
import type { Services } from "../services/index";

export type ContextUser = {
  id: string;
  email: string;
  name: string | null;
  role: UserRole;
  accountStatus: AccountStatus;
};

export type Context = {
  user: ContextUser | null;
  db: typeof db;
  services: Services;
};

// ─── Session cache ───────────────────────────────────────────────────────────
//
// auth.api.getSession() hits the database on every call.
// With tRPC batching, one HTTP request may trigger many procedures — but
// polling (UploadsPage refetches every 3 s) and multi-step page loads still
// add up to dozens of session lookups per minute.
//
// A 30-second in-memory cache indexed by the session token cuts nearly all
// repeated DB reads for active users at the cost of at most 30 s of
// stale-session visibility (acceptable for most apps).

const SESSION_CACHE_TTL_MS = 30_000;

type CachedSession = {
  user: ContextUser | null;
  expiresAt: number;
};

const sessionCache = new Map<string, CachedSession>();

// Evict stale entries every 5 minutes so the Map doesn't grow indefinitely
setInterval(
  () => {
    const now = Date.now();
    for (const [key, entry] of sessionCache) {
      if (entry.expiresAt < now) sessionCache.delete(key);
    }
  },
  5 * 60 * 1000,
).unref(); // don't block process exit

/** Clear cached session data (e.g. after role upgrade). */
export function invalidateSessionCache(token?: string | null) {
  if (token) {
    sessionCache.delete(token);
    return;
  }
  sessionCache.clear();
}

function toContextUser(
  user: {
    id: string;
    email: string;
    name: string | null;
    role?: string | null;
    accountStatus?: string | null;
  },
): ContextUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: parseUserRole(user.role),
    accountStatus: parseAccountStatus(user.accountStatus),
  };
}
function extractSessionToken(cookieHeader: string): string | null {
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith("better-auth.session_token=")) {
      return decodeURIComponent(trimmed.slice("better-auth.session_token=".length));
    }
  }
  return null;
}

// ─── Context factory ─────────────────────────────────────────────────────────

export function createContextFactory(services: Services) {
  return async function createContext(
    opts: FetchCreateContextFnOptions,
  ): Promise<Context> {
    const cookieHeader = opts.req.headers.get("cookie") ?? "";
    const token = extractSessionToken(cookieHeader);

    // Fast path: return cached user without hitting the DB
    if (token) {
      const cached = sessionCache.get(token);
      if (cached && cached.expiresAt > Date.now()) {
        return { user: cached.user, db, services };
      }
    }

    // Slow path: validate session against the database
    const session = await auth.api.getSession({ headers: opts.req.headers });
    let user: ContextUser | null = null;
    if (session?.user) {
      const dbUser = await db.query.users.findFirst({
        where: eq(users.id, session.user.id),
        columns: {
          id: true,
          email: true,
          name: true,
          role: true,
          accountStatus: true,
        },
      });
      if (dbUser && dbUser.accountStatus !== "banned") {
        user = toContextUser(dbUser);
      }
    }

    // Populate cache for subsequent requests
    if (token) {
      sessionCache.set(token, {
        user,
        expiresAt: Date.now() + SESSION_CACHE_TTL_MS,
      });
    }

    return { user, db, services };
  };
}
