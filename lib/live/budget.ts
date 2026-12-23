import type { ClientBase, Pool } from "pg";
import { getPool, read } from "@/lib/db";

/**
 * A server is billed for as long as it keeps a screen connected. Four hours a
 * day stay inside the free plan. After that, screens ask for news on their own.
 */
export const LIVE_SECONDS_PER_DAY = 4 * 60 * 60;

export async function secondsUsedToday(): Promise<number> {
  const [today] = await read<{ seconds: number }>(
    "select seconds from live_usage where day = current_date",
  );
  return today?.seconds ?? 0;
}

/** Counts more connected time and says how much was used today. */
export async function addLiveSeconds(
  seconds: number,
  database: ClientBase | Pool = getPool(),
): Promise<number> {
  const { rows } = await database.query<{ seconds: number }>(
    `insert into live_usage (day, seconds) values (current_date, $1)
     on conflict (day) do update set seconds = live_usage.seconds + excluded.seconds
     returning seconds`,
    [seconds],
  );
  return rows[0]!.seconds;
}
