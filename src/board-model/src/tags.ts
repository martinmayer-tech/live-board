import { visibleText } from "./visible-text.ts";

export const MAX_TAGS = 5;
export const MAX_TAG_LENGTH = 24;

/** The tags of a note, which one string holds with commas between them (ADR-0135). */
export const tagsOf = (tags: string): string[] => (tags ? tags.split(",") : []);

/** Tags as a note stores them. It drops blank and repeated ones, and what is past the limits. */
export function joinTags(tags: readonly string[]): string {
  const kept = new Map<string, string>();
  for (const tag of tags) {
    const clean = visibleText(tag.replace(/[\s,]+/g, " ").trim(), MAX_TAG_LENGTH).trim();
    if (clean && !kept.has(clean.toLowerCase())) kept.set(clean.toLowerCase(), clean);
  }
  return [...kept.values()].slice(0, MAX_TAGS).join(",");
}
