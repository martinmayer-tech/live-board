import { deflateRawSync } from "node:zlib";
import type { BoardItem, ElementOf } from "board-model";
import { describe, expect, it, vi } from "vitest";
import { addFiles, knownFiles } from "./add-pictures.ts";
import type { BoardPictures } from "./board-pictures.ts";
import { diagramFiles, readDiagramFile } from "./diagram-files.ts";
import { framePages } from "./drawn-page.ts";
import { plainHtml, readDrawio } from "./drawio-file.ts";
import { inflate, openZip } from "./unpack.ts";
import { childOf, childrenOf, decodeEntities, parseXml, textOf } from "./xml.ts";

const bytes = (text: string) => new TextEncoder().encode(text);

/** A ZIP file as other tools write it, without the sums that the reader never looks at. */
function zip(parts: Record<string, string>, packed = true): Uint8Array<ArrayBuffer> {
  const [files, list]: [Buffer[], Buffer[]] = [[], []];
  let at = 0;
  for (const [name, text] of Object.entries(parts)) {
    const data = packed ? deflateRawSync(bytes(text)) : Buffer.from(text);
    const [local, entry] = [Buffer.alloc(30), Buffer.alloc(46)];
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(3, 28);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(packed ? 8 : 0, 10);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(at, 42);
    files.push(local, Buffer.from(name), Buffer.from("xxx"), data);
    list.push(entry, Buffer.from(name));
    at += 33 + name.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(parts).length, 10);
  end.writeUInt32LE(Buffer.concat(list).length, 12);
  end.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...files, ...list, end]));
}

const open = async (name: string, content: string | Uint8Array<ArrayBuffer>) => readDiagramFile(new File([content], name));
const itemsOf = async (name: string, content: string | Uint8Array<ArrayBuffer>): Promise<BoardItem[]> => {
  const read = await open(name, content);
  if ("problem" in read) throw new Error(read.problem);
  return read.items;
};
const problemOf = async (name: string, content: string | Uint8Array<ArrayBuffer>) => ((await open(name, content)) as { problem?: string }).problem;
/** What each object is, where it stands from the corner of the first frame, and what it says. */
const see = (items: readonly BoardItem[]) => items.map((item) => `${item.kind === "shape" ? item.shape : item.kind} ${"text" in item ? item.text.replaceAll("\n", "/") : ""} @${item.x},${item.y} ${item.w}x${item.h}`);
const shape = (items: readonly BoardItem[], text: string) => items.find((item) => "text" in item && item.text === text) as ElementOf<"shape">;

describe("req-003-diagram-files: a small reader of XML (ADR-0151)", () => {
  it("AC-3: reads tags, values, words, and signs", () => {
    const root = parseXml(`<?xml version="1.0"?><!-- <no> --><a x="1 &lt; 2" y='"'><b/>one &amp; <c:d>two</c:d><![CDATA[<raw>&]]></a>\n`);
    expect([root?.name, root?.attrs, textOf(root)]).toEqual(["a", { x: "1 < 2", y: '"' }, "one & two<raw>&"]);
    expect([childrenOf(root).map(({ name }) => name), childOf(root, "c:d")?.children, childOf(root, "z"), childrenOf(undefined)]).toEqual([["b", "c:d"], ["two"], undefined, []]);
    expect(parseXml(`<a b="x > y"/>`)?.attrs).toEqual({ b: "x > y" });
    expect(decodeEntities("&#65;&#x42;&nbsp;&apos;&quot;&what; &#0;&#xD800;&#x110000;&")).toBe("AB '\"&what; &");
  });

  it("AC-4: refuses what is no XML, and text that could unfold without end", () => {
    for (const wrong of ["", "words", "<a>", "<a></b>", "</a>", "<a b></a>", "<a b='1></a>", "<a><!-- x</a>", "<a><![CDATA[x</a>", "<?x", `<!DOCTYPE a [<!ENTITY b "c">]><a>&b;</a>`, `${"<a>".repeat(300)}${"</a>".repeat(300)}`]) {
      expect([wrong.slice(0, 40), parseXml(wrong)]).toEqual([wrong.slice(0, 40), undefined]);
    }
  });
});

describe("req-003-diagram-files: packed files", () => {
  it("AC-3: opens the parts of a ZIP file, packed or not", async () => {
    for (const packed of [true, false]) {
      const open = await openZip(new Blob([zip({ "a.txt": "hello", "b/c.txt": "world" }, packed)]));
      expect([open?.names, await open?.read("a.txt"), await open?.read("b/c.txt"), await open?.read("none")]).toEqual([["a.txt", "b/c.txt"], "hello", "world", undefined]);
    }
    expect([await openZip(new Blob(["no zip at all, though it is long enough"])), await openZip(new Blob())]).toEqual([undefined, undefined]);
  });

  it("AC-4: stops at a limit, and at damaged data", async () => {
    const data = new Uint8Array(deflateRawSync(Buffer.alloc(100_000)));
    expect((await inflate(data)).length).toBe(100_000);
    await expect(inflate(data, 99_999)).rejects.toThrow("the file is too large");
    await expect(inflate(bytes("damaged"))).rejects.toThrow();
  });
});

const cell = (id: string, style: string, value: string, at: string, more = "") => `<mxCell id="${id}" value="${value}" style="${style}" vertex="1" parent="1" ${more}><mxGeometry ${at} as="geometry"/></mxCell>`;
const edge = (id: string, style: string, more: string, inside = "") => `<mxCell id="${id}" style="${style}" edge="1" ${more.includes("parent=") ? "" : 'parent="1"'} ${more}><mxGeometry relative="1" as="geometry">${inside}</mxGeometry></mxCell>`;
const model = (cells: string) => `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells}</root></mxGraphModel>`;
const file = (cells: string) => `<mxfile host="x"><diagram name="First" id="d">${model(cells)}</diagram></mxfile>`;
const box = (x: number, y: number, w = 100, h = 60) => `x="${x}" y="${y}" width="${w}" height="${h}"`;

describe("req-003-diagram-files: draw.io", () => {
  it("AC-3: each page is a frame, and boxes keep their place, size, words, and colours", async () => {
    const items = await itemsOf("plan.drawio", `<mxfile><diagram name="One">${model(cell("a", "rounded=1;whiteSpace=wrap;html=1;fillColor=#DAE8FC;strokeColor=#6c8ebf;fontColor=#FF0000;fontSize=18;fontStyle=1;strokeWidth=3;dashed=1;align=left;", "&lt;b&gt;Hello&lt;/b&gt;&lt;br&gt;you &amp;amp; me", box(40, 50)))}</diagram><diagram>${model(cell("a", "rhombus;fillColor=none;strokeColor=#abc;", "Why?", box(0, 0)))}</diagram><diagram name="Empty">${model("")}</diagram></mxfile>`);
    expect(see(items)).toEqual(["frame One @0,0 220x180", "frame Page 2 @340,0 220x180", "round Hello/you & me @60,60 100x60", "diamond Why? @400,60 100x60"]);
    expect(items[2]).toMatchObject({ fill: "#dae8fc", stroke: "#6c8ebf", textColour: "#ff0000", fontSize: 18, bold: true, strokeWidth: 3, dashed: true, align: "left" });
    expect(items[3]).toMatchObject({ fill: "none", stroke: "#aabbcc", fontSize: 12, bold: false, align: "center" });
  });

  it("AC-3: shapes of the usual libraries keep their outline", async () => {
    const styles = { "ellipse;html=1": "ellipse", "shape=cylinder3;x=1": "cylinder", "shape=hexagon": "hexagon", "shape=process": "process", "shape=mxgraph.flowchart.decision": "diamond", "triangle;": "triangle", "shape=umlActor": "person", "shape=mxgraph.aws4.lambda": "rect", "": "rect", "ellipse=0": "rect" };
    const items = await itemsOf("a.drawio", file(Object.keys(styles).map((style, i) => cell(`c${i}`, style, `n${i}`, box(i * 200, 0))).join("")));
    expect(Object.values(styles).map((_, i) => shape(items, `n${i}`).shape)).toEqual(Object.values(styles));
  });

  it("AC-3: connectors keep what they join, their sides, bends, heads, words, and looks", async () => {
    const items = await itemsOf("a.drawio", file([
      cell("a", "", "A", box(0, 0)), cell("b", "", "B", box(300, 200)),
      edge("e1", "edgeStyle=orthogonalEdgeStyle;exitX=1;exitY=0.5;entryX=0.5;entryY=0;jumpStyle=arc;strokeColor=#0000FF;strokeWidth=2;dashed=1;startArrow=oval;endArrow=block;endFill=0;", 'source="a" target="b" value="goes"', '<Array as="points"><mxPoint x="200" y="30"/><mxPoint x="200" y="100"/></Array>'),
      `<mxCell id="l1" value="twice" vertex="1" parent="e1"><mxGeometry relative="1" as="geometry"/></mxCell>`,
      edge("e2", "curved=1;endArrow=none;startArrow=diamond;startFill=0;", 'source="a"', '<mxPoint x="5" y="6" as="sourcePoint"/><mxPoint x="90" y="400" as="targetPoint"/>'),
      edge("e3", "endArrow=ERmany;startArrow=ERmandOne;exitX=0.5;exitY=1;entryX=0;entryY=0.4", 'source="b" target="nobody"', '<mxPoint x="9" y="8" as="targetPoint"/>'),
      edge("e4", "", ""),
    ].join("")));
    const [a, b] = [shape(items, "A").id, shape(items, "B").id];
    const lines = items.filter((item) => item.kind === "connector");
    expect(lines).toMatchObject([
      { from: a, to: b, fromSide: "right", toSide: "top", bends: "260,90 260,160", route: "elbow", text: "goes  twice", jumps: true, stroke: "#0000ff", strokeWidth: 2, dashed: true, startHead: "circle", endHead: "hollowTriangle" },
      { from: a, to: "", toX: 150, toY: 460, route: "curved", startHead: "hollowDiamond", endHead: "none", jumps: false, fromSide: "auto" },
      { from: b, to: "", fromSide: "bottom", toSide: "left", startHead: "bar", endHead: "many", route: "straight", text: "" },
    ]);
    expect(lines).toHaveLength(3);
  });

  it("AC-3: lanes become a frame with a lane, and what lies in them keeps its place", async () => {
    const inside = `<mxCell id="in" value="Work" vertex="1" parent="lane"><mxGeometry x="40" y="50" width="80" height="40" as="geometry"/></mxCell>`;
    const items = await itemsOf("a.drawio", file(cell("lane", "swimlane;html=1;horizontal=0;fillColor=#eeeeee", "The &lt;i&gt;team&lt;/i&gt;", box(100, 100, 300, 200)) + inside));
    expect(see(items)).toEqual(["frame First @0,0 420x320", "frame  @60,60 300x200", "rect Work @100,110 80x40"]);
    expect(items[1]).toMatchObject({ lanes: "The team", laneWay: "rows", fill: "#eeeeee" });
  });

  it("AC-3: a stack of rows becomes a class box, and a line to a row joins the box", async () => {
    const row = (id: string, style: string, value: string, y: number) => `<mxCell id="${id}" value="${value}" style="${style}" vertex="1" parent="cls"><mxGeometry y="${y}" width="160" height="26" as="geometry"/></mxCell>`;
    const items = await itemsOf("a.drawio", file([
      cell("cls", "swimlane;childLayout=stackLayout;fontStyle=1", "Order", box(0, 0, 160, 110)), row("m", "text;", "+ total()", 60), row("f", "text;", "+ id: int", 26), row("r", "line;", "", 52),
      cell("x", "", "X", box(300, 0)), edge("e", "", 'source="f" target="x"'),
    ].join("")));
    expect(shape(items, "Order\n--\n+ id: int\n--\n+ total()")).toMatchObject({ shape: "classBox", w: 160, h: 110 });
    expect(items.find((item) => item.kind === "connector")).toMatchObject({ from: items[1]!.id });
  });

  it("AC-3: words stand under an icon, at the top of a box that holds others, and alone", async () => {
    const items = await itemsOf("a.drawio", file([
      cell("i", "shape=x;verticalLabelPosition=bottom;verticalAlign=top", "Icon", box(0, 0, 40, 40)),
      cell("big", "", "Cloud", box(100, 0, 300, 200)), `<mxCell id="c" value="Inside" vertex="1" parent="big"><mxGeometry x="10" y="60" width="90" height="40" as="geometry"/></mxCell>`,
      cell("t", "text;html=1", "Alone", box(0, 300)), cell("g", "group", "", box(0, 400)), cell("e", "text;", "", box(0, 500)), cell("n", "strokeColor=none;fillColor=none", "Bare", box(0, 600)),
    ].join("")));
    expect(see(items).slice(1)).toEqual([
      "rect  @100,60 40x40", "text Icon @60,100 120x18", "rect  @200,60 300x200", "text Cloud @200,60 300x18", "rect Inside @210,120 90x40", "text Alone @100,360 100x60", "text Bare @100,660 100x60",
    ]);
  });

  it("AC-3: hidden layers stay out, and wrapped and packed pages read the same", async () => {
    const hidden = `<mxCell id="2" parent="0" visible="0"/><mxCell id="h" value="Secret" vertex="1" parent="2"><mxGeometry ${box(0, 0)} as="geometry"/></mxCell>`;
    const wrapped = `<object label="Wrapped" id="w" link="x"><mxCell style="ellipse" vertex="1" parent="1"><mxGeometry ${box(10, 10)} as="geometry"/></mxCell></object>`;
    const packed = deflateRawSync(Buffer.from(encodeURIComponent(model(hidden + wrapped)))).toString("base64");
    const text = `<mxfile><diagram name="P">${packed}</diagram></mxfile>`;
    const seen = ["frame P @0,0 220x180", "ellipse Wrapped @60,60 100x60"];
    expect(see(await itemsOf("p.drawio", text))).toEqual(seen);
    const attr = text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
    expect(see(await itemsOf("p.drawio.svg", `<svg content="${attr}"><g/></svg>`))).toEqual(seen);
    expect((await readDrawio(model(wrapped)))[0]?.name).toBe("Diagram");
  });

  it("AC-3: HTML words become plain lines", () => {
    expect(plainHtml("<div>a</div><div>b&nbsp; c</div><hr size='1'>d<style>x{}</style>", true)).toBe("a\nb c\n--\nd");
    expect(plainHtml(" a <b> ", false)).toBe("a <b>");
  });
});

const V = "xmlns='http://schemas.microsoft.com/office/visio/2012/main'";
const cells = (values: Record<string, string | number>) => Object.entries(values).map(([name, value]) => `<Cell N='${name}' V='${value}'/>`).join("");
const visioShape = (id: number, attrs: string, values: Record<string, string | number>, inside = "") => `<Shape ID='${id}' ${attrs}>${cells(values)}${inside}</Shape>`;
const pin = (x: number, y: number, w = 2, h = 1) => ({ PinX: x, PinY: y, Width: w, Height: h, LocPinX: w / 2, LocPinY: h / 2 });
const visio = (shapes: string, connects = "") =>
  zip({
    "visio/pages/pages.xml": `\ufeff<Pages ${V}><Page ID='0' Name='Map'><PageSheet>${cells({ PageHeight: 10 })}</PageSheet><Rel r:id='r1'/></Page><Page Background='1'><Rel r:id='r9'/></Page></Pages>`,
    "visio/pages/_rels/pages.xml.rels": `<Relationships><Relationship Id='r1' Target='page1.xml'/></Relationships>`,
    "visio/pages/page1.xml": `<PageContents ${V}><Shapes>${shapes}</Shapes><Connects>${connects}</Connects></PageContents>`,
    "visio/masters/masters.xml": `<Masters><Master ID='4' NameU='Decision'><Rel r:id='r1'/></Master><Master ID='5' NameU='Dynamic connector'><Rel r:id='r2'/></Master></Masters>`,
    "visio/masters/_rels/masters.xml.rels": `<Relationships><Relationship Id='r1' Target='/visio/masters/master1.xml'/><Relationship Id='r2' Target='master2.xml'/></Relationships>`,
    "visio/masters/master1.xml": `<MasterContents><Shapes>${visioShape(5, "", { Width: 2, Height: 1, LocPinX: 1, LocPinY: 0.5, FillForegnd: "#ffcc00" }, `<Text>From the master</Text><Shapes>${visioShape(6, "", { Width: 1, Height: 0.5, LocPinX: 0.5, LocPinY: 0.25, PinX: 1, PinY: 0.5 })}</Shapes>`)}</Shapes></MasterContents>`,
    "visio/masters/master2.xml": `<MasterContents><Shapes>${visioShape(5, "", { EndArrow: 4, LineColor: 3, BeginX: 0, EndX: 1 })}</Shapes></MasterContents>`,
  });

describe("req-003-diagram-files: Visio", () => {
  it("AC-3: shapes keep their place, size, words, and colours, with what their master gives them", async () => {
    const items = await itemsOf("plan.vsdx", visio([
      visioShape(1, "Master='4'", { PinX: 2, PinY: 9 }),
      visioShape(2, "", { ...pin(5, 9), FillForegnd: "#00ff00", LineColor: "#0000ff", LineWeight: 0.03, LinePattern: 2, Rounding: 0.1 }, `<Section N='Character'><Row IX='0'>${cells({ Size: 0.25, Style: 17, Color: "#ff0000" })}</Row></Section><Text><cp IX='0'/>Two\nlines\n</Text>`),
      visioShape(3, "Del='1'", pin(8, 9)),
      visioShape(4, "", { ...pin(5, 6), FillPattern: 0 }, `<Section N='Geometry'><Row T='Ellipse' IX='1'/></Section>`),
    ].join("")));
    expect(see(items)).toEqual(["frame Map @0,0 600x504", "diamond From the master @60,60 192x96", "round Two/lines @348,60 192x96", "ellipse  @348,348 192x96"]);
    expect(items.slice(1)).toMatchObject([
      { fill: "#ffcc00", stroke: "#1f2328", strokeWidth: 1, fontSize: 11, bold: false, dashed: false },
      { fill: "#00ff00", stroke: "#0000ff", strokeWidth: 3, fontSize: 24, bold: true, textColour: "#ff0000", dashed: true }, { fill: "none" },
    ]);
  });

  it("AC-3: connectors join their shapes, keep their bends, and take their look from the master", async () => {
    const geometry = `<Section N='Geometry'>${[[1, 0], [1, -3], [3, -3]].map(([x, y], i) => `<Row T='LineTo' IX='${i + 2}'>${cells({ X: x!, Y: y! })}</Row>`).join("")}<Row T='LineTo' IX='9' Del='1'/></Section>`;
    const line = { PinX: 4.5, PinY: 7.5, LocPinX: 1.5, LocPinY: -1.5, BeginX: 3, BeginY: 9, EndX: 6, EndY: 6 };
    const items = await itemsOf("plan.vsdx", visio([
      visioShape(1, "", pin(2, 9), "<Text>A</Text>"), visioShape(2, "", pin(7, 6), "<Text>B</Text>"),
      visioShape(3, "Master='5'", line, `${geometry}<Text>goes</Text>`), visioShape(4, "", { ...line, ShapeRouteStyle: 16, BeginArrow: 22 }), visioShape(5, "", { ...line, ConLineRouteExt: 2, EndArrow: 29 }),
    ].join(""), `<Connect FromSheet='3' FromCell='BeginX' ToSheet='1'/><Connect FromSheet='3' FromCell='EndX' ToSheet='2'/><Connect FromSheet='4' FromCell='BeginX' ToSheet='77'/>`));
    const [a, b] = [shape(items, "A").id, shape(items, "B").id];
    expect(items.filter((item) => item.kind === "connector")).toMatchObject([
      { from: a, to: b, route: "elbow", bends: "348,108 348,396", text: "goes", endHead: "triangle", stroke: "#00ff00" },
      { from: "", to: "", fromX: 252, fromY: 108, toX: 540, toY: 396, route: "straight", startHead: "hollowDiamond", endHead: "none", bends: "" },
      { route: "curved", endHead: "many" },
    ]);
  });

  it("AC-3: the shapes of a group stand where the group does, and words on their side lie flat", async () => {
    const part = visioShape(8, "MasterShape='6'", {}, "<Text>Part</Text>");
    const items = await itemsOf("plan.vsdx", visio([
      visioShape(7, "Master='4'", { PinX: 3, PinY: 8 }, `<Shapes>${part}</Shapes><Text>Group</Text>`),
      visioShape(9, "", { ...pin(8, 5, 0.1, 2), FillPattern: 0, LinePattern: 0 }, "<Text>Side</Text>"), visioShape(9, "", { ...pin(8, 5), FillPattern: 0, LinePattern: 0 }),
      visioShape(10, "", pin(1, 1), `<Shapes>${visioShape(11, "", pin(1, 0.5, 1, 1), "<Text>In</Text>")}</Shapes>`), visioShape(12, "", { BeginX: 0, BeginY: 0, EndX: 1, EndY: 1 }),
    ].join(""), `<Connect FromSheet='12' FromCell='EndX' ToSheet='10'/>`));
    const at = (text: string) => see([shape(items, text)])[0];
    const corner = shape(items, "Group");
    expect([at("Part"), corner.kind, [shape(items, "Part").x - corner.x, shape(items, "Part").y - corner.y]]).toEqual([expect.stringMatching(/^rect Part .* 96x48$/), "text", [48, 24]]);
    expect(at("Side")).toMatch(/^text Side .* 192x10$/);
    expect(items.find((item) => item.kind === "connector")).toMatchObject({ to: items.find((item) => item.kind === "shape" && item.fill === "none" && item.stroke === "none")!.id });
  });
});

describe("req-003-diagram-files: what the page can't read", () => {
  it("AC-4: says why, and gives no objects", async () => {
    expect(await Promise.all([
      problemOf("a.drawio", "words"), problemOf("a.drawio", "<svg/>"), problemOf("a.drawio", "<mxfile><diagram>%%%</diagram></mxfile>"), problemOf("a.drawio", "<mxfile><diagram/></mxfile>"), problemOf("a.drawio", file("")),
      problemOf("a.drawio", file(Array.from({ length: 5001 }, (_, i) => cell(`c${i}`, "", "", box(i, 0))).join(""))),
      problemOf("a.vsdx", bytes("words")), problemOf("a.vsdx", zip({ "a.txt": "x" })), problemOf("a.vsdx", zip({ "visio/pages/pages.xml": "<Pages><Page/></Pages>" })),
      problemOf("a.vsd", "x"), problemOf("a.mmd", "flowchart\n???"), problemOf("a.puml", "x".repeat(20_001)), problemOf("a.xml", "<note/>"),
    ])).toEqual([
      "it holds no draw.io diagram", "it holds no draw.io diagram", "it is damaged", "page 1 is damaged", "it holds no objects", "it holds more than 5000 objects",
      "it is no .vsdx file. Save an older file as .vsdx first", "it holds no Visio drawing", "page 1 is damaged",
      "save it as .vsdx or .drawio first", "line 2 is not a box or a link", "it holds more than 20000 characters", "it holds no draw.io diagram",
    ]);
    expect(await readDiagramFile({ name: "a.drawio", size: 20_000_001 } as File)).toEqual({ problem: "it is over 20 MB" });
  });

  it("AC-3: the page knows diagram files by their names", () => {
    const files = ["a.mmd", "b.PUML", "c.drawio", "d.drawio.svg", "e.vsdx", "f.vsd", "g.xml", "h.txt", "i.exe", "j.mmd.zip"].map((name) => new File(["x"], name));
    expect(diagramFiles(files).map(({ name }) => name)).toEqual(["a.mmd", "b.PUML", "c.drawio", "d.drawio.svg", "e.vsdx", "f.vsd", "g.xml"]);
    expect(knownFiles([...files, new File(["x"], "k.drawio.png", { type: "image/png" })]).map(({ name }) => name)).toEqual(["k.drawio.png", "h.txt", "a.mmd", "b.PUML", "c.drawio", "d.drawio.svg", "e.vsdx", "f.vsd", "g.xml"]);
  });

  it("AC-4: a file that doesn't open leaves a notice, and the next one still lands where a person dropped it", async () => {
    const pictures = { tell: vi.fn(), add: vi.fn() } as unknown as BoardPictures & { tell: ReturnType<typeof vi.fn> };
    const editor = { insertPicture: vi.fn(), insertDoc: vi.fn(), insertTemplate: vi.fn(), showRows: vi.fn(), showPdf: vi.fn(), insertMedia: vi.fn() };
    await addFiles([new File(["?"], "bad.mmd"), new File(["a --> b"], "good.mmd")], pictures, editor, { x: 5, y: 6 });
    expect(pictures.tell.mock.calls).toEqual([["bad.mmd didn't open: line 1 is not a box or a link."]]);
    expect(editor.insertTemplate.mock.calls).toEqual([[expect.arrayContaining([expect.objectContaining({ kind: "connector" })]), { x: 5, y: 6 }]]);
  });

  it("AC-3: pages of a diagram stand side by side, and only their own objects join", () => {
    const pages = [{ name: "a", items: [{ id: "x", kind: "text", x: 5, y: 5, w: 10, h: 10 }, { kind: "connector", from: "x", to: "", fromX: 0, fromY: 0, toX: 100, toY: 5 }] }, { name: "b", items: [] }, { name: "c", items: [{ id: "x", kind: "text", x: 0, y: 0, w: 1, h: 1 }] }];
    const move = (items: readonly Record<string, unknown>[]) => [...items];
    expect(framePages(pages as never, move as never)).toMatchObject([{ kind: "frame", x: 0, w: 215, h: 130 }, { id: "p0-x" }, { from: "p0-x", to: "" }, { kind: "frame", x: 335, text: "c" }, { id: "p2-x" }]);
  });
});
