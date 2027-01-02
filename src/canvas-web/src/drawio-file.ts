import { joinBends, type ItemPatch, type LineHead, type ShapeName } from "board-model";
import { MAX_DRAWN, colourOf, sideOf, type DrawnPage } from "./drawn-page.ts";
import { inflate } from "./unpack.ts";
import { childOf, childrenOf, decodeEntities, parseXml, textOf, type XmlNode } from "./xml.ts";

/** Reads a file of draw.io, now diagrams.net (ADR-0151). Shapes of its own libraries become boxes with the same words. */

interface Cell {
  id: string;
  parent: string;
  value: string;
  style: Map<string, string>;
  node: XmlNode;
  geometry: XmlNode | undefined;
}
type Style = ReadonlyMap<string, string>;

/** The style of a cell, such as `ellipse;fillColor=#ffffff`. A word without a value is the name of a shape. */
function styleOf(style: string): Map<string, string> {
  return new Map(style.split(";").filter(Boolean).map((part) => {
    const at = part.indexOf("=");
    return at < 0 ? [part, "1"] : [part.slice(0, at), part.slice(at + 1)];
  }));
}

/** Words with HTML as plain lines. */
export function plainHtml(value: string, html: boolean): string {
  if (!html) return value.trim();
  const lines = value.replace(/<(?:style|script)\b[\s\S]*?<\/(?:style|script)>/gi, "").replace(/\r?\n/g, " ").replace(/<hr\b[^>]*>/gi, "\n--\n").replace(/<br\b[^>]*>|<\/(?:p|div|li|h\d|tr)>|<(?:p|div|li|h\d|tr)\b[^>]*>/gi, "\n").replace(/<[^>]*>/g, "");
  return decodeEntities(lines).replace(/[ \t\u00a0]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{2,}/g, "\n").trim();
}

const SHAPES: Readonly<Record<string, ShapeName>> = {
  ellipse: "ellipse", rhombus: "diamond", triangle: "triangle", hexagon: "hexagon", parallelogram: "parallelogram", trapezoid: "trapezoid", cylinder: "cylinder", cylinder2: "cylinder", cylinder3: "cylinder", datastore: "cylinder",
  document: "document", cloud: "cloud", process: "process", process2: "process", step: "chevron", note: "noteCorner", note2: "noteCorner", card: "cutCorner", tape: "paperTape", dataStorage: "storedData", internalStorage: "internalStorage",
  cube: "cube", folder: "package", component: "component", module: "component", umlActor: "person", actor: "person", delay: "delay", display: "display", manualInput: "manualInput", offPageConnector: "offPage", singleArrow: "arrow", doubleArrow: "arrowBoth",
  callout: "speech", cross: "plus", or: "delay", xor: "delay", sumEllipse: "junction", orEllipse: "joinOr", doubleEllipse: "eventEnd", "mxgraph.basic.star": "star", "mxgraph.basic.heart": "heart", "mxgraph.basic.pentagon": "pentagon", "mxgraph.basic.octagon2": "octagon",
  "mxgraph.flowchart.decision": "diamond", "mxgraph.flowchart.database": "cylinder", "mxgraph.flowchart.document": "document", "mxgraph.flowchart.document2": "document", "mxgraph.flowchart.multi-document": "documents", "mxgraph.flowchart.terminator": "round",
  "mxgraph.flowchart.start_1": "ellipse", "mxgraph.flowchart.start_2": "ellipse", "mxgraph.flowchart.manual_input": "manualInput", "mxgraph.flowchart.manual_operation": "manualStep", "mxgraph.flowchart.predefined_process": "process", "mxgraph.flowchart.delay": "delay",
  "mxgraph.flowchart.display": "display", "mxgraph.flowchart.stored_data": "storedData", "mxgraph.flowchart.or": "joinOr", "mxgraph.flowchart.summing_function": "junction", "mxgraph.flowchart.off-page_reference": "offPage", "mxgraph.flowchart.card": "cutCorner",
};

function shapeOf(style: Style): ShapeName {
  const named = SHAPES[style.get("shape") ?? ""];
  if (named) return named;
  const bare = [...style.keys()].find((key) => SHAPES[key] !== undefined && style.get(key) === "1");
  return bare ? (SHAPES[bare] as ShapeName) : style.get("rounded") === "1" ? "round" : "rect";
}

const HEADS: Readonly<Record<string, LineHead>> = {
  none: "none", block: "triangle", blockThin: "triangle", classic: "triangle", classicThin: "triangle", open: "arrow", openThin: "arrow", oval: "circle", diamond: "diamond", diamondThin: "diamond", dash: "bar",
  ERone: "bar", ERmandOne: "bar", ERmany: "many", ERoneToMany: "many", ERzeroToMany: "many", ERzeroToOne: "bar",
};
function headOf(style: Style, end: "start" | "end"): LineHead {
  const head = HEADS[style.get(`${end}Arrow`) ?? (end === "end" ? "classic" : "none")] ?? "arrow";
  if (style.get(`${end}Fill`) !== "0") return head;
  return head === "triangle" ? "hollowTriangle" : head === "diamond" ? "hollowDiamond" : head;
}

const numberOf = (node: XmlNode | undefined, name: string): number => Number(node?.attrs[name] ?? 0) || 0;
const pointOf = (node: XmlNode | undefined) => ({ x: numberOf(node, "x"), y: numberOf(node, "y") });
const LIMIT = 300;

function lettersOf(style: Style): ItemPatch {
  const size = Number(style.get("fontSize") ?? 12);
  const align = style.get("align") ?? "center";
  return {
    fontSize: size >= 6 && size <= 400 ? size : 12, bold: (Number(style.get("fontStyle") ?? 0) & 1) === 1, align: align === "left" || align === "right" ? align : "center",
    textColour: colourOf(style.get("fontColor")) ?? "#1f2328",
  };
}

/** The side of a box that a place on its edge lies on. */
function sideAt(x: string | undefined, y: string | undefined): string {
  if (x === undefined || y === undefined) return "auto";
  const [dx, dy] = [Number(x) - 0.5, Number(y) - 0.5];
  return Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? "left" : "right") : dy < 0 ? "top" : "bottom";
}

function cellsOf(model: XmlNode): Map<string, Cell> {
  const cells = new Map<string, Cell>();
  for (const entry of childrenOf(childOf(model, "root"))) {
    // A cell with data of its own sits in a wrapper, which holds the id and the words.
    const node = entry.name === "mxCell" ? entry : childOf(entry, "mxCell");
    const id = entry.attrs["id"] ?? node?.attrs["id"];
    if (!node || id === undefined) continue;
    const style = styleOf(node.attrs["style"] ?? "");
    const html = style.get("html") === "1" || entry !== node;
    cells.set(id, { id, parent: node.attrs["parent"] ?? "", value: plainHtml(entry.attrs["label"] ?? node.attrs["value"] ?? "", html), style, node, geometry: childOf(node, "mxGeometry") });
  }
  return cells;
}

function readModel(model: XmlNode): ItemPatch[] {
  const cells = cellsOf(model);
  const names = new Map([...cells.keys()].map((id, i) => [id, `c${i}`]));
  const children = new Map<string, Cell[]>();
  for (const cell of cells.values()) children.set(cell.parent, [...(children.get(cell.parent) ?? []), cell]);
  const [frames, boxes, lines]: [ItemPatch[], ItemPatch[], ItemPatch[]] = [[], [], []];
  /** The cells that a row of a table or a class took in, so a line to one joins the whole. */
  const inside = new Map<string, string>();
  const isBox = (cell: Cell) => cell.node.attrs["vertex"] === "1" && cell.geometry !== undefined;
  const takeIn = (cell: Cell, into: string) => {
    for (const child of children.get(cell.id) ?? []) {
      inside.set(child.id, into);
      takeIn(child, into);
    }
  };
  const wordsIn = (cell: Cell): string[] =>
    (children.get(cell.id) ?? []).filter(isBox).sort((a, b) => numberOf(a.geometry, "y") - numberOf(b.geometry, "y") || numberOf(a.geometry, "x") - numberOf(b.geometry, "x"))
      .map((child) => (child.style.has("line") ? "--" : [child.value, ...wordsIn(child)].filter(Boolean).join(child.style.get("shape") === "tableRow" || child.style.get("shape") === "partialRectangle" ? " " : "\n"))).filter(Boolean);

  const visit = (cell: Cell, offset: { x: number; y: number }, depth: number) => {
    if (cell.node.attrs["visible"] === "0" || depth > LIMIT) return;
    if (cell.node.attrs["edge"] === "1") return void lines.push(lineOf(cell, offset));
    let here = offset;
    if (isBox(cell)) {
      const { geometry, style, value } = cell;
      const parent = cells.get(cell.parent);
      const relative = geometry?.attrs["relative"] === "1";
      // The words on a line are a cell of their own, and the line has taken them.
      if (relative && parent?.node.attrs["edge"] === "1") return;
      const place = relative ? { x: numberOf(geometry, "x") * numberOf(parent?.geometry, "width"), y: numberOf(geometry, "y") * numberOf(parent?.geometry, "height") } : pointOf(geometry);
      const shift = pointOf(childrenOf(geometry, "mxPoint").find((point) => point.attrs["as"] === "offset"));
      here = { x: offset.x + place.x + shift.x, y: offset.y + place.y + shift.y };
      const box = { id: names.get(cell.id), ...here, w: sideOf(numberOf(geometry, "width") || 1), h: sideOf(numberOf(geometry, "height") || 1) };
      const isLane = style.has("swimlane") || style.get("shape") === "swimlane";
      const isTable = style.get("shape") === "table";
      const own = (children.get(cell.id) ?? []).filter(isBox);
      const isClass = isLane && own.length > 0 && (style.get("childLayout") === "stackLayout" ? own.every((child) => child.style.has("text") || child.style.has("line") || child.style.get("strokeColor") === "none") : false);
      const fill = style.get("fillColor") === "none" ? "none" : (colourOf(style.get("fillColor")) ?? "#ffffff");
      const width = Math.min(40, Math.max(0, Number(style.get("strokeWidth") ?? 1) || 1));
      const look = { fill, stroke: style.get("strokeColor") === "none" ? "none" : (colourOf(style.get("strokeColor")) ?? "#1f2328"), strokeWidth: width, dashed: style.get("dashed") === "1", ...lettersOf(style) };
      if (isClass || isTable) {
        takeIn(cell, cell.id);
        const words = wordsIn(cell);
        boxes.push({ ...box, kind: "shape", shape: "classBox", ...look, bold: false, text: words.length ? `${value}\n--\n${words.join("\n").replace(/^--\n/, "")}` : value });
        return;
      }
      if (isLane) frames.push({ ...box, kind: "frame", fill: fill === "#ffffff" ? "none" : fill, text: "", ...(value ? { lanes: value.replace(/\s+/g, " ").slice(0, 80), laneWay: style.get("horizontal") === "0" ? "rows" : "columns" } : {}) });
      else if (style.has("group")) {
        // A group holds others and draws nothing.
      } else if (style.has("text") || (fill === "none" && look.stroke === "none")) {
        if (value) boxes.push({ ...box, kind: "text", text: value, ...lettersOf(style) });
      } else {
        // The words of a box stand under it, or at its top when it holds others.
        const under = style.get("verticalLabelPosition") === "bottom";
        const over = !under && (own.length > 0 || style.get("verticalAlign") === "top");
        boxes.push({ ...box, kind: "shape", shape: shapeOf(style), ...look, text: under || over ? "" : value });
        const letters = lettersOf(style);
        const wide = under ? Math.max(box.w, 120) : box.w;
        if (value && (under || over)) boxes.push({ kind: "text", text: value, ...letters, x: box.x + (box.w - wide) / 2, y: under ? box.y + box.h : box.y, w: wide, h: sideOf((letters["fontSize"] as number) * 1.5) });
      }
    }
    for (const child of children.get(cell.id) ?? []) visit(child, here, depth + 1);
  };

  const lineOf = (cell: Cell, offset: { x: number; y: number }): ItemPatch => {
    const { style, geometry, node } = cell;
    const at = (point: XmlNode | undefined) => ({ x: pointOf(point).x + offset.x, y: pointOf(point).y + offset.y });
    const end = (name: string) => at(childrenOf(geometry, "mxPoint").find((point) => point.attrs["as"] === name));
    const [start, stop] = [end("sourcePoint"), end("targetPoint")];
    const join = (id: string | undefined): string => {
      const whole = id === undefined ? undefined : (inside.get(id) ?? id);
      return whole !== undefined && cells.get(whole)?.node.attrs["vertex"] === "1" ? (names.get(whole) as string) : "";
    };
    const bends = childrenOf(childrenOf(geometry, "Array").find((list) => list.attrs["as"] === "points"), "mxPoint").map(at);
    const way = style.get("edgeStyle") ?? "none";
    const labels = [cell, ...(children.get(cell.id) ?? [])].map(({ value }) => value).filter(Boolean);
    return {
      kind: "connector", from: join(node.attrs["source"]), to: join(node.attrs["target"]), fromX: start.x, fromY: start.y, toX: stop.x, toY: stop.y,
      fromSide: sideAt(style.get("exitX"), style.get("exitY")), toSide: sideAt(style.get("entryX"), style.get("entryY")), bends: joinBends(bends),
      route: style.get("curved") === "1" ? "curved" : way === "none" ? "straight" : "elbow", text: labels.join("  "), startHead: headOf(style, "start"), endHead: headOf(style, "end"),
      stroke: colourOf(style.get("strokeColor")) ?? "#1f2328", strokeWidth: Math.min(40, Math.max(1, Number(style.get("strokeWidth") ?? 1) || 1)), dashed: style.get("dashed") === "1", jumps: ["arc", "gap", "sharp"].includes(style.get("jumpStyle") ?? ""),
      ...lettersOf(style), align: "center",
    };
  };

  for (const top of cells.values()) if (!cells.has(top.parent)) visit(top, { x: 0, y: 0 }, 0);
  // A line may name a cell that gave no object, such as a group.
  const present = new Set([...frames, ...boxes].map((item) => item.id));
  const drawn = lines.map((line): ItemPatch => ({ ...line, from: present.has(line["from"]) ? line["from"] : "", to: present.has(line["to"]) ? line["to"] : "" }));
  return [...frames, ...boxes, ...drawn.filter((line) => (line["from"] && line["to"]) || line["fromX"] !== line["toX"] || line["fromY"] !== line["toY"])];
}

/** The pages of a draw.io file. It throws with a reason for a file that it can't read. */
export async function readDrawio(text: string): Promise<DrawnPage[]> {
  const root = parseXml(text);
  // An SVG file from draw.io holds the drawing in an attribute.
  if (root?.name === "svg" && root.attrs["content"]) return readDrawio(root.attrs["content"]);
  if (root?.name === "mxGraphModel") return [{ name: "Diagram", items: readModel(root) }];
  if (root?.name !== "mxfile") throw new Error("it holds no draw.io diagram");
  const pages: DrawnPage[] = [];
  for (const [i, page] of childrenOf(root, "diagram").entries()) {
    let model = childOf(page, "mxGraphModel");
    const packed = textOf(page).trim();
    if (!model && packed) {
      const bytes = Uint8Array.from(atob(packed), (letter) => letter.charCodeAt(0));
      model = parseXml(decodeURIComponent(new TextDecoder().decode(await inflate(bytes))));
    }
    if (!model) throw new Error(`page ${i + 1} is damaged`);
    pages.push({ name: page.attrs["name"] ?? `Page ${i + 1}`, items: readModel(model) });
    if (pages.reduce((sum, { items }) => sum + items.length, 0) > MAX_DRAWN) throw new Error(`it holds more than ${MAX_DRAWN} objects`);
  }
  return pages;
}
