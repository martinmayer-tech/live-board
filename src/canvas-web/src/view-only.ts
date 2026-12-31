import { offlineCopyName } from "./offline-copy.ts";

const KEY = "live-board:view-only:";
type Keep = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/**
 * Remembers that the person only views a board, by the name of their offline copy (ADR-0121).
 * The page knows it before the server answers, so nobody writes what the server then drops.
 */
export function createViewOnlyMark(open: () => Keep, copyName: string) {
  const key = `${KEY}${copyName}`;
  return {
    get(): boolean {
      try {
        return open().getItem(key) !== null;
      } catch {
        return false;
      }
    },
    /** True when the browser kept the mark. */
    set(viewOnly: boolean): boolean {
      try {
        if (viewOnly) open().setItem(key, "1");
        else open().removeItem(key);
        return true;
      } catch {
        return false;
      }
    },
  };
}

/** Deletes the marks of an account at its sign-out, as its offline copies go too (ADR-0049). */
export function clearViewOnlyMarks(open: () => Pick<Storage, "length" | "key" | "removeItem">, subject: string): void {
  try {
    const store = open();
    const keys = Array.from({ length: store.length }, (_, i) => store.key(i) ?? "");
    for (const key of keys) if (key.startsWith(KEY + offlineCopyName("", subject))) store.removeItem(key);
  } catch {
    // A browser that refuses storage kept no mark.
  }
}
