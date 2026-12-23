import pg from "pg";
import { migrate } from "../../scripts/migrate.ts";
import {
  testDatabaseUrl,
  workerDatabaseUrl,
  WORKERS,
} from "./test-database.ts";

export default async function setup() {
  const client = new pg.Client({ connectionString: testDatabaseUrl() });
  await client.connect();
  for (let worker = 1; worker <= WORKERS; worker += 1) {
    const url = workerDatabaseUrl(worker);
    const name = client.escapeIdentifier(new URL(url).pathname.slice(1));
    await client.query(`drop database if exists ${name} with (force)`);
    await client.query(`create database ${name}`);
    await migrate(url);
  }
  await client.end();
}
