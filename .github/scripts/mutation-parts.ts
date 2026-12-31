// Runs the mutation tests of a package in parts beside each other, and gives one score for all of them (ADR-0126, ADR-0128).
// Start it in the folder of the package.
//
//   node ../../.github/scripts/mutation-parts.ts run <part> <parts>   mutates the files of one part, and writes its report
//   node ../../.github/scripts/mutation-parts.ts score <parts>        reads every report, and fails below the floor of stryker.config.json
import { spawnSync } from "node:child_process";
import { globSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const REPORTS = "reports/mutation";
const reportOf = (part: number) => `${REPORTS}/part-${part}.json`;
const DETECTED = ["Killed", "Timeout"];
const UNDETECTED = ["Survived", "NoCoverage"];

interface Config {
  mutate: string[];
  thresholds: { break: number };
}
export interface SizedFile {
  name: string;
  size: number;
}
export interface Report {
  files: Record<string, { mutants: { status: string }[] }>;
}

/** The files that the config mutates, each with its size. */
export function mutatedFiles(mutate: readonly string[]): SizedFile[] {
  const left = new Set(mutate.filter((glob) => !glob.startsWith("!")).flatMap((glob) => globSync(glob)));
  for (const glob of mutate.filter((entry) => entry.startsWith("!"))) for (const file of globSync(glob.slice(1))) left.delete(file);
  return [...left].map((name) => ({ name, size: statSync(name).size }));
}

/** Gives each file to the part with the least text so far, largest file first. The same files always give the same parts. */
export function splitFiles(files: readonly SizedFile[], parts: number): string[][] {
  const split = Array.from({ length: parts }, () => ({ size: 0, names: [] as string[] }));
  const ordered = [...files].sort((a, b) => b.size - a.size || (a.name < b.name ? -1 : 1));
  for (const { name, size } of ordered) {
    const least = split.reduce((best, part) => (part.size < best.size ? part : best));
    least.size += size;
    least.names.push(name);
  }
  return split.map(({ names }) => names);
}

/** The score over all parts, as Stryker counts it. A report must hold mutants, and only of files in its own part. */
export function scoreOf(reports: readonly Report[], split: readonly string[][]): number {
  let detected = 0;
  let undetected = 0;
  for (const [i, { files }] of reports.entries()) {
    const other = Object.keys(files).find((name) => !split[i]?.includes(name));
    if (other) throw new Error(`Part ${i + 1} holds ${other}, which belongs to another part.`);
    const states = Object.values(files).flatMap(({ mutants }) => mutants.map(({ status }) => status));
    if (states.length === 0) throw new Error(`Part ${i + 1} holds no mutants.`);
    if (states.includes("Pending")) throw new Error(`Part ${i + 1} did not finish.`);
    detected += states.filter((status) => DETECTED.includes(status)).length;
    undetected += states.filter((status) => UNDETECTED.includes(status)).length;
  }
  return (100 * detected) / (detected + undetected);
}

function run(config: Config, part: number, split: string[][]): number {
  const mutate = split[part - 1];
  if (!mutate?.length) throw new Error(`There is no part ${part}.`);
  mkdirSync(REPORTS, { recursive: true });
  const path = `${REPORTS}/part-${part}.config.json`;
  // One part has no floor. The score of all parts has it.
  writeFileSync(path, JSON.stringify({ ...config, mutate, jsonReporter: { fileName: reportOf(part) }, thresholds: { ...config.thresholds, break: null } }));
  return spawnSync("pnpm", ["exec", "stryker", "run", path], { stdio: "inherit" }).status ?? 1;
}

function score(config: Config, split: string[][]): number {
  const reports = split.map((_, i) => JSON.parse(readFileSync(reportOf(i + 1), "utf8")) as Report);
  const total = scoreOf(reports, split);
  const floor = config.thresholds.break;
  console.log(`Mutation score of ${split.length} parts: ${total.toFixed(2)}. The floor is ${floor}.`);
  return total >= floor ? 0 : 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [command, ...numbers] = process.argv.slice(2);
  const parts = Number(numbers.at(-1));
  if ((command !== "run" && command !== "score") || !Number.isInteger(parts) || parts < 1) throw new Error("Use: run <part> <parts>, or score <parts>.");
  const config = JSON.parse(readFileSync("stryker.config.json", "utf8")) as Config;
  const split = splitFiles(mutatedFiles(config.mutate), parts);
  process.exitCode = command === "run" ? run(config, Number(numbers[0]), split) : score(config, split);
}
