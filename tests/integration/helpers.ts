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
