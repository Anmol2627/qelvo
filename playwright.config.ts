import { defineConfig } from "@playwright/test";
const env = {
  DATABASE_URL: "sqlite:///.data/e2e-" + process.pid + ".db",
  SUPABASE_URL: "",
  SUPABASE_PUBLISHABLE_KEY: "",
  QELVO_KEYS: "",
  HOSTED: "false",
  PUBLIC_ORIGIN: "http://127.0.0.1:8012",
};
process.env.BASE_URL = env.PUBLIC_ORIGIN;
export default defineConfig({
  testDir: "tests",
  workers: 1,
  timeout: 75000,
  expect: { timeout: 15000 },
  use: { baseURL: env.PUBLIC_ORIGIN },
  webServer: {
    command: "uv run python -m tests.browser",
    url: env.PUBLIC_ORIGIN + "/api/settings",
    env,
    timeout: 90000,
  },
});
