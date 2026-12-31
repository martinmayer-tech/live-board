/** Longest presence name that peers see. A longer name gets cut (ADR-0084). */
export const MAX_NAME_LENGTH = 64;

// Visible text only, as for agent token names (ADR-0052). A name cannot reorder or hide its letters (ADR-0091).
const HIDDEN_CHARACTERS = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu;

/** Visible text only, cut to a limit, with no surrogate half at its end. */
export function visibleText(text: string, limit: number): string {
  return text.replace(HIDDEN_CHARACTERS, "").slice(0, limit).replace(/[\uD800-\uDBFF]$/, "");
}

/** The name as others see it. */
export const visibleName = (name: string): string => visibleText(name, MAX_NAME_LENGTH);
