import { workerDatabaseUrl } from "./test-database.ts";

const url = workerDatabaseUrl(Number(process.env.VITEST_POOL_ID));

process.env.DATABASE_URL = url;
process.env.DATABASE_URL_UNPOOLED = url;
process.env.SESSION_SECRET = "only-for-tests-only-for-tests-only";
