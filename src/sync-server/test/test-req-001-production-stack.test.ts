import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));

interface Service {
  image?: string;
  command?: string[];
  ports?: { host_ip?: string; published?: string; target?: number }[];
  environment?: Record<string, string | null>;
  build?: { args?: Record<string, string> };
  mem_limit?: string;
  pids_limit?: number;
  logging?: { options?: Record<string, string> };
}

const hasCompose = spawnSync("docker", ["compose", "version"], { stdio: "ignore" }).status === 0;
let copy: string;
const file = (name: string) => join(copy, "deploy/production", name);
const run = (script: string, args: string[] = [], env: NodeJS.ProcessEnv = process.env) => spawnSync(file(script), args, { encoding: "utf8", env });
const setup = (domain = "board.example.com", address = "203.0.113.10", mail = "ops@example.com") => run("setup.sh", [domain, address, mail]);
const settings = () => Object.fromEntries(readFileSync(file(".env"), "utf8").split("\n").flatMap((line) => (/^(\w+)=(.*)$/.exec(line) ? [[RegExp.$1, RegExp.$2]] : [])));

beforeEach(() => {
  copy = mkdtempSync(join(tmpdir(), "production-"));
  cpSync(join(ROOT, "deploy"), join(copy, "deploy"), { recursive: true, filter: (path) => !/production\/(\.env|apps\.json|backups)/.test(path) });
  cpSync(join(ROOT, "docker-compose.yml"), join(copy, "docker-compose.yml"));
});
afterEach(() => rmSync(copy, { recursive: true, force: true }));

describe("req-001-production-stack: the settings of a server", () => {
  it("AC-1: setup writes new secrets that only their owner reads, and shows none", () => {
    const { status, stdout, stderr } = setup();
    expect(status).toBe(0);
    const { DOMAIN, PUBLIC_IP, ACME_EMAIL, SMTP_HOST, OPEN_SIGN_UP, ...rest } = settings();
    expect([DOMAIN, PUBLIC_IP, ACME_EMAIL, SMTP_HOST, OPEN_SIGN_UP]).toEqual(["board.example.com", "203.0.113.10", "ops@example.com", "", "false"]);
    const secrets = Object.entries(rest).filter(([name]) => /SECRET|_PASSWORD$/.test(name) && name !== "SMTP_PASSWORD").map(([, value]) => value);
    expect(secrets).toHaveLength(7);
    expect(new Set(secrets).size).toBe(7);
    for (const secret of secrets) {
      expect(secret).toMatch(/^[0-9a-f]{48}$/);
      expect(stdout + stderr).not.toContain(secret);
    }
    expect(statSync(file(".env")).mode & 0o777).toBe(0o600);
    const apps = JSON.parse(readFileSync(file("apps.json"), "utf8")) as { apps: Record<string, { origins: string[] }> };
    expect(apps.apps["live-board"]?.origins).toEqual(["https://board.example.com"]);
  });

  it("AC-1: setup never replaces the settings of a server", () => {
    setup();
    const before = readFileSync(file(".env"), "utf8");
    expect(setup("other.example.com").status).toBe(1);
    expect(readFileSync(file(".env"), "utf8")).toBe(before);
  });

  it.each([["", "203.0.113.10", "a@b.c"], ["https://board.example.com", "203.0.113.10", "a@b.c"], ["board.example.com", "nowhere", "a@b.c"], ["board.example.com", "203.0.113.10", "$(id)"]])(
    "AC-1: setup refuses %s %s %s, and writes nothing",
    (...args) => {
      expect(setup(...args).status).toBe(2);
      expect(readdirSync(join(copy, "deploy/production"))).not.toContain(".env");
    },
  );
});

describe.skipIf(!hasCompose)("req-001-production-stack: the Compose project", () => {
  function services(more = ""): Record<string, Service> {
    setup();
    writeFileSync(file(".env"), readFileSync(file(".env"), "utf8").replace("SMTP_HOST=", "SMTP_HOST=mail.example.com").replace("SMTP_FROM=", "SMTP_FROM=board@example.com") + more);
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => ["PATH", "HOME"].includes(name)));
    return (JSON.parse(execFileSync(file("compose.sh"), ["config", "--format", "json"], { encoding: "utf8", env })) as { services: Record<string, Service> }).services;
  }

  it("AC-2: only the proxy and the audio are public, and each database account has a password", () => {
    const all = services();
    const open = Object.entries(all).flatMap(([name, { ports }]) => (ports ?? []).filter((port) => port.host_ip !== "127.0.0.1").map((port) => `${name} ${port.published}`));
    expect(new Set(open)).toEqual(new Set(["proxy 80", "proxy 443", "livekit 7881", "livekit 7882"]));
    expect(all).not.toHaveProperty("mailpit");
    expect(all.postgres?.environment).not.toHaveProperty("POSTGRES_HOST_AUTH_METHOD");
    const { POSTGRES_PASSWORD, BOARDS_DB_PASSWORD } = settings();
    expect(all.postgres?.environment?.POSTGRES_PASSWORD).toBe(POSTGRES_PASSWORD);
    expect(all["sync-server"]?.environment).toMatchObject({
      DATABASE_URL: `postgres://boards:${BOARDS_DB_PASSWORD}@postgres:5432/boards`,
      ALLOWED_ORIGINS: "https://board.example.com",
      AUTH_DISABLED: "false",
    });
    // 0000164 REQ-001: the board server mails through the same server as Keycloak, with links that work from outside.
    expect(all["sync-server"]?.environment).toMatchObject({ SMTP_HOST: "mail.example.com", SMTP_FROM: "board@example.com", SMTP_STARTTLS: "true", PAGE_URL: "https://board.example.com", API_URL: "https://sync.board.example.com" });
  });

  it("0000158 REQ-001 AC-1: the proxy takes every address, or only the one in the settings", () => {
    const addresses = (more?: string) => services(more).proxy?.ports?.map(({ host_ip, published }) => `${host_ip ?? "every"} ${published}`);
    expect(addresses()).toEqual(["every 80", "every 443", "every 443"]);
    rmSync(file(".env"));
    expect(addresses("LISTEN_ADDRESS=127.0.0.1\n")).toEqual(["127.0.0.1 80", "127.0.0.1 443", "127.0.0.1 443"]);
  });

  it("AC-2: Keycloak runs in production mode, closed to strangers, with the address of the page", () => {
    const { keycloak } = services();
    expect(keycloak?.command?.[0]).toBe("start");
    expect(keycloak?.environment).toMatchObject({ KC_HOSTNAME: "https://auth.board.example.com", KC_DB: "postgres", OPEN_SIGN_UP: "false", SMTP_STARTTLS: "true", SMTP_AUTH: "true" });
    const urls = Object.entries(keycloak?.environment ?? {}).filter(([name]) => name.startsWith("PAGE_URL"));
    expect(urls.map(([, url]) => url)).toEqual(Array(3).fill("https://board.example.com"));
    // Each address of the realm file has its variable, so no local one stays on a server.
    const realm = readFileSync(join(ROOT, "deploy/keycloak/live-board-realm.json"), "utf8");
    expect(realm.replaceAll(/\$\{PAGE_URL(_[23])?:http:\/\/[\w.]+:\d+\}/g, "")).not.toMatch(/"https?:/);
  });

  it("AC-2: every service has limits on memory, processes, and logs", () => {
    for (const [name, service] of Object.entries(services())) {
      expect([name, Number(service.mem_limit) > 0, (service.pids_limit ?? 0) > 0, service.logging?.options?.["max-size"]]).toEqual([name, true, true, "10m"]);
    }
  });

  it("AC-2: the page connects over TLS to the five hosts", () => {
    const all = services();
    expect(all["canvas-web"]?.build?.args).toMatchObject({
      VITE_SYNC_URL: "wss://sync.board.example.com",
      VITE_OIDC_AUTHORITY: "https://auth.board.example.com/realms/live-board",
      VITE_PROXIMITY_URL: "https://chat.board.example.com",
      VITE_LIVEKIT_URL: all["proximity-server"]?.environment?.LIVEKIT_PUBLIC_URL,
    });
    expect(all.livekit?.command).toContain("203.0.113.10");
  });

  it("AC-2: Compose refuses to start before someone names a mail server", () => {
    setup();
    expect(run("compose.sh", ["config"], { PATH: process.env.PATH, HOME: process.env.HOME }).stderr).toMatch(/set SMTP_(HOST|FROM)/);
  });
});

describe("req-001-production-stack: backups", () => {
  /** Puts a script in place of Compose, which writes its arguments to a log. */
  function fakeCompose(body: string): () => string[] {
    writeFileSync(file("compose.sh"), `#!/bin/sh\necho "$@" >> "${copy}/log"\n${body}\n`);
    chmodSync(file("compose.sh"), 0o755);
    return () => (existsSync(join(copy, "log")) ? readFileSync(join(copy, "log"), "utf8").trim().split("\n") : []);
  }

  it("AC-3: a backup holds both databases, and the newest 14 stay", () => {
    fakeCompose("echo dump");
    for (let day = 1; day <= 20; day++) mkdirSync(file(`backups/2026-01-${String(day).padStart(2, "0")}T000000Z`), { recursive: true });
    const { status, stderr } = run("backup.sh");
    expect([status, stderr]).toEqual([0, ""]);
    const kept = readdirSync(file("backups")).sort();
    expect(kept).toHaveLength(14);
    expect(kept[0]).toBe("2026-01-08T000000Z");
    expect(readdirSync(file(`backups/${kept.at(-1)}`)).sort()).toEqual(["boards.dump", "keycloak.dump"]);
  });

  it("AC-3: a backup that fails gets no name, and drops no older one", () => {
    fakeCompose("exit 1");
    for (let day = 1; day <= 15; day++) mkdirSync(file(`backups/2026-01-${String(day).padStart(2, "0")}T000000Z`), { recursive: true });
    expect(run("backup.sh").status).not.toBe(0);
    expect(readdirSync(file("backups")).filter((name) => name.endsWith("Z"))).toHaveLength(15);
  });

  it("AC-3: a restore needs a whole backup and a clear word, and stops the writers first", () => {
    const log = fakeCompose("cat > /dev/null < /dev/null");
    mkdirSync(file("backups/one"), { recursive: true });
    writeFileSync(file("backups/one/boards.dump"), "x");
    expect(run("restore.sh", [file("backups/one"), "--replace-everything"]).status).toBe(2);
    writeFileSync(file("backups/one/keycloak.dump"), "x");
    expect(run("restore.sh", [file("backups/one")]).status).toBe(2);
    expect(run("restore.sh").status).toBe(2);
    expect(log()).toEqual([]);
    expect(run("restore.sh", [file("backups/one"), "--replace-everything"]).status).toBe(0);
    expect(log().map((line) => line.split(" ").slice(0, 3).join(" "))).toEqual(["up --detach --wait", "stop sync-server keycloak", "exec -T postgres", "exec -T postgres", "up --detach --wait"]);
  });
});
