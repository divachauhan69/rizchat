import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:5174",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: {
          args: [
            "--use-fake-ui-for-media-stream",
            "--use-fake-device-for-media-stream",
          ],
        },
      },
    },
  ],
  webServer: [
    {
      command: "npm --workspace @cipherchat-calling/server run dev",
      url: "http://127.0.0.1:4100/api/health",
      reuseExistingServer: true,
      env: {
        PORT: "4100",
        CLIENT_ORIGIN: "http://127.0.0.1:5174,http://localhost:5174",
        MONGODB_URI: process.env.TEST_MONGODB_URI ?? "mongodb://127.0.0.1:27017/cipherchat_calling_test",
        CALL_RING_TIMEOUT_MS: "20000",
      },
    },
    {
      command: "npm --workspace @cipherchat-calling/client run dev -- --port 5174",
      url: "http://127.0.0.1:5174",
      reuseExistingServer: true,
      env: {
        VITE_CALL_API_URL: "http://127.0.0.1:4100/api",
        VITE_CALL_SOCKET_URL: "http://127.0.0.1:4100",
      },
    },
  ],
});
