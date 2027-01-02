import { connectorPoints, type ConnectorItem, type Point } from "./connect.ts";
import { joinBends } from "./bends.ts";

/** A crossing so near to an end is where two lines meet at an object. */
const NEAR_END = 10;
/** More jumps than this on one line help nobody. */
const MAX_HOPS = 20;

/** The point where two straight pieces cross, or undefined. Pieces along the same way never cross. */
export function crossingOf(a: Point, b: Point, c: Point, d: Point): Point | undefined {
  const [rx, ry, sx, sy] = [b.x - a.x, b.y - a.y, d.x - c.x, d.y - c.y];
  const turn = rx * sy - ry * sx;
  if (Math.abs(turn) < 1e-9) return undefined;
  const along = ((c.x - a.x) * sy - (c.y - a.y) * sx) / turn;
  const other = ((c.x - a.x) * ry - (c.y - a.y) * rx) / turn;
  // One end counts and the other doesn't, so a crossing at a corner counts once.
  return along >= 0 && along < 1 && other >= 0 && other < 1 ? { x: a.x + along * rx, y: a.y + along * ry } : undefined;
}

const apart = (a: ConnectorItem, b: ConnectorItem): boolean => a.x > b.x + b.w || b.x > a.x + a.w || a.y > b.y + b.h || b.y > a.y + a.h;
const near = (a: Point, b: Point | undefined): boolean => b !== undefined && Math.hypot(a.x - b.x, a.y - b.y) < NEAR_END;

/**
 * Each line with the places where it jumps over others, from back to front (ADR-0151).
 * Of two lines that both jump, the one in front does. A line whose jumps stay the same stays the same object.
 */
export function withHops(lines: readonly ConnectorItem[]): ConnectorItem[] {
  if (!lines.some((line) => line.jumps)) return lines.map((line) => (line.hops ? { ...line, hops: "" } : line));
  const points = new Map<string, Point[]>();
  const pointsOf = (line: ConnectorItem): Point[] => {
    const known = points.get(line.id) ?? connectorPoints(line);
    points.set(line.id, known);
    return known;
  };
  return lines.map((line, at) => {
    const hops = line.jumps ? joinBends(crossings(line, lines.filter((other, i) => other !== line && !(other.jumps && i > at) && !apart(line, other)), pointsOf)) : "";
    return hops === line.hops ? line : { ...line, hops };
  });
}

function crossings(line: ConnectorItem, others: readonly ConnectorItem[], pointsOf: (line: ConnectorItem) => Point[]): Point[] {
  const own = pointsOf(line);
  const found: Point[] = [];
  for (const other of others) {
    const theirs = pointsOf(other);
    const ends = [own[0], own.at(-1), theirs[0], theirs.at(-1)];
    for (let i = 1; i < own.length; i++) {
      for (let j = 1; j < theirs.length; j++) {
        const at = crossingOf(own[i - 1] as Point, own[i] as Point, theirs[j - 1] as Point, theirs[j] as Point);
        if (at && !ends.some((end) => near(at, end))) found.push(at);
        if (found.length >= MAX_HOPS) return found;
      }
    }
  }
  return found;
}
