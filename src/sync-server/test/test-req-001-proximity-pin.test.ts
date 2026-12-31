import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { proximityFolder, readPin, repositoryRoot } from "../scripts/proximity-pin.ts";

const root = repositoryRoot();

describe("0000130 req-001: one pin for the proximity service and its SDK", () => {
  it("reads the commit from Compose, and refuses a file without one", () => {
    expect(readPin()).toEqual({ repository: expect.stringMatching(/^https:\/\/github\.com\/martinmayer-tech\//) as string, commit: expect.stringMatching(/^[0-9a-f]{40}$/) as string });
    expect(() => readPin("services: {}")).toThrow("pins no commit");
  });

  it("holds one SDK file, which the page uses, of the same version as the service", () => {
    const files = readdirSync(join(root, "vendor"));
    const version = /^version: "(.+)"$/m.exec(readFileSync(join(proximityFolder(), "product.yml"), "utf8"))?.[1];
    expect(files).toEqual([`proximity-client-${version}.tgz`]);
    const { dependencies } = JSON.parse(readFileSync(join(root, "src/canvas-web/package.json"), "utf8")) as { dependencies: Record<string, string> };
    expect(dependencies["proximity-client"]).toBe(`file:../../vendor/${files[0]}`);
    const manifest = JSON.parse(execFileSync("tar", ["-xzOf", join(root, "vendor", files[0]!), "package/package.json"], { encoding: "utf8" })) as { version: string; proximityContract: string };
    expect(manifest.version).toBe(version);
    const contract = join(proximityFolder(), "contract/openapi.yaml");
    expect(existsSync(contract)).toBe(true);
    expect(/^ {2}version: "?([\d.]+)"?$/m.exec(readFileSync(contract, "utf8"))?.[1]).toBe(manifest.proximityContract);
  });
});
