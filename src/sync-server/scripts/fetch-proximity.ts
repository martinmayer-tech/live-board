// Gets the pinned commit of the proximity service with its libraries, for the tests and the images (ADR-0110).
// It prints the folder. A second run changes nothing. Usage: pnpm run proximity
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { readPin, repositoryRoot } from "./proximity-pin.ts";

const { repository, commit } = readPin();
const folder = join(repositoryRoot(), ".proximity", commit);
if (!existsSync(folder)) {
  // A run that stops halfway leaves a folder with another name, so the next run starts again.
  const partial = `${folder}.partial`;
  rmSync(partial, { recursive: true, force: true });
  mkdirSync(partial, { recursive: true });
  const run = (command: string, ...args: string[]) => execFileSync(command, args, { cwd: partial, stdio: ["ignore", process.stderr, "inherit"] });
  run("git", "init", "--quiet");
  run("git", "fetch", "--quiet", "--depth", "1", repository, commit);
  run("git", "checkout", "--quiet", "--detach", commit);
  run("pnpm", "install", "--frozen-lockfile", "--filter", "proximity-server...");
  renameSync(partial, folder);
}
console.log(folder);
