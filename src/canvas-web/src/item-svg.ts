import { NO_PAINT, connectorPoints, cropOf, middleOf, type BoardItem, type ElementOf } from "board-model";
import { NOTE_PADDING } from "./board-input.ts";
import type { Point } from "./camera.ts";
import { LABEL_WIDTH, connectorDrawing } from "./connector-line.ts";
import { drawnInk } from "./ink-line.ts";
import { labelRoom } from "./item-shape.ts";
import { playerOf } from "./known-players.ts";
import { MEDIA_RADIUS, cornersOf, mediaCard, webCard, type MediaCard, type MediaItem, type WebItem } from "./media-card.ts";
import { FRAME_TITLE_COLOUR, LABEL_PADDING, LINE_HEIGHT, NOTE_LINE_HEIGHT, wrapText, type Measure } from "./item-text.ts";
import { CODE_FONT, CODE_PADDING, codeLayout, codeLook, type CodeItem } from "./code-layout.ts";
import { classLayout } from "./class-box.ts";
import { LANE_EDGE, LANE_FONT, LANE_TINT, laneLabels } from "./lane-layout.ts";
import { docGround, layoutDoc, type DocItem } from "./doc-layout.ts";
import { CHIP_ALPHA, CARD_EDGE, LATE_COLOUR, cardFoot, type CardItem } from "./card-layout.ts";
import { CELL_PADDING, HEAD_ALPHA, cellFrame, tableLayout, type TableItem } from "./table-layout.ts";
import { CHIP_PADDING, FOOT_COLOUR, FOOT_SIZE, noteFoot } from "./note-foot.ts";
import { LINK_COLOUR, layoutText } from "./rich-layout.ts";
import { shapeDetails, shapeOutline } from "./shape-path.ts";

/** One SVG element as plain data, so React can show it and an export can write it (ADR-0118). */
export interface SvgNode {
  tag: "g" | "polygon" | "polyline" | "rect" | "circle" | "text" | "tspan" | "image" | "title" | "path" | "svg" | "clipPath";
  attrs: Record<string, string | number>;
  children?: SvgNode[];
  text?: string;
}

const BOARD_COLOUR = "#f7f7f4";
const DASHES = "8 6";
const round = (value: number): number => Math.round(value * 100) / 100;
const pointList = (points: readonly Point[]): string => points.map(({ x, y }) => `${round(x)},${round(y)}`).join(" ");
const paint = (colour: string): string => (colour === NO_PAINT ? "none" : colour);

type Label = Pick<ElementOf<"shape">, "text" | "textColour" | "fontSize" | "align" | "bold">;

/** Lines of text in a box. `middle` centres them from top to bottom. */
function letters(label: Label, box: { x: number; y: number; w: number; h: number }, measure: Measure, middle: boolean, lineHeight = LINE_HEIGHT): SvgNode[] {
  if (!label.text.trim()) return [];
  const { fontSize, bold, align } = label;
  const rich = layoutText(label.text, { ...label, width: Math.max(1, box.w) }, measure);
  if (rich) {
    const step = fontSize * lineHeight;
    const top = middle ? box.y + (box.h - rich.lines.length * step) / 2 : box.y;
    const children = rich.lines.flatMap((line, i) =>
      line.map((run): SvgNode => ({
        tag: "tspan",
        text: run.text,
        attrs: {
          x: round(box.x + run.x), y: round(top + i * step + (step - fontSize) / 2 + fontSize * 0.8),
          ...(run.bold ? { fontWeight: 700 } : {}), ...(run.italic ? { fontStyle: "italic" } : {}), ...(run.href ? { fill: LINK_COLOUR, textDecoration: "underline" } : {}),
        },
      })),
    );
    return [{ tag: "text", attrs: { fontSize, fill: label.textColour, textAnchor: "start", ...(bold ? { fontWeight: 700 } : {}) }, children }];
  }
  const lines = wrapText(label.text, Math.max(1, box.w), (text) => measure(text, fontSize, bold));
  const step = fontSize * lineHeight;
  const top = middle ? box.y + (box.h - lines.length * step) / 2 : box.y;
  const side = { left: 0, center: 0.5, right: 1 }[align];
  const attrs = { fontSize, fill: label.textColour, textAnchor: ["start", "middle", "end"][side * 2] as string, ...(bold ? { fontWeight: 700 } : {}) };
  // The baseline of a line is about four fifths down its letters.
  const children = lines.map((text, i): SvgNode => ({ tag: "tspan", attrs: { x: round(box.x + box.w * side), y: round(top + i * step + (step - fontSize) / 2 + fontSize * 0.8) }, text }));
  return [{ tag: "text", attrs, children }];
}

const inset = (item: { x: number; y: number; w: number; h: number }, by: number) => ({ x: item.x + by, y: item.y, w: item.w - 2 * by, h: item.h });

function noteSvg(item: Extract<BoardItem, { kind: "note" }>, measure: Measure): SvgNode[] {
  const box = { ...inset(item, NOTE_PADDING), y: item.y + NOTE_PADDING };
  const [text] = letters({ text: item.text, textColour: "#222222", fontSize: item.fontSize, align: "left", bold: false }, box, measure, false, NOTE_LINE_HEIGHT);
  // As on the board, text past the end of the note doesn't show (ADR-0059).
  const foot = noteFoot(item, measure);
  const inside = text?.children?.filter((line) => Number(line.attrs["y"]) <= item.y + item.h - (foot?.height ?? 0));
  const small = (x: number, y: number, words: string): SvgNode => ({ tag: "text", attrs: { x: round(item.x + x), y: round(item.y + y), fontSize: FOOT_SIZE, fill: FOOT_COLOUR }, text: words });
  return [
    { tag: "rect", attrs: { x: item.x, y: item.y, width: item.w, height: item.h, rx: 8, fill: item.colour, stroke: "#1a1a1a", strokeOpacity: 0.12 } },
    ...(text && inside?.length ? [{ ...text, children: inside }] : []),
    ...(foot?.chips ?? []).flatMap(({ x, y, w, h, text: tag }): SvgNode[] => [
      { tag: "rect", attrs: { x: round(item.x + x), y: round(item.y + y), width: round(w), height: h, rx: h / 2, fill: "#ffffff", fillOpacity: 0.65 } },
      small(x + CHIP_PADDING, y + h / 2 + FOOT_SIZE * 0.35, tag),
    ]),
    ...(foot?.writer ? [small(foot.writer.x, foot.writer.y + FOOT_SIZE, foot.writer.text)] : []),
  ];
}

function cardSvg(item: CardItem, measure: Measure): SvgNode[] {
  const { status, due, person, height, chips } = cardFoot(item, measure);
  const box = { x: item.x + CARD_EDGE + NOTE_PADDING, y: item.y + NOTE_PADDING, w: item.w - CARD_EDGE - 2 * NOTE_PADDING, h: item.h };
  const [text] = letters({ ...item, align: "left", bold: false }, box, measure, false, NOTE_LINE_HEIGHT);
  const inside = text?.children?.filter((line) => Number(line.attrs["y"]) <= item.y + item.h - height);
  const small = (at: Point & { text: string }, fill: string, bold = false): SvgNode => ({ tag: "text", attrs: { x: round(item.x + at.x), y: round(item.y + at.y + status.h / 2 + FOOT_SIZE * 0.35), fontSize: FOOT_SIZE, fill, ...(bold ? { fontWeight: 700 } : {}) }, text: at.text });
  return [
    { tag: "rect", attrs: { x: item.x, y: item.y, width: item.w, height: item.h, rx: 8, fill: paint(item.fill), stroke: "#1a1a1a", strokeOpacity: 0.25 } },
    { tag: "rect", attrs: { x: item.x, y: item.y, width: CARD_EDGE, height: item.h, rx: CARD_EDGE / 2, fill: status.colour } },
    ...(text && inside?.length ? [{ ...text, children: inside }] : []),
    { tag: "rect", attrs: { x: round(item.x + status.x), y: round(item.y + status.y), width: round(status.w), height: status.h, rx: status.h / 2, fill: status.colour } },
    small({ ...status, x: status.x + CHIP_PADDING }, "#ffffff"),
    ...(due ? [small(due, due.late ? LATE_COLOUR : item.textColour, due.late)] : []),
    ...(person ? [small(person, item.textColour)] : []),
    ...chips.flatMap((chip): SvgNode[] => [
      { tag: "rect", attrs: { x: round(item.x + chip.x), y: round(item.y + chip.y), width: round(chip.w), height: chip.h, rx: chip.h / 2, fill: item.textColour, fillOpacity: CHIP_ALPHA } },
      small({ ...chip, x: chip.x + CHIP_PADDING }, item.textColour),
    ]),
  ];
}

function tableSvg(item: TableItem, measure: Measure): SvgNode[] {
  const { rows, xs, ys } = tableLayout(item, measure);
  const height = ys.at(-1) as number;
  const box = { x: item.x, y: item.y, width: item.w };
  const line = (from: Point, to: Point): SvgNode => ({ tag: "polyline", attrs: { points: pointList([from, to]), fill: "none", stroke: item.stroke } });
  return [
    { tag: "rect", attrs: { ...box, height: round(height), fill: paint(item.fill) } },
    ...(item.header ? [{ tag: "rect", attrs: { ...box, height: round(ys[1] as number), fill: item.textColour, fillOpacity: HEAD_ALPHA } } satisfies SvgNode] : []),
    ...(item.stroke === NO_PAINT ? [] : [
      ...xs.map((x) => line({ x: item.x + x, y: item.y }, { x: item.x + x, y: item.y + height })),
      ...ys.map((y) => line({ x: item.x, y: item.y + y }, { x: item.x + item.w, y: item.y + y })),
    ]),
    ...rows.flatMap((row, r) => row.flatMap((text, c) => {
      const x = xs[c] as number;
      const { width: w, bold } = cellFrame(item, r, (xs[c + 1] as number) - x);
      return letters({ ...item, text, align: "left", bold }, { x: item.x + x + CELL_PADDING.x, y: item.y + (ys[r] as number) + CELL_PADDING.y, w, h: 0 }, measure, false);
    })),
  ];
}

function shapeSvg(item: ElementOf<"shape">, measure: Measure): SvgNode[] {
  const at = (line: readonly Point[]) => pointList(line.map(({ x, y }) => ({ x: x + item.x, y: y + item.y })));
  const stroke = item.stroke === NO_PAINT || item.strokeWidth === 0 ? {} : { stroke: item.stroke, strokeWidth: item.strokeWidth, strokeLinejoin: "round", strokeLinecap: "round", ...(item.dashed ? { strokeDasharray: DASHES } : {}) };
  return [
    { tag: "polygon", attrs: { points: at(shapeOutline(item.shape, item.w, item.h)), fill: paint(item.fill), ...stroke } },
    ...shapeDetails(item.shape, item.w, item.h).map((line): SvgNode => ({ tag: "polyline", attrs: { points: at(line), fill: "none", ...stroke } })),
    ...(item.shape === "classBox" ? classSvg(item, measure, stroke) : letters(item, { ...inset(item, LABEL_PADDING), ...labelRoom(item, item.y) }, measure, true)),
  ];
}

function classSvg(item: ElementOf<"shape">, measure: Measure, stroke: SvgNode["attrs"]): SvgNode[] {
  const { parts, rules, step } = classLayout(item, measure);
  return [
    ...rules.map((y): SvgNode => ({ tag: "polyline", attrs: { points: pointList([{ x: item.x, y: item.y + y }, { x: item.x + item.w, y: item.y + y }]), fill: "none", ...stroke } })),
    ...parts.map(({ lines, y, bold, middle }): SvgNode => ({
      tag: "text",
      attrs: { fontSize: item.fontSize, fill: item.textColour, textAnchor: middle ? "middle" : "start", ...(bold ? { fontWeight: 700 } : {}) },
      children: lines.map((text, i): SvgNode => ({ tag: "tspan", text, attrs: { x: round(middle ? item.x + item.w / 2 : item.x + LABEL_PADDING), y: round(item.y + y + i * step + (step - item.fontSize) / 2 + item.fontSize * 0.8) } })),
    })),
  ];
}

function lanesSvg(item: ElementOf<"frame">, measure: Measure): SvgNode[] {
  return laneLabels(item, measure).flatMap(({ x, y, w, h, head, label, cx, cy, upright }): SvgNode[] => {
    const at = { x: round(cx), y: round(cy + LANE_FONT * 0.35) };
    return [
      { tag: "rect", attrs: { x: round(head.x), y: round(head.y), width: round(head.w), height: round(head.h), fill: "#1a1a1a", fillOpacity: LANE_TINT } },
      { tag: "rect", attrs: { x: round(x), y: round(y), width: round(w), height: round(h), fill: "none", stroke: "#1a1a1a", strokeOpacity: LANE_EDGE } },
      ...(label ? [{ tag: "text", text: label, attrs: { ...at, fontSize: LANE_FONT, fontWeight: 700, fill: FRAME_TITLE_COLOUR, textAnchor: "middle", ...(upright ? { transform: `rotate(-90 ${round(cx)} ${round(cy)})` } : {}) } } satisfies SvgNode] : []),
    ];
  });
}

function connectorSvg(item: Extract<BoardItem, { kind: "connector" }>, measure: Measure): SvgNode[] {
  const { line, heads } = connectorDrawing(item);
  const stroke = { stroke: item.stroke, strokeWidth: item.strokeWidth, strokeLinejoin: "round", strokeLinecap: "round" };
  const middle = middleOf(connectorPoints(item));
  const [label] = letters({ ...item, align: "center" }, { x: middle.x - LABEL_WIDTH / 2, y: middle.y, w: LABEL_WIDTH, h: 0 }, measure, true);
  const rich = layoutText(item.text, { ...item, width: LABEL_WIDTH, align: "center" }, measure);
  const lines = label?.children ?? [];
  const w = (rich?.width ?? Math.max(0, ...lines.map(({ text = "" }) => measure(text, item.fontSize, item.bold)))) + 8;
  const h = (rich?.lines.length ?? lines.length) * item.fontSize * LINE_HEIGHT;
  return [
    { tag: "polyline", attrs: { points: pointList(line), fill: "none", ...stroke, ...(item.dashed ? { strokeDasharray: `8 ${6 + item.strokeWidth}` } : {}) } },
    ...heads.map(({ points, closed, hollow }): SvgNode => ({ tag: closed ? "polygon" : "polyline", attrs: { points: pointList(points), fill: hollow ? BOARD_COLOUR : closed ? item.stroke : "none", ...stroke } })),
    ...(label ? [{ tag: "rect", attrs: { x: round(middle.x - w / 2), y: round(middle.y - h / 2), width: round(w), height: round(h), rx: 4, fill: BOARD_COLOUR } } satisfies SvgNode, label] : []),
  ];
}

function inkSvg(item: ElementOf<"ink">): SvgNode[] {
  const line = drawnInk(item);
  const [first] = line;
  const opacity: Record<string, number> = item.highlight ? { opacity: 0.45 } : {};
  if (first && line.length === 1) return [{ tag: "circle", attrs: { cx: first.x, cy: first.y, r: item.strokeWidth / 2, fill: item.stroke, ...opacity } }];
  return [{ tag: "polyline", attrs: { points: pointList(line), fill: "none", stroke: item.stroke, strokeWidth: item.strokeWidth, strokeLinejoin: "round", strokeLinecap: "round", ...opacity } }];
}

function codeSvg(item: CodeItem): SvgNode[] {
  const { lines, letter, step, height } = codeLayout(item);
  const look = codeLook(item);
  const children = lines.flatMap((line, i) =>
    line.filter((run) => run.text.trim()).map((run): SvgNode => ({
      tag: "tspan",
      attrs: { x: round(item.x + CODE_PADDING + run.column * letter), y: round(item.y + CODE_PADDING + i * step + (step - item.fontSize) / 2 + item.fontSize * 0.8), fill: look[run.part] },
      // A drawing folds plain spaces into one.
      text: run.text.replaceAll(" ", "\u00a0"),
    })),
  );
  return [
    { tag: "rect", attrs: { x: item.x, y: item.y, width: item.w, height: round(Math.max(item.h, height)), rx: 8, fill: look.ground, stroke: look.edge } },
    ...(children.length ? [{ tag: "text", attrs: { fontSize: item.fontSize, fontFamily: CODE_FONT }, children } satisfies SvgNode] : []),
  ];
}

function docSvg(item: DocItem, measure: Measure): SvgNode[] {
  const { texts, areas, ticks, cut } = layoutDoc(item, measure);
  const fill = item.textColour;
  const at = (x: number, y: number) => ({ x: round(item.x + x), y: round(item.y + y) });
  return [
    { tag: "rect", attrs: { x: item.x, y: item.y, width: item.w, height: item.h, rx: 8, fill: docGround(item), stroke: "#1a1a1a", strokeOpacity: 0.25 } },
    ...areas.map(({ x, y, w, h, alpha }): SvgNode => ({ tag: "rect", attrs: { ...at(x, y), width: round(w), height: round(h), fill, fillOpacity: alpha } })),
    ...ticks.flatMap(({ x, y, size, done }): SvgNode[] => [
      { tag: "rect", attrs: { ...at(x, y), width: round(size), height: round(size), rx: round(size / 5), fill: "none", stroke: fill, strokeWidth: round(size / 10) } },
      ...(done ? [{ tag: "polyline", attrs: { points: pointList([[0.22, 0.52], [0.42, 0.72], [0.78, 0.28]].map(([a = 0, b = 0]) => ({ x: item.x + x + a * size, y: item.y + y + b * size }))), fill: "none", stroke: fill, strokeWidth: round(size / 7) } } satisfies SvgNode] : []),
    ]),
    ...(texts.length ? [{
      tag: "text", attrs: { textAnchor: "start" },
      children: texts.map(({ text, x, y, size, step, bold, italic, mono, link, strike, colour }): SvgNode => ({
        tag: "tspan",
        text: mono ? text.replaceAll(" ", "\u00a0") : text,
        attrs: {
          ...at(x, y + (step - size) / 2 + size * 0.8), fontSize: round(size), fill: colour, ...(mono ? { fontFamily: CODE_FONT } : {}), ...(bold ? { fontWeight: 700 } : {}),
          ...(italic ? { fontStyle: "italic" } : {}), ...(link || strike ? { textDecoration: strike ? "line-through" : "underline" } : {}),
        },
      })),
    } satisfies SvgNode] : []),
    ...(cut ? [-10, 0, 10].map((shift): SvgNode => ({ tag: "circle", attrs: { cx: round(item.x + item.w / 2 + shift), cy: round(item.y + item.h - 12), r: 2.5, fill, opacity: 0.6 } })) : []),
  ];
}

const iconSvg = (item: ElementOf<"icon">): SvgNode => ({
  tag: "path",
  attrs: { d: item.path, transform: `translate(${round(item.x)} ${round(item.y)}) scale(${item.w / 24} ${item.h / 24})`, fill: "none", stroke: item.stroke, strokeWidth: 2, strokeLinejoin: "round", strokeLinecap: "round" },
  children: item.name ? [{ tag: "title", attrs: {}, text: item.name }] : [],
});

/** The address of a picture, once the page has it. */
export type AddressOf = (picture: string) => string | undefined;

function imageSvg(item: ElementOf<"image">, addressOf: AddressOf): SvgNode[] {
  const box = { x: item.x, y: item.y, width: item.w, height: item.h };
  const href = addressOf(item.picture);
  const children: SvgNode[] = item.alt ? [{ tag: "title", attrs: {}, text: item.alt }] : [];
  if (!href) return [{ tag: "rect", attrs: { ...box, fill: "#e6e6e1" }, children }];
  const round = cornersOf(item);
  const clip: SvgNode["attrs"] = round ? { clipPath: `url(#corners-${item.id})` } : {};
  const { x, y, w, h } = cropOf(item.crop);
  const whole: SvgNode = { tag: "image", attrs: { ...box, href, preserveAspectRatio: "none", ...clip }, children };
  // The inner drawing holds the whole picture as a square of one, and shows a part of it.
  const part: SvgNode = { tag: "g", attrs: clip, children: [{ tag: "svg", attrs: { ...box, viewBox: `${x} ${y} ${w} ${h}`, preserveAspectRatio: "none" }, children: [{ tag: "image", attrs: { x: 0, y: 0, width: 1, height: 1, href, preserveAspectRatio: "none" }, children }] }] };
  const drawn = item.crop ? part : whole;
  return round ? [{ tag: "clipPath", attrs: { id: `corners-${item.id}` }, children: [{ tag: "rect", attrs: { ...box, rx: round.rx, ry: round.ry } }] }, drawn] : [drawn];
}

function mediaSvg(item: WebItem | MediaItem, card: MediaCard, addressOf: AddressOf): SvgNode[] {
  const { x, y, w, h } = item;
  const ground: SvgNode = { tag: "rect", attrs: { x, y, width: w, height: h, rx: MEDIA_RADIUS, fill: card.ground, stroke: "#1a1a1a", strokeOpacity: 0.25 } };
  const href = card.cover && item.cover ? addressOf(item.cover) : undefined;
  const at = ({ x: left, y: top, w: width, h: height }: { x: number; y: number; w: number; h: number }) => ({ x: round(x + left), y: round(y + top), width: round(width), height: round(height) });
  // The browser fills the box with the picture, and cuts what goes past it.
  const cover: SvgNode[] = card.cover && href ? [{ tag: "image", attrs: { ...at(card.cover), href, preserveAspectRatio: "xMidYMid slice" } }] : [];
  const strip: SvgNode[] = card.strip ? [{ tag: "rect", attrs: { ...at(card.strip), fill: "#000000", fillOpacity: 0.6 } }] : [];
  const texts = card.texts.map((line): SvgNode => ({ tag: "text", attrs: { x: round(x + line.x), y: round(y + line.y + line.size), fontSize: line.size, fontWeight: line.bold ? 700 : 400, fill: line.colour }, text: line.text }));
  const sign = (r: number, cx: number, cy: number): SvgNode[] => [
    { tag: "circle", attrs: { cx: round(cx), cy: round(cy), r: round(r), fill: "#1f2328", fillOpacity: 0.8, stroke: "#ffffff", strokeWidth: Math.max(1, round(r / 14)) } },
    { tag: "polygon", attrs: { points: [[cx - r * 0.3, cy - r * 0.45], [cx + r * 0.5, cy], [cx - r * 0.3, cy + r * 0.45]].map((point) => point.map((n) => round(n)).join(",")).join(" "), fill: "#ffffff" } },
  ];
  return [ground, ...cover, ...strip, ...texts, ...(card.play ? sign(card.play.r, x + card.play.x, y + card.play.y) : [])];
}

/** An item as SVG, in world units. A frame draws its ground alone, since its name belongs to the board. */
export function itemSvg(item: BoardItem, measure: Measure, addressOf: AddressOf = () => undefined): SvgNode[] {
  switch (item.kind) {
    case "note": return noteSvg(item, measure);
    case "shape": return shapeSvg(item, measure);
    case "text": return letters(item, inset(item, LABEL_PADDING), measure, false);
    case "connector": return connectorSvg(item, measure);
    case "table": return tableSvg(item, measure);
    case "card": return cardSvg(item, measure);
    case "ink": return inkSvg(item);
    case "image": return imageSvg(item, addressOf);
    case "stamp": return [{ tag: "text", attrs: { x: item.x + item.w / 2, y: round(item.y + item.h * 0.78), fontSize: round(item.h * 0.8), textAnchor: "middle" }, text: item.stamp }];
    case "code": return codeSvg(item);
    case "doc": return docSvg(item, measure);
    case "icon": return [iconSvg(item)];
    case "web": return mediaSvg(item, webCard(item, measure, playerOf(item.url) !== undefined), addressOf);
    case "media": return mediaSvg(item, mediaCard(item, measure), addressOf);
    case "frame": return [{ tag: "rect", attrs: { x: item.x, y: item.y, width: item.w, height: item.h, fill: paint(item.fill) } }, ...lanesSvg(item, measure)];
  }
}
