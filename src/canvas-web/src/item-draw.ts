import { CanvasTextMetrics, Container, Graphics, GraphicsPath, Rectangle, Sprite, Text, TextStyle, Texture, type TextStyleOptions } from "pixi.js";
import { NO_PAINT, connectorPoints, cropOf, middleOf, type BoardItem, type ConnectorItem, type Crop, type ElementOf, type NoteItem } from "board-model";
import { NOTE_PADDING } from "./board-input.ts";
import { mostTextHeight } from "./board-sight.ts";
import { LABEL_WIDTH, connectorDrawing } from "./connector-line.ts";
import { drawnInk, type InkItem } from "./ink-line.ts";
import { drawRich, TextStack } from "./rich-draw.ts";
import { layoutHeight, layoutText } from "./rich-layout.ts";
import { CODE_FONT, CODE_PADDING, codeLayout, codeLook, type CodeItem } from "./code-layout.ts";
import { classLayout } from "./class-box.ts";
import { LANE_EDGE, LANE_FONT, LANE_TINT, laneLabels } from "./lane-layout.ts";
import { docGround, docLayout, type DocItem } from "./doc-layout.ts";
import type { CodePart } from "./code-words.ts";
import { CARD_EDGE, LATE_COLOUR, cardFoot, type CardItem, CHIP_ALPHA } from "./card-layout.ts";
import { CELL_PADDING, HEAD_ALPHA, cellFrame, tableLayout, type TableItem } from "./table-layout.ts";
import { CHIP_PADDING, FOOT_COLOUR, FOOT_SIZE, noteFoot, type NoteFoot } from "./note-foot.ts";
import { FONT, FRAME_TITLE_COLOUR, LABEL_PADDING, LINE_HEIGHT, measureText, wrapText } from "./item-text.ts";
import { cornersOf, fillPart, mediaCard, webCard, MEDIA_RADIUS, type MediaCard } from "./media-card.ts";
import { playerOf } from "./known-players.ts";
import { FRAME_TITLE, labelRoom, type FrameItem } from "./item-shape.ts";
import { dashes, shapeDetails, shapeOutline } from "./shape-path.ts";

const NOTE_RADIUS = 8;
/** About the line height that PixiJS takes from the letters of a plain note. */
const NOTE_LINE = 1.25;
const LINK_COLOUR = 0x2f5bd3;

type Labelled = Pick<ElementOf<"shape">, "text" | "textColour" | "fontSize" | "align" | "bold" | "w" | "h">;

/** The picture under a hash, once the page has it. */
export type PictureOf = (picture: string) => Texture | undefined;

/** One container per item, with its text in the second place, so a zoom can sharpen it. */
export function drawItem(item: BoardItem, resolution: number, pictureOf: PictureOf = () => undefined): Container {
  const container = new Container({ x: item.x, y: item.y });
  if (item.kind === "note") container.addChild(...drawNote(item, resolution));
  else if (item.kind === "shape") container.addChild(drawShape(item), item.shape === "classBox" ? drawClass(item, resolution) : drawLabel(item, resolution, true));
  else if (item.kind === "connector") container.addChild(...drawConnector(item, resolution));
  else if (item.kind === "frame") container.addChild(...drawFrame(item, resolution));
  else if (item.kind === "ink") container.addChild(drawInk(item));
  else if (item.kind === "image") container.addChild(...drawPicture(item, resolution, pictureOf(item.picture)));
  else if (item.kind === "table") container.addChild(...drawTable(item, resolution));
  else if (item.kind === "card") container.addChild(...drawCard(item, resolution));
  else if (item.kind === "stamp") container.addChild(...drawStamp(item, resolution));
  else if (item.kind === "code") container.addChild(...drawCode(item, resolution));
  else if (item.kind === "doc") container.addChild(...drawDoc(item, resolution));
  else if (item.kind === "icon") container.addChild(drawIcon(item));
  else if (item.kind === "web") container.addChild(...drawMedia(item, webCard(item, measureText, playerOf(item.url) !== undefined), resolution, pictureOf));
  else if (item.kind === "media") container.addChild(...drawMedia(item, mediaCard(item, measureText), resolution, pictureOf));
  else container.addChild(new Graphics(), drawLabel(item, resolution, false));
  if ("link" in item && item.link) container.addChild(new Graphics().circle(item.w, 0, 8).fill(LINK_COLOUR).stroke({ width: 1.5, color: 0xffffff }).poly([item.w - 3, 3, item.w + 3, -3, item.w - 1.5, -3, item.w + 3, -3, item.w + 3, 1.5], false).stroke({ width: 1.5, color: 0xffffff }));
  return container;
}

const HIGHLIGHT_ALPHA = 0.45;

/** Draws a line by hand. One point makes a dot. */
export function strokeInk(body: Graphics, line: readonly { x: number; y: number }[], look: { stroke: string; strokeWidth: number; highlight: boolean }): void {
  const [first, second] = line;
  if (!first) return;
  const alpha = look.highlight ? HIGHLIGHT_ALPHA : 1;
  if (!second) body.circle(first.x, first.y, look.strokeWidth / 2).fill({ color: look.stroke, alpha });
  else body.poly([...line], false).stroke({ width: look.strokeWidth, color: look.stroke, alpha, join: "round", cap: "round" });
}

function drawInk(item: InkItem): Graphics {
  const body = new Graphics();
  strokeInk(body, drawnInk(item).map(({ x, y }) => ({ x: x - item.x, y: y - item.y })), item);
  return body;
}

function drawStamp(item: ElementOf<"stamp">, resolution: number): Container[] {
  const text = new Text({ text: item.stamp, style: { fontSize: item.h * 0.8, fontFamily: `${FONT}, "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji"` }, anchor: 0.5, x: item.w / 2, y: item.h / 2, resolution });
  return [new Graphics(), text];
}

/** The grid that the lines of an icon lie on, and how thick they are there. */
const ICON = { grid: 24, line: 2 };

function drawIcon(item: ElementOf<"icon">): Graphics {
  const body = new Graphics().path(new GraphicsPath(item.path)).stroke({ width: ICON.line, color: item.stroke, join: "round", cap: "round" });
  body.scale.set(item.w / ICON.grid, item.h / ICON.grid);
  return body;
}

/** One picture of letters holds this many lines, so a long block stays under the largest size of a graphics card. */
const LINES_PER_TEXT = 40;

/** Draws code. Every letter is as wide as the next, so each colour is one text with gaps where the others go. */
function drawCode(item: CodeItem, resolution: number): Container[] {
  const { lines, step, height } = codeLayout(item);
  const look = codeLook(item);
  const body = new Graphics().roundRect(0, 0, item.w, Math.max(item.h, height), NOTE_RADIUS).fill(look.ground).stroke({ width: 1, color: look.edge, alignment: 1 });
  const texts: Text[] = [];
  for (let from = 0; from < lines.length; from += LINES_PER_TEXT) {
    const some = lines.slice(from, from + LINES_PER_TEXT);
    for (const part of new Set<CodePart>(some.flatMap((line) => line.map((run) => run.part)))) {
      const text = some.map((line) => line.filter((run) => run.part === part).reduce((all, run) => all.padEnd(run.column) + run.text, "")).join("\n");
      if (text.trim()) texts.push(new Text({ text, style: { fontSize: item.fontSize, fontFamily: CODE_FONT, fill: look[part], lineHeight: step }, x: CODE_PADDING, y: CODE_PADDING + from * step, resolution }));
    }
  }
  return [body, new TextStack(texts)];
}

/** Draws a page with as much of its document as fits. Three dots at the lower edge say that there is more. */
function drawDoc(item: DocItem, resolution: number): Container[] {
  const { texts, areas, ticks, cut } = docLayout(item);
  const colour = item.textColour;
  const body = new Graphics().roundRect(0, 0, item.w, item.h, NOTE_RADIUS).fill(docGround(item)).stroke({ width: 1, color: 0x1a1a1a, alpha: 0.25, alignment: 1 });
  const marks = new Graphics();
  for (const { x, y, w, h, alpha } of areas) marks.rect(x, y, w, h).fill({ color: colour, alpha });
  for (const { x, y, size, done } of ticks) {
    marks.roundRect(x, y, size, size, size / 5).stroke({ width: size / 10, color: colour, alpha: 0.7, alignment: 1 });
    if (done) marks.poly([x + size * 0.22, y + size * 0.52, x + size * 0.42, y + size * 0.72, x + size * 0.78, y + size * 0.28], false).stroke({ width: size / 7, color: colour });
  }
  for (const { x, y, w, size, step, link, strike, colour: fill } of texts) {
    if (link) marks.rect(x, y + step / 2 + size * 0.45, w, Math.max(0.5, size / 16)).fill(fill);
    if (strike) marks.rect(x, y + step / 2, w, Math.max(0.5, size / 16)).fill(fill);
  }
  if (cut) for (const shift of [-10, 0, 10]) marks.circle(item.w / 2 + shift, item.h - 12, 2.5).fill({ color: colour, alpha: 0.6 });
  const words = texts.map(({ text, x, y, size, step, bold, italic, mono, colour: fill }) =>
    new Text({ text, style: { fontSize: size, fontFamily: mono ? CODE_FONT : FONT, fill, lineHeight: step, fontWeight: bold ? "700" : "400", fontStyle: italic ? "italic" : "normal" }, x, y, resolution, roundPixels: true }));
  return [body, new TextStack(words, marks)];
}

/** A picture, or a grey box with its description until the page has it. */
function drawPicture(item: ElementOf<"image">, resolution: number, texture: Texture | undefined): Container[] {
  const label = { ...item, text: texture ? "" : item.alt || "Picture", textColour: "#5b616b", fontSize: 14, align: "center", bold: false } as const;
  const body = new Graphics();
  if (!texture) return [body.rect(0, 0, item.w, item.h).fill(0xe6e6e1), drawLabel(label, resolution, true)];
  const all = [body, drawLabel(label, resolution, true), partSprite(texture, cropOf(item.crop), { x: 0, y: 0, w: item.w, h: item.h })];
  const round = cornersOf(item);
  if (!round) return all;
  const mask = item.corners === "circle" ? new Graphics().ellipse(item.w / 2, item.h / 2, round.rx, round.ry) : new Graphics().roundRect(0, 0, item.w, item.h, round.rx);
  return [...all, covering(all[2] as Sprite, mask.fill(0xffffff))];
}

const covering = (sprite: Sprite, mask: Graphics): Graphics => {
  sprite.mask = mask;
  return mask;
};

/** A part of a picture in a box. */
function partSprite(texture: Texture, part: Crop, box: { x: number; y: number; w: number; h: number }): Sprite {
  const place = { x: box.x, y: box.y, width: box.w, height: box.h };
  if (part.w === 1 && part.h === 1) return new Sprite({ texture, ...place });
  const { width, height } = texture.source;
  const cut = new Texture({ source: texture.source, frame: new Rectangle(part.x * width, part.y * height, part.w * width, part.h * height) });
  const sprite = new Sprite({ texture: cut, ...place });
  // The cut goes with its sprite, and the picture itself stays for the next drawing.
  sprite.once("destroyed", () => cut.destroy(false));
  return sprite;
}

/** Draws a web link, a video, or a sound. */
function drawMedia(item: { w: number; h: number; cover: string }, card: MediaCard, resolution: number, pictureOf: PictureOf): Container[] {
  const { cover, strip, texts, play } = card;
  const body = new Graphics().roundRect(0, 0, item.w, item.h, MEDIA_RADIUS).fill(card.ground).stroke({ width: 1, color: 0x1a1a1a, alpha: 0.25, alignment: 1 });
  const over = new Graphics();
  if (strip) over.rect(strip.x, strip.y, strip.w, strip.h).fill({ color: 0x000000, alpha: 0.6 });
  if (play) {
    const { x, y, r } = play;
    over.circle(x, y, r).fill({ color: 0x1f2328, alpha: 0.8 }).stroke({ width: Math.max(1, r / 14), color: 0xffffff });
    over.poly([x - r * 0.3, y - r * 0.45, x + r * 0.5, y, x - r * 0.3, y + r * 0.45]).fill(0xffffff);
  }
  const words = texts.map(({ text, x, y, size, bold, colour }) => new Text({ text, style: { fontSize: size, fontFamily: FONT, fontWeight: bold ? "700" : "400", fill: colour }, x, y, resolution }));
  const texture = cover && item.cover ? pictureOf(item.cover) : undefined;
  if (!cover || !texture) return [body, new TextStack(words, over)];
  const sprite = partSprite(texture, fillPart({ w: texture.source.width, h: texture.source.height }, cover), cover);
  const mask = covering(sprite, new Graphics().roundRect(0, 0, item.w, item.h, MEDIA_RADIUS).fill(0xffffff));
  const ground = new Container();
  ground.addChild(body, sprite, mask);
  return [ground, new TextStack(words, over)];
}

function drawFrame(item: FrameItem, resolution: number): Container[] {
  const body = new Graphics().rect(0, 0, item.w, item.h);
  if (item.fill !== NO_PAINT) body.fill(item.fill);
  body.stroke({ width: 1, color: 0x1a1a1a, alpha: 0.25 });
  const lanes = laneLabels(item, measureText);
  for (const { x, y, w, h, head } of lanes) {
    body.rect(head.x - item.x, head.y - item.y, head.w, head.h).fill({ color: 0x1a1a1a, alpha: LANE_TINT });
    body.rect(x - item.x, y - item.y, w, h).stroke({ width: 1, color: 0x1a1a1a, alpha: LANE_EDGE });
  }
  const names = lanes.map(({ label, cx, cy, upright }) => new Text({ text: label, style: { fontSize: LANE_FONT, fontFamily: FONT, fontWeight: "700", fill: FRAME_TITLE_COLOUR }, anchor: 0.5, x: cx - item.x, y: cy - item.y, rotation: upright ? -Math.PI / 2 : 0, resolution }));
  const title = new Text({ text: item.text || "Frame", style: { fontSize: FRAME_TITLE.fontSize, fontFamily: FONT, fill: FRAME_TITLE_COLOUR }, y: -FRAME_TITLE.height + 4, resolution });
  return [body, names.length ? new TextStack([title, ...names]) : title];
}

/** Draws the tags and the writer of a note. */
function drawFoot({ chips, writer }: Pick<NoteFoot, "chips" | "writer">, resolution: number, look: { fill: string; ground: string; alpha: number } = { fill: FOOT_COLOUR, ground: "#ffffff", alpha: 0.65 }): TextStack {
  const grounds = new Graphics();
  const style = { fontSize: FOOT_SIZE, fontFamily: FONT, fill: look.fill };
  for (const { x, y, w, h } of chips) grounds.roundRect(x, y, w, h, h / 2).fill({ color: look.ground, alpha: look.alpha });
  const words = chips.map(({ text, x, y, h }) => new Text({ text, style, anchor: { x: 0, y: 0.5 }, x: x + CHIP_PADDING, y: y + h / 2, resolution }));
  if (writer) words.push(new Text({ ...writer, style, resolution }));
  return new TextStack(words, grounds);
}

/** The text of a note or a card, from its left edge. */
function noteText(note: Pick<NoteItem, "text" | "fontSize" | "w"> & { left?: number; letters?: string | number }, resolution: number): Text | TextStack {
  const { fontSize, left = 0, letters = 0x222222 } = note;
  const width = Math.max(1, note.w - left - 2 * NOTE_PADDING);
  const layout = layoutText(note.text, { width, fontSize, bold: false, align: "left" }, measureText);
  if (layout) {
    const text = drawRich(layout, { fontSize, bold: false, colour: letters, lineHeight: Math.ceil(fontSize * NOTE_LINE) }, resolution);
    text.position.set(left + NOTE_PADDING, NOTE_PADDING);
    return text;
  }
  return new Text({
    text: note.text,
    style: {
      fontSize: note.fontSize,
      fontFamily: FONT,
      fill: letters,
      wordWrap: true,
      breakWords: true,
      wordWrapWidth: width,
    },
    x: left + NOTE_PADDING,
    y: NOTE_PADDING,
    resolution,
  });
}

/** Draws a task: its words, and its status, day, and person at the foot (ADR-0136). */
function drawCard(card: CardItem, resolution: number): Container[] {
  const foot = cardFoot(card, measureText);
  const { status, due, person } = foot;
  const text = noteText({ ...card, left: CARD_EDGE, letters: card.textColour }, resolution);
  const body = new Graphics().roundRect(0, 0, card.w, card.h, NOTE_RADIUS);
  if (card.fill !== NO_PAINT) body.fill(card.fill);
  body.stroke({ width: 1, color: 0x1a1a1a, alpha: 0.25, alignment: 1 });
  body.roundRect(0, 0, CARD_EDGE, card.h, CARD_EDGE / 2).fill(status.colour);
  const grounds = new Graphics().roundRect(status.x, status.y, status.w, status.h, status.h / 2).fill(status.colour);
  const words = (at: { text: string; x: number; y: number }, fill: string, bold = false) =>
    new Text({ text: at.text, style: { fontSize: FOOT_SIZE, fontFamily: FONT, fill, fontWeight: bold ? "700" : "400" }, x: at.x, y: at.y + status.h / 2, anchor: { x: 0, y: 0.5 }, resolution });
  const parts = [words({ ...status, x: status.x + CHIP_PADDING }, "#ffffff"), ...(due ? [words(due, due.late ? LATE_COLOUR : card.textColour, due.late)] : []), ...(person ? [words(person, card.textColour)] : [])];
  const facts = foot.chips.length ? [drawFoot(foot, resolution, { fill: card.textColour, ground: card.textColour, alpha: CHIP_ALPHA })] : [];
  const all = new TextStack([text, new TextStack(parts, grounds), ...facts]);
  const room = card.h - foot.height;
  if (mostTextHeight(card.text, card.fontSize, card.w - CARD_EDGE - 2 * NOTE_PADDING) <= room - NOTE_PADDING) return [body, all];
  const mask = new Graphics().rect(0, 0, card.w, Math.max(0, room)).fill(0xffffff);
  text.mask = mask;
  return [body, all, mask];
}

/** Draws a table with a line around each cell. */
function drawTable(item: TableItem, resolution: number): Container[] {
  const { rows, xs, ys } = tableLayout(item, measureText);
  const height = ys.at(-1) as number;
  const body = new Graphics().rect(0, 0, item.w, height);
  if (item.fill !== NO_PAINT) body.fill(item.fill);
  if (item.header) body.rect(0, 0, item.w, ys[1] as number).fill({ color: item.textColour, alpha: HEAD_ALPHA });
  if (item.stroke !== NO_PAINT) {
    for (const x of xs) body.moveTo(x, 0).lineTo(x, height);
    for (const y of ys) body.moveTo(0, y).lineTo(item.w, y);
    body.stroke({ width: 1, color: item.stroke, cap: "square" });
  }
  const lineHeight = item.fontSize * LINE_HEIGHT;
  const texts = rows.flatMap((row, r) =>
    row.flatMap((text, c) => {
      if (!text.trim()) return [];
      const x = xs[c] as number;
      const frame = cellFrame(item, r, (xs[c + 1] as number) - x);
      const layout = layoutText(text, frame, measureText);
      const drawn = layout
        ? drawRich(layout, { ...frame, colour: item.textColour, lineHeight }, resolution)
        : new Text({
            // The layout already counted these lines, so the drawing breaks them alike.
            text: wrapText(text, frame.width, (words) => measureText(words, frame.fontSize, frame.bold)).join("\n"),
            style: { fontSize: frame.fontSize, fontFamily: FONT, fontWeight: frame.bold ? "700" : "400", fill: item.textColour, lineHeight },
            resolution,
          });
      drawn.position.set(x + CELL_PADDING.x, (ys[r] as number) + CELL_PADDING.y);
      return [drawn];
    }),
  );
  return [body, new TextStack(texts)];
}

function drawNote(note: NoteItem, resolution: number): Container[] {
  const card = () => new Graphics().roundRect(0, 0, note.w, note.h, NOTE_RADIUS);
  const text = noteText(note, resolution);
  const foot = noteFoot(note, measureText);
  const room = note.h - (foot?.height ?? 0);
  const all = foot ? new TextStack([text, drawFoot(foot, resolution)]) : text;
  const body = card().fill(note.colour).stroke({ width: 1, color: 0x1a1a1a, alpha: 0.12, alignment: 1 });
  // Each mask stops the renderer from drawing objects together, so text that surely fits goes without (ADR-0123).
  if (mostTextHeight(note.text, note.fontSize, note.w - 2 * NOTE_PADDING) <= room - NOTE_PADDING) return [body, all];
  // The mask keeps long text inside the note (ADR-0059). The editor shows the full text.
  const mask = (foot ? new Graphics().rect(0, 0, note.w, room) : card()).fill(0xffffff);
  text.mask = mask;
  return [body, all, mask];
}

export function labelStyle(item: Labelled): TextStyleOptions {
  return {
    fontSize: item.fontSize,
    fontFamily: FONT,
    fontWeight: item.bold ? "700" : "400",
    fill: item.textColour,
    align: item.align,
    lineHeight: item.fontSize * LINE_HEIGHT,
    wordWrap: true,
    breakWords: true,
    wordWrapWidth: Math.max(1, item.w - 2 * LABEL_PADDING),
  };
}

/** The styled lines of a label, or undefined for text of one look. */
const richLabel = (item: Labelled) => layoutText(item.text, { ...item, width: Math.max(1, item.w - 2 * LABEL_PADDING) }, measureText);

/** The height that the text of a text block needs at its width. */
export function labelHeight(item: Labelled): number {
  const layout = richLabel(item);
  return layout ? layoutHeight(layout, item.fontSize) : CanvasTextMetrics.measureText(item.text || " ", new TextStyle(labelStyle(item))).height;
}

function drawLabel(item: Labelled, resolution: number, middle: boolean): Text | TextStack {
  const room = labelRoom(item, 0);
  const layout = richLabel(item);
  if (layout) {
    const text = drawRich(layout, { ...item, colour: item.textColour, lineHeight: item.fontSize * LINE_HEIGHT }, resolution);
    text.position.set(LABEL_PADDING, middle ? room.y + (room.h - layoutHeight(layout, item.fontSize)) / 2 : 0);
    return text;
  }
  const side = { left: 0, center: 0.5, right: 1 }[item.align];
  return new Text({
    text: item.text,
    style: labelStyle(item),
    anchor: { x: side, y: middle ? 0.5 : 0 },
    x: LABEL_PADDING + (item.w - 2 * LABEL_PADDING) * side,
    y: middle ? room.y + room.h / 2 : 0,
    resolution,
  });
}

function drawShape(item: ElementOf<"shape">): Graphics {
  const outline = shapeOutline(item.shape, item.w, item.h);
  const lines = [outline, ...shapeDetails(item.shape, item.w, item.h)];
  const body = new Graphics();
  if (item.fill !== NO_PAINT) body.poly(outline).fill(item.fill);
  if (item.stroke === NO_PAINT || item.strokeWidth === 0) return body;
  for (const [index, line] of lines.entries()) {
    if (item.dashed) for (const [a, b] of dashes(line, index === 0, 8, 6)) body.moveTo(a.x, a.y).lineTo(b.x, b.y);
    else body.poly(line, index === 0);
  }
  return body.stroke({ width: item.strokeWidth, color: item.stroke, join: "round", cap: "round" });
}

/** The words of a class box, with a rule above each part but the first. */
function drawClass(item: ElementOf<"shape">, resolution: number): TextStack {
  const { parts, rules, step } = classLayout(item, measureText);
  const lines = new Graphics();
  if (item.stroke !== NO_PAINT && item.strokeWidth > 0) for (const y of rules) lines.moveTo(0, y).lineTo(item.w, y).stroke({ width: item.strokeWidth, color: item.stroke });
  const words = parts.map(({ lines: own, y, bold, middle }) => new Text({
    text: own.join("\n"), anchor: { x: middle ? 0.5 : 0, y: 0 }, x: middle ? item.w / 2 : LABEL_PADDING, y, resolution,
    style: { fontSize: item.fontSize, fontFamily: FONT, fontWeight: bold ? "700" : "400", fill: item.textColour, lineHeight: step, align: middle ? "center" : "left" },
  }));
  return new TextStack(words, lines);
}

/** The board colour behind a label, so the line doesn't cross the letters. */
const BOARD_COLOUR = 0xf7f7f4;

function drawConnector(item: ConnectorItem, resolution: number): Container[] {
  const { line, heads } = connectorDrawing(item);
  const here = (points: readonly { x: number; y: number }[]) => points.map(({ x, y }) => ({ x: x - item.x, y: y - item.y }));
  const stroke = { width: item.strokeWidth, color: item.stroke, join: "round", cap: "round" } as const;
  const body = new Graphics();
  if (item.dashed) for (const [a, b] of dashes(here(line), false, 8, 6 + item.strokeWidth)) body.moveTo(a.x, a.y).lineTo(b.x, b.y);
  else body.poly(here(line), false);
  body.stroke(stroke);
  for (const { points, closed, hollow } of heads) {
    body.poly(here(points), closed);
    if (closed) body.fill(hollow ? BOARD_COLOUR : item.stroke);
    body.stroke(stroke);
  }
  const middle = here([middleOf(connectorPoints(item))])[0] as { x: number; y: number };
  const ground = (w: number, h: number) => body.roundRect(middle.x - w / 2 - 4, middle.y - h / 2, w + 8, h, 4).fill(BOARD_COLOUR);
  const layout = layoutText(item.text, { ...item, width: LABEL_WIDTH - 2 * LABEL_PADDING, align: "center" }, measureText);
  if (layout) {
    const height = layoutHeight(layout, item.fontSize);
    ground(layout.width, height);
    const rich = drawRich(layout, { ...item, colour: item.textColour, lineHeight: item.fontSize * LINE_HEIGHT }, resolution);
    rich.position.set(middle.x - LABEL_WIDTH / 2 + LABEL_PADDING, middle.y - height / 2);
    return [body, rich];
  }
  const label = new Text({ text: item.text, style: labelStyle({ ...item, w: LABEL_WIDTH }), anchor: 0.5, ...middle, resolution });
  if (item.text) ground(label.width, label.height);
  return [body, label];
}
