import { execFileSync } from "node:child_process";
import type { PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { directConnectionString, getPool, read, tx } from "@/lib/db";
import { migrate } from "../../scripts/migrate.ts";
import { sql, warmUpPool } from "./helpers";

const fail = (client: PoolClient, code: string) =>
  client.query(
    `do $$ begin raise exception 'forced' using errcode = '${code}'; end $$`,
  );

/**
 * The database went to sleep while this server was frozen. Another process does
 * it, and this one waits without noticing that its connections are gone.
 */
function dropEveryConnection() {
  const script = `
    import pg from "pg";
    const client = new pg.Client(process.env.DATABASE_URL_UNPOOLED);
    await client.connect();
    await client.query(
      "select pg_terminate_backend(pid) from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid()",
    );
    await client.end();`;
  execFileSync(process.execPath, ["--input-type=module", "--eval", script]);
}

beforeAll(async () => {
  await sql("create table if not exists scratch (value text)");
  await sql("create sequence if not exists scratch_attempts");
});

afterAll(async () => {
  await sql("drop table scratch");
  await sql("drop sequence scratch_attempts");
  await getPool().end();
});

describe("tx", () => {
  it("undoes everything when the work fails", async () => {
    await expect(
      tx(async (client) => {
        await client.query("insert into scratch values ('half done')");
        throw new Error("stop");
      }),
    ).rejects.toThrow("stop");

    expect(await sql("select * from scratch")).toEqual([]);
  });

  it("repeats a transaction that Postgres aborted because of contention", async () => {
    let attempts = 0;
    const result = await tx(async (client) => {
      attempts += 1;
      if (attempts < 3) await fail(client, "40P01");
      return "done";
    });

    expect(result).toBe("done");
    expect(attempts).toBe(3);
  });

  it("gives up after three aborted attempts", async () => {
    let attempts = 0;
    await expect(
      tx(async (client) => {
        attempts += 1;
        await fail(client, "40001");
      }),
    ).rejects.toMatchObject({ code: "40001" });

    expect(attempts).toBe(3);
  });

  it("does not repeat any other error", async () => {
    let attempts = 0;
    await expect(
      tx(async (client) => {
        attempts += 1;
        await fail(client, "23505");
      }),
    ).rejects.toMatchObject({ code: "23505" });

    expect(attempts).toBe(1);
  });

  it("starts even when every connection of the pool is dead", async () => {
    await warmUpPool();
    dropEveryConnection();
    const alive = tx(async (client) => {
      const { rows } = await client.query("select 1 as alive");
      return rows;
    });
    expect(await alive).toEqual([{ alive: 1 }]);
  });

  it("rejects when the connection drops halfway, without crashing", async () => {
    await expect(
      tx((client) =>
        client.query(
          "select pg_terminate_backend(pg_backend_pid()), pg_sleep(5)",
        ),
      ),
    ).rejects.toThrow();

    expect(await sql("select 1 as alive")).toEqual([{ alive: 1 }]);
  });
});

describe("read", () => {
  it("tries once more when the server drops the connection", async () => {
    await sql("select setval('scratch_attempts', 1, false)");

    const rows = await read<{ attempt: number }>(`
      with current as (select nextval('scratch_attempts')::int as attempt)
      select attempt,
             case when attempt = 1
               then pg_terminate_backend(pg_backend_pid())::text || pg_sleep(5)::text
             end as dropped
        from current`);

    expect(rows[0]?.attempt).toBe(2);
  });

  it("answers even when every connection of the pool is dead", async () => {
    await warmUpPool();
    dropEveryConnection();
    expect(await read("select 1 as alive")).toEqual([{ alive: 1 }]);
  });
});

describe("migrate", () => {
  it("applies nothing the second time", async () => {
    expect(await migrate(directConnectionString())).toEqual([]);
  });
});
