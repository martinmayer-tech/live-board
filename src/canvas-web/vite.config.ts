import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import { loadEnv, type Plugin } from "vite";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { contentSecurityPolicy, requireTls } from "./src/csp.ts";

/** Writes the Content-Security-Policy into the built page (ADR-0017). The dev server sends none. */
function contentSecurityPolicyTag(env: Record<string, string>): Plugin {
  const addresses = {
    syncUrl: env.VITE_SYNC_URL || undefined,
    oidcAuthority: env.VITE_OIDC_AUTHORITY || undefined,
    proximityUrl: env.VITE_PROXIMITY_URL || undefined,
    livekitUrl: env.VITE_LIVEKIT_URL || undefined,
  };
  const policy = contentSecurityPolicy(addresses);
  return {
    name: "content-security-policy",
    apply: "build",
    buildStart: () => requireTls(addresses),
    transformIndexHtml: () => [
      { tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: policy }, injectTo: "head-prepend" },
    ],
  };
}

/** Builds the service worker, with the list of the files that it keeps (ADR-0140). */
function offlineWorker(): Plugin {
  let publicFiles: string[] = [];
  return {
    name: "offline-worker",
    apply: "build",
    enforce: "post",
    configResolved: ({ publicDir }) => void (publicFiles = readdirSync(publicDir)),
    buildStart() {
      this.emitFile({ type: "chunk", id: "src/offline-worker.ts", fileName: "sw.js" });
    },
    generateBundle: {
      order: "post",
      handler(_, bundle) {
        const { "sw.js": worker, "index.html": page, ...assets } = bundle;
        if (worker?.type !== "chunk" || page?.type !== "asset") throw new Error("the build holds no worker or no page");
        const files = ["/", ...[...Object.keys(assets), ...publicFiles].map((name) => `/${name}`)];
        const version = createHash("sha256").update(files.join()).update(page.source).digest("hex").slice(0, 16);
        const code = worker.code.replace(/\b(\w+)\.__KEPT_FILES__/, () => `(${JSON.stringify({ version, files })})`);
        if (code === worker.code) throw new Error("the worker has no place for its files");
        worker.code = code;
      },
    },
  };
}

/**
 * Library chunks a release can leave cached (ADR-0021). PixiJS gets no group, so its renderers
 * stay in chunks that load on demand.
 */
const libraryChunks = [
  { name: "react", test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
  { name: "sync", test: /node_modules[\\/](yjs|y-indexeddb|y-protocols|lib0|@hocuspocus[\\/][^\\/]+)[\\/]/ },
  { name: "auth", test: /node_modules[\\/]oidc-client-ts[\\/]/ },
];

export default defineConfig(({ mode }) => ({
  plugins: [react(), contentSecurityPolicyTag(loadEnv(mode, process.cwd(), "VITE_")), offlineWorker()],
  // These browsers know light-dark(). A rewrite for older ones would give the board the dark colours too (ADR-0140).
  build: { cssTarget: ["chrome123", "firefox120", "safari17.5"], rolldownOptions: { output: { codeSplitting: { groups: libraryChunks } } } },
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/**/*.test.ts", "src/hook-runtime.ts", "src/editor-harness.ts", "src/voice-chat-fake.ts"],
      reporter: ["text-summary", "json-summary"],
      thresholds: { lines: 76, branches: 70, functions: 71, statements: 74 },
    },
  },
}));
