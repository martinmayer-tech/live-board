import type { Choice } from "./picker-data.ts";

/** Loads a list once, and again after a failure. */
function once<T>(load: () => Promise<T>): () => Promise<T> {
  let kept: Promise<T> | undefined;
  return () => (kept ??= load().catch((error: unknown) => {
    kept = undefined;
    throw error;
  }));
}

/** Every icon, in two files that the page fetches once a person opens the list (ADR-0144). */
export const loadIcons = once(async (): Promise<Choice[]> => {
  const [{ default: paths }, { default: words }] = await Promise.all([import("virtual:icon-paths"), import("virtual:icon-words")]);
  return paths.map(([name, path], i) => [name, words[i] ?? "", path]);
});

/** Every emoji by name. */
export const loadEmoji = once(async (): Promise<readonly Choice[]> => (await import("virtual:emoji")).default);
