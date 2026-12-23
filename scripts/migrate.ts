// Applies the files in db/migrations that this database has not seen yet.
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import pg from "pg";
import { directConnectionString } from "../lib/db.ts";

const FOLDER = join(import.meta.dirname, "..", "db", "migrations");
/** Any fixed number. Two deploys at once take turns instead of clashing. */
const LOCK = 7_245_001;

export async function migrate(connectionString: string): Promise<string[]> {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query("select pg_advisory_lock($1)", [LOCK]);
    await client.query(`
      create table if not exists schema_migrations (
        name text primary key,
        applied_at timestamptz not null default now()
      )`);
    const { rows } = await client.query<{ name: string }>(
      "select name from schema_migrations",
    );
    const known = new Set(rows.map((row) => row.name));
    const files = await readdir(FOLDER);
    const pending = files
      .filter((name) => name.endsWith(".sql") && !known.has(name))
      .sort();

    for (const name of pending) {
      await client.query("begin");
      await client.query(await readFile(join(FOLDER, name), "utf8"));
      await client.query("insert into schema_migrations (name) values ($1)", [
        name,
      ]);
      await client.query("commit");
    }
    return pending;
  } finally {
    // Closing the connection also undoes an unfinished migration and frees the lock.
    await client.end();
  }
}

const calledDirectly =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (calledDirectly) {
  const applied = await migrate(directConnectionString());
  console.log(
    applied.length > 0
      ? `Applied: ${applied.join(", ")}`
      : "Database is up to date",
  );
}
