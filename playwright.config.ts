import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3015";

export default defineConfig({
  testDir: "./e2e",
  use: { baseURL, browserName: "chromium", serviceWorkers: "block" },
  webServer: {
    command: "npm run dev -- --webpack --hostname 127.0.0.1 --port 3015",
    url: baseURL + "/alejo-tools",
    env: {
      NEXT_PUBLIC_API_BASE_URL: baseURL,
      NEXT_PUBLIC_DETECT_FILE_FIELD: "image",
      NEXT_PUBLIC_BOT_TOKEN_FIELD: "turnstileToken",
      NEXT_PUBLIC_BOT_SESSION_HEADER: "x-bot-session-token",
      NEXT_PUBLIC_MAX_UPLOAD_MB: "8",
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: "browser-test-site-key",
      NEXT_PUBLIC_TURNSTILE_USE_TEST_KEY_IN_DEV: "false",
      NEXT_PUBLIC_BYPASS_TURNSTILE_IN_LOCAL_DEV: "false",
      NEXT_PUBLIC_GA_MEASUREMENT_ID: "",
      NEXT_PUBLIC_APP_ENV: "development",
    },
  },
});
