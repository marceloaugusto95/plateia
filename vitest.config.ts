import { defineConfig } from "vitest/config";
import { testDatabaseUrl } from "./tests/integration/test-database";

export default defineConfig({
  resolve: { alias: { "@": import.meta.dirname } },
  test: {
    projects: [
      {
        extends: true,
        test: { name: "unit", include: ["tests/unit/**/*.test.ts"] },
      },
      {
        extends: true,
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          globalSetup: "./tests/integration/global-setup.ts",
          // One database, so one file at a time.
          fileParallelism: false,
          testTimeout: 30_000,
          hookTimeout: 30_000,
          env: {
            DATABASE_URL: testDatabaseUrl(),
            DATABASE_URL_UNPOOLED: testDatabaseUrl(),
            SESSION_SECRET: "only-for-tests-only-for-tests-only",
          },
        },
      },
    ],
  },
});
