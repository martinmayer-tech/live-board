export const MAX_ICON_PATH = 3000;
/** An icon lies on a grid of 24, and a curve may reach a little past it. */
const REACH = 48;
/** A nearly straight arc belongs to a large circle. */
const MAX_RADIUS = 1000;
/** How many numbers each command of a path takes. */
const TAKES: Readonly<Record<string, number>> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };
const PART = /([a-zA-Z])([^a-zA-Z]*)/g;
const NUMBER = /[+-]?(?:\d+\.?\d*|\.\d+)/g;

/**
 * True for SVG path data that a page can draw as an icon: whole commands that start with a move, and numbers in reach.
 * Anyone may write it, so nothing else gets to the drawing code (ADR-0144).
 */
export function isIconPath(value: unknown): value is string {
  if (typeof value !== "string" || value.length > MAX_ICON_PATH || !/^m/i.test(value)) return false;
  return [...value.matchAll(PART)].every(([, command = "", rest = ""]) => {
    const takes = TAKES[command.toLowerCase()];
    if (takes === undefined) return false;
    const numbers = rest.match(NUMBER) ?? [];
    // What is left between the numbers may only keep them apart.
    if (!/^[\s,]*$/.test(rest.replace(NUMBER, " "))) return false;
    if (takes === 0) return numbers.length === 0;
    return numbers.length > 0 && numbers.length % takes === 0 && numbers.every((number, i) => Math.abs(Number(number)) <= (takes === 7 && i % 7 < 3 ? MAX_RADIUS : REACH));
  });
}
