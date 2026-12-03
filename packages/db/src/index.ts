import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "../schema/index";

const connectionString = process.env.DATABASE_URL!;

// Tuned connection pool:
//  - max: 20 allows more concurrent queries without queueing
//  - idle_timeout: 30 s — release idle connections quickly in low-traffic periods
//  - connect_timeout: 10 s — fail fast if the DB is unreachable at startup
//  - prepare: false — Drizzle generates dynamic SQL; prepared-statement caching
//    adds overhead without benefit for dynamic workloads
const queryClient = postgres(connectionString, {
  max: 20,
  idle_timeout: 30,
  connect_timeout: 10,
  prepare: false,
});

export const db = drizzle(queryClient, { schema });

export type Database = typeof db;

// Re-export schema and drizzle utilities
export { schema };
export { eq, ne, and, or, asc, desc, sql, gte, lte, like, ilike, inArray, isNotNull } from "drizzle-orm";
