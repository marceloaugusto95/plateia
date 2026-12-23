import { defineConfig, devices } from "@playwright/test";
import { testDatabaseUrl } from "./tests/integration/test-database.ts";

const PORT = 3100;
const isCI = Boolean(process.env.CI);

/** Runs against the production build, so "pnpm build" comes first. */
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  workers: 2,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  // Longer than the 5 seconds between two questions of a screen that is not live.
  expect: { timeout: 10_000 },
  reporter: isCI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: devices["Desktop Chrome"] },
    {
      name: "phone",
      use: devices["Pixel 7"],
      testMatch: "purchase.spec.ts",
    },
  ],
  webServer: {
    command: `node scripts/migrate.ts && pnpm start -p ${PORT}`,
    url: `http://localhost:${PORT}/robots.txt`,
    env: {
      DATABASE_URL: testDatabaseUrl(),
      DATABASE_URL_UNPOOLED: testDatabaseUrl(),
      SESSION_SECRET: "only-for-tests-only-for-tests-only",
      // Without a key the site uses its own simulated payment page.
      STRIPE_SECRET_KEY: "",
    },
  },
});
