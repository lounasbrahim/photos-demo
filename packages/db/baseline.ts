/**
 * Baseline drizzle migrations when the DB was created via `db:push` instead of
 * `db:migrate`. Marks migrations 0000–0004 as already applied so only new
 * migrations (e.g. 0005) run on the next `pnpm db:migrate`.
 *
 * Safe to run multiple times — no-op if migrations are already tracked.
 */
import "dotenv/config";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";

const migrationsFolder = join(import.meta.dirname, "migrations");
const journal = JSON.parse(
  readFileSync(join(migrationsFolder, "meta/_journal.json"), "utf8"),
) as {
  entries: Array<{ tag: string; when: number }>;
};

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

const sql = postgres(connectionString);

try {
  const [{ count }] = await sql<{ count: number }[]>`
    SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations
  `;

  if (count > 0) {
    console.log("Migrations already tracked — baseline not needed.");
    process.exit(0);
  }

  const [usersTable] = await sql`
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'users'
    LIMIT 1
  `;

  if (!usersTable) {
    console.log("Fresh database — run `pnpm db:migrate` directly.");
    process.exit(0);
  }

  const toBaseline = journal.entries.filter(
    (e) => e.tag !== "0005_book_order_shares",
  );

  for (const entry of toBaseline) {
    const content = readFileSync(
      join(migrationsFolder, `${entry.tag}.sql`),
      "utf8",
    );
    const hash = createHash("sha256").update(content).digest("hex");
    await sql`
      INSERT INTO drizzle.__drizzle_migrations (hash, created_at)
      VALUES (${hash}, ${entry.when})
    `;
    console.log(`Baselined ${entry.tag}`);
  }

  console.log("Done. Run `pnpm db:migrate` to apply pending migrations.");
} finally {
  await sql.end();
}
