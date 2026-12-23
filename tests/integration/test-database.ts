const DEFAULT_URL = "postgres://postgres:postgres@127.0.0.1:54329/plateia_test";

/** Test files run side by side, each worker with its own database. */
export const WORKERS = 2;

/** The suite wipes its databases, so it only accepts a local one named `*_test`. */
export function testDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL ?? DEFAULT_URL;
  const { hostname, pathname } = new URL(url);
  const isLocal = ["127.0.0.1", "localhost", "[::1]"].includes(hostname);
  if (!isLocal || !pathname.endsWith("_test")) {
    throw new Error(
      "TEST_DATABASE_URL must point to a local database whose name ends in _test",
    );
  }
  return url;
}

export function workerDatabaseUrl(worker: number): string {
  const url = new URL(testDatabaseUrl());
  url.pathname = url.pathname.replace(/_test$/, `_${worker}_test`);
  return url.href;
}
