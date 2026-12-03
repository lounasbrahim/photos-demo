import { createHash } from "node:crypto";
import { verifyPassword } from "better-auth/crypto";
import { TRPCError } from "@trpc/server";

const SUCCESS_TTL_MS = 5 * 60 * 1000;
const FAILURE_WINDOW_MS = 60 * 1000;
const MAX_ATTEMPTS_PER_WINDOW = 5;
const MAX_GUARD_ENTRIES = 10_000;

const successfulChecks = new Map<string, number>();
const inFlightChecks = new Map<string, Promise<boolean>>();
const attempts = new Map<string, { count: number; resetAt: number }>();

function setBounded<K, V>(map: Map<K, V>, key: K, value: V) {
  map.delete(key);
  map.set(key, value);
  if (map.size > MAX_GUARD_ENTRIES) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
}

function cacheKey(token: string, passwordHash: string, password: string) {
  return createHash("sha256")
    .update(token)
    .update("\0")
    .update(passwordHash)
    .update("\0")
    .update(password)
    .digest("hex");
}

/**
 * Verifies a share password without repeating scrypt for every query in a
 * rendered gallery. Successful checks are cached briefly and concurrent
 * identical checks share one promise. Failed guesses are bounded per share
 * token so a public endpoint cannot be used as an unthrottled scrypt worker.
 */
export async function assertSharePassword(
  token: string,
  passwordHash: string | null,
  password?: string,
) {
  if (!passwordHash) return;
  if (!password) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Password required" });
  }

  const now = Date.now();
  const key = cacheKey(token, passwordHash, password);
  const cachedUntil = successfulChecks.get(key);
  if (cachedUntil && cachedUntil > now) return;
  if (cachedUntil) successfulChecks.delete(key);

  const ongoing = inFlightChecks.get(key);
  if (ongoing) {
    if (!(await ongoing)) {
      throw new TRPCError({ code: "UNAUTHORIZED", message: "Incorrect password" });
    }
    attempts.delete(token);
    setBounded(successfulChecks, key, now + SUCCESS_TTL_MS);
    return;
  }

  const attempt = attempts.get(token);
  const current = !attempt || attempt.resetAt <= now
    ? { count: 0, resetAt: now + FAILURE_WINDOW_MS }
    : attempt;
  if (current.count >= MAX_ATTEMPTS_PER_WINDOW) {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "Too many password attempts. Please try again shortly.",
    });
  }
  current.count += 1;
  setBounded(attempts, token, current);

  const check = verifyPassword({ hash: passwordHash, password });
  inFlightChecks.set(key, check);

  try {
    if (!(await check)) {
      throw new TRPCError({ code: "UNAUTHORIZED", message: "Incorrect password" });
    }
    attempts.delete(token);
    setBounded(successfulChecks, key, now + SUCCESS_TTL_MS);
  } finally {
    if (inFlightChecks.get(key) === check) inFlightChecks.delete(key);
  }
}

export function resetSharePasswordGuardForTests() {
  successfulChecks.clear();
  inFlightChecks.clear();
  attempts.clear();
}
