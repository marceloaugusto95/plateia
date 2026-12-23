import type { PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool, read, tx } from "@/lib/db";
import { migrate } from "../../scripts/migrate.ts";
import { testDatabaseUrl } from "./test-database";
import { sql } from "./helpers";

const fail = (client: PoolClient, code: string) =>
  client.query(
    `do $$ begin raise exception 'forced' using errcode = '${code}'; end $$`,
  );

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
});

describe("migrate", () => {
  it("applies nothing the second time", async () => {
    expect(await migrate(testDatabaseUrl())).toEqual([]);
  });
});
