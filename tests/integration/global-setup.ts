import pg from "pg";
import { migrate } from "../../scripts/migrate.ts";
import { testDatabaseUrl } from "./test-database";

export default async function setup() {
  const url = testDatabaseUrl();
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  await client.query("drop schema public cascade");
  await client.query("create schema public");
  await client.end();
  await migrate(url);
}
