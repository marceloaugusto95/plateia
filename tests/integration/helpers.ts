import { afterAll, beforeEach } from "vitest";
import { getPool } from "@/lib/db";

export async function sql<T extends object = Record<string, unknown>>(
  text: string,
  values: unknown[] = [],
): Promise<T[]> {
  const { rows } = await getPool().query<T>(text, values);
  return rows;
}

export function useCleanDatabase() {
  beforeEach(async () => {
    await sql("truncate rooms cascade");
  });
  afterAll(async () => {
    await getPool().end();
  });
}

/** Opening connections is slow. Without this, "simultaneous" requests would queue up behind it. */
export async function warmUpPool() {
  const { max } = getPool().options;
  await Promise.all(
    Array.from({ length: max }, () => sql("select pg_sleep(0.2)")),
  );
}
