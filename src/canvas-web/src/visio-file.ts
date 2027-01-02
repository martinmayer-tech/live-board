import { joinBends, type ItemPatch, type LineHead, type ShapeName } from "board-model";
import { MAX_DRAWN, colourOf, sideOf, type DrawnPage } from "./drawn-page.ts";
import { openZip } from "./unpack.ts";
import { childOf, childrenOf, parseXml, type XmlNode } from "./xml.ts";

/** Reads a Visio file in the newer .vsdx format (ADR-0151). Visio measures in inches, from the lower left corner of a page. */
const INCH = 96;

/** The shapes of the common stencils, by a part of their names in English. */
const NAMES: readonly [RegExp, ShapeName][] = [
  [/decision|diamond|rhombus/i, "diamond"], [/subprocess|predefined process/i, "process"], [/database|cylinder|can\b|data ?store|direct data/i, "cylinder"], [/start\/end|terminator|rounded|state\b/i, "round"],
  [/multiple documents/i, "documents"], [/document/i, "document"], [/^data\b|parallelogram/i, "parallelogram"], [/manual input/i, "manualInput"], [/manual operation/i, "manualStep"], [/off-page/i, "offPage"], [/on-page|ellipse|circle|use case/i, "ellipse"],
  [/hexagon|preparation/i, "hexagon"], [/triangle/i, "triangle"], [/pentagon/i, "pentagon"], [/octagon/i, "octagon"], [/star/i, "star"], [/cloud/i, "cloud"], [/chevron/i, "chevron"], [/trapezoid/i, "trapezoid"], [/actor|person|user/i, "person"],
  [/component/i, "component"], [/package/i, "package"], [/^note|annotation|callout/i, "noteCorner"], [/server/i, "server"], [/laptop/i, "laptop"], [/firewall/i, "firewall"], [/router/i, "router"],
];
const HEADS = (kind: number): LineHead => (kind === 0 ? "none" : [1, 2, 3, 5, 6, 7, 8, 12, 17].includes(kind) ? "arrow" : [4, 13].includes(kind) ? "triangle" : kind === 14 || kind === 16 ? "hollowTriangle" : kind === 22 ? "hollowDiamond" : [10, 20, 41, 42].includes(kind) ? "circle" : kind === 11 ? "diamond" : kind === 23 ? "bar" : kind === 29 || kind === 27 ? "many" : "arrow");
/** The first colours of Visio, which a file names by their numbers. */
const COLOURS = ["#000000", "#ffffff", "#ff0000", "#00ff00", "#0000ff", "#ffff00", "#ff00ff", "#00ffff", "#800000", "#008000", "#000080", "#808000", "#800080", "#008080", "#c0c0c0"];

interface Master {
  name: string;
  shapes: Map<string, XmlNode>;
  first: XmlNode | undefined;
}

const folderOf = (path: string) => path.slice(0, path.lastIndexOf("/") + 1);

/** One shape with its master behind it, since a file stores only what differs. */
class Shape {
  readonly node: XmlNode;
  readonly behind: XmlNode | undefined;
  readonly name: string;

  constructor(node: XmlNode, behind: XmlNode | undefined, name: string) {
    this.node = node;
    this.behind = behind;
    this.name = name;
  }

  private cell(name: string): string | undefined {
    for (const node of [this.node, this.behind]) {
      const found = childrenOf(node, "Cell").find((cell) => cell.attrs["N"] === name)?.attrs["V"];
      if (found !== undefined && found !== "Themed") return found;
    }
    return undefined;
  }

  number(name: string, usual = 0): number {
    const value = Number(this.cell(name) ?? usual);
    return Number.isFinite(value) ? value : usual;
  }

  has(name: string): boolean {
    return this.cell(name) !== undefined;
  }

  colour(name: string): string | undefined {
    const value = this.cell(name);
    return colourOf(value) ?? (value && /^\d+$/.test(value) ? COLOURS[Number(value)] : undefined);
  }

  /** A cell of the first row of a section, such as the size of the letters. */
  letter(name: string): string | undefined {
    for (const node of [this.node, this.behind]) {
      const row = childOf(childrenOf(node, "Section").find((section) => section.attrs["N"] === "Character"), "Row");
      const found = childrenOf(row, "Cell").find((cell) => cell.attrs["N"] === name)?.attrs["V"];
      if (found !== undefined && found !== "Themed") return found;
    }
    return undefined;
  }

  get words(): string {
    const text = childOf(this.node, "Text") ?? childOf(this.behind, "Text");
    return (text?.children ?? []).filter((child) => typeof child === "string").join("").replace(/\r\n?|\u2028/g, "\n").trim();
  }

  /** The corners of a line, without its two ends, from the corner that its points count from. */
  get corners(): { x: number; y: number }[] {
    const rows = childrenOf(childrenOf(this.node, "Section").find((section) => section.attrs["N"] === "Geometry"), "Row").filter((row) => row.attrs["Del"] !== "1" && row.attrs["T"] === "LineTo");
    const value = (row: XmlNode, name: string) => Number(childrenOf(row, "Cell").find((cell) => cell.attrs["N"] === name)?.attrs["V"] ?? 0) || 0;
    return rows.slice(0, -1).map((row) => ({ x: value(row, "X"), y: value(row, "Y") }));
  }

  /** True when the outline is an ellipse. */
  get round(): boolean {
    return [this.node, this.behind].some((node) => childrenOf(node, "Section").some((section) => section.attrs["N"] === "Geometry" && childrenOf(section, "Row").some((row) => row.attrs["T"] === "Ellipse")));
  }

  get isLine(): boolean {
    return this.has("BeginX") && this.has("EndX");
  }
}

function readPage(content: XmlNode, masters: ReadonlyMap<string, Master>, height: number): ItemPatch[] {
  const [boxes, lines]: [ItemPatch[], { item: ItemPatch; id: string }[]] = [[], []];
  const ends = new Map<string, { from?: string; to?: string }>();
  for (const connect of childrenOf(childOf(content, "Connects"), "Connect")) {
    const { FromSheet: line = "", FromCell: cell = "", ToSheet: to = "" } = connect.attrs;
    ends.set(line, { ...ends.get(line), ...(cell.startsWith("Begin") ? { from: `s${to}` } : { to: `s${to}` }) });
  }
  const seen = new Set<string>();
  const joined = new Set([...ends.values()].flatMap(({ from, to }) => [from, to]));
  /** `place` turns a point of the space that holds a shape into one of the board. */
  const visit = (node: XmlNode, above: Master | undefined, place: (x: number, y: number) => { x: number; y: number }) => {
    if (node.attrs["Del"] === "1") return;
    const number = node.attrs["ID"] ?? "";
    // A damaged file can hold one id twice, and then lines join the first.
    const id = seen.has(number) ? `x${seen.size}` : number;
    seen.add(id);
    const own = masters.get(node.attrs["Master"] ?? "");
    const master = own ?? above;
    const shape = new Shape(node, own ? own.first : master?.shapes.get(node.attrs["MasterShape"] ?? ""), own?.name ?? node.attrs["NameU"] ?? node.attrs["Name"] ?? "");
    const letters = {
      text: shape.words, fontSize: Math.min(400, Math.max(6, Math.round(Number(shape.letter("Size") ?? 0.111) * INCH) || 11)), bold: (Number(shape.letter("Style") ?? 0) & 1) === 1, textColour: colourOf(shape.letter("Color")) ?? "#1f2328",
    };
    const strokeWidth = Math.min(40, Math.max(1, Math.round(shape.number("LineWeight", 0.01) * INCH)));
    const look = { stroke: shape.colour("LineColor") ?? "#1f2328", strokeWidth, dashed: shape.number("LinePattern", 1) > 1 };
    if (shape.isLine) {
      const [start, stop] = [place(shape.number("BeginX"), shape.number("BeginY")), place(shape.number("EndX"), shape.number("EndY"))];
      const route = /straight/i.test(shape.name) || shape.number("ShapeRouteStyle") === 2 || shape.number("ShapeRouteStyle") === 16 ? "straight" : shape.number("ConLineRouteExt") === 2 ? "curved" : "elbow";
      const [left, bottom] = [shape.number("PinX") - shape.number("LocPinX"), shape.number("PinY") - shape.number("LocPinY")];
      const bends = route === "elbow" && shape.number("Angle") === 0 ? shape.corners.map(({ x, y }) => place(left + x, bottom + y)) : [];
      lines.push({ id, item: { kind: "connector", bends: joinBends(bends), fromX: start.x, fromY: start.y, toX: stop.x, toY: stop.y, route, startHead: HEADS(shape.number("BeginArrow")), endHead: HEADS(shape.number("EndArrow")), ...look, ...letters } });
      return;
    }
    const [w, h] = [shape.number("Width"), shape.number("Height")];
    const [left, bottom] = [shape.number("PinX") - shape.number("LocPinX", w / 2), shape.number("PinY") - shape.number("LocPinY", h / 2)];
    const corner = place(left, bottom + h);
    const parts = childrenOf(childOf(node, "Shapes"), "Shape");
    const size = { w: sideOf(Math.abs(w) * INCH), h: sideOf(Math.abs(h) * INCH) };
    const named = NAMES.find(([pattern]) => pattern.test(shape.name))?.[1] ?? (shape.round ? "ellipse" : shape.number("Rounding") > 0 ? "round" : "rect");
    const bare = shape.number("FillPattern", 1) === 0 && shape.number("LinePattern", 1) === 0;
    if (parts.length > 0) {
      for (const part of parts) visit(part, master, (x, y) => place(left + x, bottom + y));
      if (letters.text) boxes.push({ id: `s${id}`, kind: "text", ...corner, ...size, ...letters, align: "center" });
      // A line that joins the whole group needs something to hold on to.
      else if (joined.has(`s${id}`)) boxes.push({ id: `s${id}`, kind: "shape", shape: "rect", ...corner, ...size, fill: "none", stroke: "none" });
    } else if (bare) {
      // Words that stand on their side lie flat on the board, around the same middle.
      const flat = size.w < 2 * letters.fontSize && size.h > 2 * size.w ? { x: corner.x + (size.w - size.h) / 2, y: corner.y + (size.h - size.w) / 2, w: size.h, h: size.w } : {};
      if (letters.text) boxes.push({ id: `s${id}`, kind: "text", ...corner, ...size, ...flat, ...letters, align: "center" });
    } else {
      boxes.push({ id: `s${id}`, kind: "shape", shape: named, ...corner, ...size, ...look, ...letters, fill: shape.number("FillPattern", 1) === 0 ? "none" : (shape.colour("FillForegnd") ?? "#ffffff"), ...(shape.number("LinePattern", 1) === 0 ? { stroke: "none" } : {}) });
    }
  };
  for (const shape of childrenOf(childOf(content, "Shapes"), "Shape")) visit(shape, undefined, (x, y) => ({ x: x * INCH, y: (height - y) * INCH }));
  const present = new Set(boxes.map((box) => box["id"]));
  return [...boxes, ...lines.map(({ item, id }) => {
    const { from = "", to = "" } = ends.get(id) ?? {};
    return { ...item, from: present.has(from) ? from : "", to: present.has(to) ? to : "" };
  })];
}

/** The pages of a Visio file. It throws with a reason for a file that it can't read. */
export async function readVisio(file: Blob): Promise<DrawnPage[]> {
  const open = await openZip(file);
  const xml = async (path: string): Promise<XmlNode | undefined> => {
    const text = await open?.read(path);
    return text === undefined ? undefined : parseXml(text.replace(/^\ufeff/, ""));
  };
  /** The parts that a part names, by the id of each link. */
  const linksOf = async (path: string): Promise<Map<string, string>> => {
    const rels = await xml(`${folderOf(path)}_rels/${path.slice(folderOf(path).length)}.rels`);
    return new Map(childrenOf(rels, "Relationship").map(({ attrs }) => [attrs["Id"] ?? "", attrs["Target"]?.startsWith("/") ? attrs["Target"].slice(1) : `${folderOf(path)}${attrs["Target"] ?? ""}`]));
  };
  const listPath = "visio/pages/pages.xml";
  const list = await xml(listPath);
  if (!list) throw new Error(open ? "it holds no Visio drawing" : "it is no .vsdx file. Save an older file as .vsdx first");
  const masters = new Map<string, Master>();
  const masterPath = "visio/masters/masters.xml";
  const masterLinks = await linksOf(masterPath);
  for (const master of childrenOf(await xml(masterPath), "Master")) {
    const content = await xml(masterLinks.get(childOf(master, "Rel")?.attrs["r:id"] ?? "") ?? "");
    const shapes = new Map<string, XmlNode>();
    const collect = (node: XmlNode | undefined) => {
      for (const shape of childrenOf(childOf(node, "Shapes"), "Shape")) {
        shapes.set(shape.attrs["ID"] ?? "", shape);
        collect(shape);
      }
    };
    collect(content);
    masters.set(master.attrs["ID"] ?? "", { name: master.attrs["NameU"] ?? master.attrs["Name"] ?? "", shapes, first: childOf(childOf(content, "Shapes"), "Shape") });
  }
  const pageLinks = await linksOf(listPath);
  const pages: DrawnPage[] = [];
  for (const page of childrenOf(list, "Page")) {
    // A background only repeats behind other pages.
    if (page.attrs["Background"] === "1") continue;
    const content = await xml(pageLinks.get(childOf(page, "Rel")?.attrs["r:id"] ?? "") ?? "");
    if (!content) throw new Error(`page ${pages.length + 1} is damaged`);
    const height = Number(childrenOf(childOf(page, "PageSheet"), "Cell").find((cell) => cell.attrs["N"] === "PageHeight")?.attrs["V"] ?? 11) || 11;
    pages.push({ name: page.attrs["Name"] ?? `Page ${pages.length + 1}`, items: readPage(content, masters, height) });
    if (pages.reduce((sum, { items }) => sum + items.length, 0) > MAX_DRAWN) throw new Error(`it holds more than ${MAX_DRAWN} objects`);
  }
  return pages;
}
