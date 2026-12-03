function required(key: string): string {
  const value = process.env[key];
  if (!value) throw new Error(`Missing required env var: ${key}`);
  return value;
}

function optional(key: string, defaultValue: string): string {
  return process.env[key] ?? defaultValue;
}

export const env = {
  // Server
  PORT: parseInt(optional("PORT", "3001"), 10),
  NODE_ENV: optional("NODE_ENV", "development"),

  // Database
  DATABASE_URL: required("DATABASE_URL"),

  // Redis
  REDIS_URL: required("REDIS_URL"),

  // S3
  S3_ENDPOINT: required("S3_ENDPOINT"),
  // Host used when building signed URLs returned to clients — S3_ENDPOINT
  // itself is often "localhost" (correct for the server's own connection to
  // MinIO, meaningless to a phone on the same LAN). Left unset, the server
  // auto-substitutes its own LAN IP (see lib/lanIp.ts) instead of requiring
  // this to be hand-maintained.
  S3_PUBLIC_ENDPOINT: process.env.S3_PUBLIC_ENDPOINT,
  S3_REGION: optional("S3_REGION", "us-east-1"),
  S3_BUCKET: required("S3_BUCKET"),
  S3_ACCESS_KEY: required("S3_ACCESS_KEY"),
  S3_SECRET_KEY: required("S3_SECRET_KEY"),

  // Auth
  BETTER_AUTH_SECRET: required("BETTER_AUTH_SECRET"),
  BETTER_AUTH_URL: required("BETTER_AUTH_URL"),
} as const;
