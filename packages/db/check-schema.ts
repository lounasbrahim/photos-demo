import "dotenv/config";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getTableColumns, getTableName, is, Table } from "drizzle-orm";
import postgres from "postgres";
import * as schema from "./schema/index";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is not set");

const sql = postgres(connectionString, { max: 1, prepare: false });

try {
  const actualRows = await sql<{ table_name: string; column_name: string }[]>`
    select table_name, column_name
    from information_schema.columns
    where table_schema = current_schema()
  `;
  const actual = new Set(actualRows.map((row) => `${row.table_name}.${row.column_name}`));
  const expected = Object.values(schema)
    .flatMap((value) => {
      if (!is(value, Table)) return [];
      const table = value as Table;
      const tableName = getTableName(table);
      return Object.values(getTableColumns(table)).map((column) => `${tableName}.${column.name}`);
    });
  const missing = expected.filter((column) => !actual.has(column)).sort();
  const journal = JSON.parse(
    readFileSync(join(import.meta.dirname, "migrations/meta/_journal.json"), "utf8"),
  ) as { entries: Array<{ tag: string; when: number }> };
  const [migrationState] = await sql<{ latest: string | null }[]>`
    select max(created_at)::text as latest from drizzle.__drizzle_migrations
  `;
  const latestTracked = Number(migrationState?.latest ?? 0);
  const latestDeclared = journal.entries.at(-1);

  if (missing.length) {
    console.error(`Database schema is missing ${missing.length} declared column(s):`);
    for (const column of missing) console.error(`- ${column}`);
    process.exitCode = 1;
  } else {
    console.log(`Database schema check passed (${expected.length} declared columns).`);
  }
  if (latestDeclared && latestTracked < latestDeclared.when) {
    console.warn(
      `Warning: the Drizzle journal is tracked only through timestamp ${latestTracked}; `
      + `the latest declared migration is ${latestDeclared.tag}. The schema may have been updated with db:push.`,
    );
  }
} finally {
  await sql.end();
}
