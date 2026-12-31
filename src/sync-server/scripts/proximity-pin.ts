import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** Mutation runs copy this package to another folder, so the root is looked up instead of counted. */
export function repositoryRoot(): string {
  let folder = dirname(fileURLToPath(import.meta.url));
  while (!existsSync(join(folder, "pnpm-workspace.yaml"))) folder = dirname(folder);
  return folder;
}

export interface Pin {
  repository: string;
  commit: string;
}

/** docker-compose.yml holds the one pin of the proximity service. The SDK in vendor/ comes from the same commit (ADR-0110). */
export function readPin(compose = readFileSync(join(repositoryRoot(), "docker-compose.yml"), "utf8")): Pin {
  const [, repository, commit] = /\$\{PROXIMITY_CONTEXT:-(https:\/\/\S+\.git)#([0-9a-f]{40})\}/.exec(compose) ?? [];
  if (!repository || !commit) throw new Error("docker-compose.yml pins no commit of the proximity service");
  return { repository, commit };
}

/** The checkout of the pinned commit, which `pnpm run proximity` makes. PROXIMITY_CONTEXT names another one. */
export function proximityFolder(): string {
  return process.env.PROXIMITY_CONTEXT || join(repositoryRoot(), ".proximity", readPin().commit);
}

/** The folder of the service, ready to start. */
export function serviceFolder(): string {
  const folder = join(proximityFolder(), "src/proximity-server");
  if (!existsSync(join(folder, "node_modules"))) throw new Error("the proximity service is missing. Run: pnpm run proximity");
  return folder;
}
