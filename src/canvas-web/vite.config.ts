import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { loadEnv, type Plugin } from "vite";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { contentSecurityPolicy, requireTls } from "./src/csp.ts";
import { emojiChoices, iconChoices } from "./src/picker-data.ts";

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

/** Writes the lists of icons and emoji into small modules, which load on demand (ADR-0144). */
function pickerLists(): Plugin {
  const require = createRequire(import.meta.url);
  const read = <T>(file: string): T => JSON.parse(readFileSync(require.resolve(file), "utf8")) as T;
  const icons = () => iconChoices(read("lucide-static/icon-nodes.json"), read("lucide-static/tags.json"));
  const lists: Record<string, () => unknown> = {
    "virtual:icon-paths": () => icons().map(([name, , path]) => [name, path]),
    "virtual:icon-words": () => icons().map(([, words]) => words),
    "virtual:emoji": () => emojiChoices(read("unicode-emoji-json/data-by-emoji.json"), read("emojilib/dist/emoji-en-US.json")),
  };
  return {
    name: "picker-lists",
    // The licences of the lists ask that their words go along.
    generateBundle() {
      const source = ["lucide-static", "unicode-emoji-json", "emojilib", "uqr"].map((name) => `${name}\n\n${readFileSync(new URL(`node_modules/${name}/LICENSE`, import.meta.url), "utf8")}`).join("\n\n");
      this.emitFile({ type: "asset", fileName: "assets/picker-licences.txt", source });
    },
    resolveId: (id) => (Object.hasOwn(lists, id) ? `\0${id}` : undefined),
    load(id) {
      const list = lists[id.slice(1)];
      // The text parses faster as JSON than as code.
      return id.startsWith("\0") && list ? `export default JSON.parse(${JSON.stringify(JSON.stringify(list()))});` : undefined;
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
  plugins: [react(), contentSecurityPolicyTag(loadEnv(mode, process.cwd(), "VITE_")), offlineWorker(), pickerLists()],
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
