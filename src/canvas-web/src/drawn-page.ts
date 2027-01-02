import { MAX_ELEMENT_SIZE, MAX_TEXT_LENGTH, cutText, type ItemPatch } from "board-model";

/** What a reader of a drawing from another tool gives: pages with objects for `addFacts` (ADR-0151). */
export interface DrawnPage {
  name: string;
  items: ItemPatch[];
}
/** More objects than this make a board slow to read. */
export const MAX_DRAWN = 5000;
const MARGIN = 60;
const GAP = 120;

export const sideOf = (value: number): number => Math.min(MAX_ELEMENT_SIZE, Math.max(1, value));
export const colourOf = (value: string | undefined): string | undefined => (value && /^#[\da-f]{6}$/i.test(value) ? value.toLowerCase() : value && /^#[\da-f]{3}$/i.test(value) ? `#${[...value.slice(1)].map((letter) => letter + letter).join("")}`.toLowerCase() : undefined);

const PLACES = ["x", "y", "w", "h", "fromX", "fromY", "toX", "toY"];
/** The places of an object in whole units, as the board keeps them. */
const whole = (item: ItemPatch): ItemPatch => Object.fromEntries(PLACES.flatMap((field) => (typeof item[field] === "number" ? [[field, Math.round(item[field])]] : [])));

interface Spot {
  x: number;
  y: number;
}

/** Every place that an object takes, for the frame around a page. */
function spotsOf(item: ItemPatch): Spot[] {
  const n = (field: string) => item[field] as number;
  if (item.kind !== "connector") return [{ x: n("x"), y: n("y") }, { x: n("x") + n("w"), y: n("y") + n("h") }];
  return [...(item.from ? [] : [{ x: n("fromX"), y: n("fromY") }]), ...(item.to ? [] : [{ x: n("toX"), y: n("toY") }])];
}

/** Puts the pages beside each other, each in a frame with its name. */
export function framePages(pages: readonly DrawnPage[], move: (items: readonly ItemPatch[], dx: number, dy: number) => ItemPatch[]): ItemPatch[] {
  let left = 0;
  return pages.flatMap(({ name, items }, index) => {
    const spots = items.flatMap(spotsOf);
    if (spots.length === 0) return [];
    const [xs, ys] = [spots.map(({ x }) => x), spots.map(({ y }) => y)];
    const [x, y] = [xs.reduce((a, b) => Math.min(a, b)), ys.reduce((a, b) => Math.min(a, b))];
    const [w, h] = [xs.reduce((a, b) => Math.max(a, b)) - x + 2 * MARGIN, ys.reduce((a, b) => Math.max(a, b)) - y + 2 * MARGIN];
    const own = (id: unknown) => (typeof id === "string" && id ? `p${index}-${id}` : id);
    const moved = move(items, left + MARGIN - x, MARGIN - y).map((item): ItemPatch => ({ ...item, ...whole(item), ...(typeof item.text === "string" ? { text: cutText(item.text, MAX_TEXT_LENGTH) } : {}), ...(item.id === undefined ? {} : { id: own(item.id) }), ...(item.from === undefined ? {} : { from: own(item.from) }), ...(item.to === undefined ? {} : { to: own(item.to) }) }));
    const frame: ItemPatch = { kind: "frame", text: name.slice(0, 200), x: left, y: 0, w: sideOf(w), h: sideOf(h) };
    left += w + GAP;
    return [frame, ...moved];
  });
}
