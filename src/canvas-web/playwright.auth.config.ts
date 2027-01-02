import { randomBytes } from "node:crypto";
import { defineConfig } from "@playwright/test";
import { CONTROL_PORT, NEWS_MAIL_PORT, PAGE_ORIGIN, SERVICE_PORTS, SYNC_PORT } from "./e2e-auth/ports.ts";
import { chromiumProject, crossProjects } from "./e2e/cross-browser.ts";

// Sign-in suite (0000003 REQ-002). It needs Keycloak with realm `live-board` at KEYCLOAK_URL,
// and KEYCLOAK_ADMIN_PASSWORD so global setup can create a test user. Voice needs LIVEKIT_BIN, and LIVE_BOARD_BACKEND_SECRET
// with the value that Keycloak imported for the client `live-board-backend` (ADR-0103).
const keycloak = process.env.KEYCLOAK_URL ?? "http://localhost:8080";
const issuer = `${keycloak}/realms/live-board`;
// A random secret per run turns agent tokens on for the token panel test, with no secret in the repo (ADR-0063).
const agentTokenSecret = randomBytes(32).toString("hex");

export default defineConfig({
  testDir: "./e2e-auth",
  globalSetup: "./e2e-auth/global-setup.ts",
  timeout: 60_000,
  // Firefox and WebKit need LiveKit on different networks, so their tests take turns (e2e-auth/voice.ts).
  ...(process.env.PW_CROSS === "1" ? { workers: 1 } : {}),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never", outputFolder: "playwright-report-auth" }]] : "list",
  use: {
    baseURL: PAGE_ORIGIN,
    trace: "off",
  },
  projects: [chromiumProject(), ...crossProjects(["**/test-req-002-browser-sign-in.spec.ts", "**/test-req-003-signed-in-voice.spec.ts"])],
  webServer: [
    {
      command: "node --experimental-strip-types e2e-auth/voice-services.ts",
      url: `http://127.0.0.1:${CONTROL_PORT}/`,
      env: { OIDC_ISSUER: issuer },
      gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
      reuseExistingServer: false,
    },
    {
      command: "node --experimental-strip-types src/main.ts",
      cwd: "../sync-server",
      url: `http://127.0.0.1:${SYNC_PORT}/healthz`,
      env: {
        PORT: String(SYNC_PORT),
        OIDC_ISSUER: issuer,
        ALLOWED_ORIGINS: PAGE_ORIGIN,
        AGENT_TOKEN_SECRET: agentTokenSecret,
        SMTP_HOST: "127.0.0.1",
        SMTP_PORT: String(NEWS_MAIL_PORT),
        SMTP_FROM: "live-board@example.test",
        SMTP_STARTTLS: "false",
        PAGE_URL: PAGE_ORIGIN,
        API_URL: `http://127.0.0.1:${SYNC_PORT}`,
        MAIL_AFTER_MINUTES: "0",
        PROXIMITY_URL: `http://127.0.0.1:${SERVICE_PORTS.service}`,
        PROXIMITY_CLIENT_SECRET: process.env.LIVE_BOARD_BACKEND_SECRET ?? "",
      },
      reuseExistingServer: false,
    },
    {
      command: "pnpm exec vite --host localhost --port 5174 --strictPort",
      url: PAGE_ORIGIN,
      env: {
        VITE_SYNC_URL: `ws://localhost:${SYNC_PORT}`,
        VITE_OIDC_AUTHORITY: issuer,
        VITE_OIDC_CLIENT_ID: "canvas-web",
        VITE_PROXIMITY_URL: `http://127.0.0.1:${SERVICE_PORTS.service}`,
        VITE_LIVEKIT_URL: `ws://127.0.0.1:${SERVICE_PORTS.media}`,
      },
      reuseExistingServer: false,
    },
  ],
});
