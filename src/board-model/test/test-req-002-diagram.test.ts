import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { addFacts, connectorPoints, diagramFromText, isDiagramText, listItems, type ItemPatch } from "../src/index.ts";
import { MAX_DIAGRAM_LINKS, MAX_DIAGRAM_NODES, MAX_DIAGRAM_TEXT } from "../src/diagram.ts";

interface Box { id: string; text: string; shape: string; fill: string; x: number; y: number; w: number; h: number }
function draw(text: string) {
  const diagram = diagramFromText(text);
  if ("problem" in diagram) throw new Error(diagram.problem);
  const boxes = diagram.items.filter((item) => item.kind === "shape") as unknown as Box[];
  const links = diagram.items.filter((item) => item.kind === "connector");
  const name = (id: unknown) => boxes.find((box) => box.id === id)?.text;
  return { ...diagram, boxes, links, named: (text: string) => boxes.find((box) => box.text === text) as Box, pairs: links.map((link) => `${name(link.from)}>${name(link.to)}`) };
}
const problem = (text: string) => (diagramFromText(text) as { problem: string }).problem;
const apart = (a: Box, b: Box) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;

describe("req-002-diagram: a flowchart from text", () => {
  it("AC-1: reads every shape of a box", () => {
    const { boxes } = draw(`graph
      a[Plain]; b(Round); c([Pill]); d{Choice}; e((Circle)); f[(Store)]
      g{{Six}}; h[/Slanted/]; i[[Twice]]; bare
      q["Quoted ] (text)"]; r["Two<br/>lines"]; s[Styled]:::big; ä_1.b-c[ Trim ]`);
    expect(Object.fromEntries(boxes.map(({ text, shape }) => [text, shape]))).toEqual({
      Plain: "rect", Round: "round", Pill: "round", Choice: "diamond", Circle: "ellipse", Store: "cylinder", Six: "hexagon", Slanted: "parallelogram", Twice: "rect", bare: "rect",
      "Quoted ] (text)": "rect", "Two\nlines": "rect", Styled: "rect", Trim: "rect",
    });
  });

  it("AC-2: a decision and a store stand out", () => {
    expect(draw("graph\na{A}\nb[(B)]\nc").boxes.map(({ fill }) => fill)).toEqual(["#ffe58a", "#b5d6ff", "#ffffff"]);
  });

  it("AC-1: reads every kind of link", () => {
    const look = (link: string) => {
      const { links } = draw(`flowchart TD\na${link}b`);
      const { text, dashed, strokeWidth, startHead, endHead } = links[0] as ItemPatch;
      return [links.length, text, dashed, strokeWidth, startHead, endHead];
    };
    const none = [1, "", false, 2, "none", "arrow"];
    expect(["-->", " --> ", " -> ", " → ", " ----> "].map(look)).toEqual(Array(5).fill(none));
    expect(look("---")).toEqual([1, "", false, 2, "none", "none"]);
    expect(look(" -.-> ")).toEqual([1, "", true, 2, "none", "arrow"]);
    expect(look(" -.- ")).toEqual([1, "", true, 2, "none", "none"]);
    expect(look(" ==> ")).toEqual([1, "", false, 4, "none", "arrow"]);
    expect(look(" === ")).toEqual([1, "", false, 4, "none", "none"]);
    expect(look(" <--> ")).toEqual([1, "", false, 2, "arrow", "arrow"]);
    expect(look(" --x ")).toEqual([1, "", false, 2, "none", "bar"]);
    expect(look(" --o|\"so so\"| ")).toEqual([1, "so so", false, 2, "none", "circle"]);
    expect(look("-->|yes, do|")).toEqual([1, "yes, do", false, 2, "none", "arrow"]);
    expect(look(" -- not yet --> ")).toEqual([1, "not yet", false, 2, "none", "arrow"]);
    expect(look(" -- plain --- ")).toEqual([1, "plain", false, 2, "none", "none"]);
    expect(look(" -. maybe .-> ")).toEqual([1, "maybe", true, 2, "none", "arrow"]);
    expect(look(" == sure ==> ")).toEqual([1, "sure", false, 4, "none", "arrow"]);
  });

  it("AC-1: reads chains and fans, and a box keeps its words", () => {
    const { pairs, boxes } = draw("flowchart TD\nstart[Go] --> a & b --> c\nc --> start");
    expect(pairs).toEqual(["Go>a", "Go>b", "a>c", "b>c", "c>Go"]);
    expect(boxes).toHaveLength(4);
  });

  it("AC-1: skips comments, styles, and groups, and needs no header", () => {
    const { pairs, boxes } = draw("%% title\nflowchart TD\nsubgraph one [Team]\ndirection LR\na --> b %% why\nend\nclassDef big fill:#fff\nclass a big\nstyle a fill:#f9f\nlinkStyle 0 stroke:red\nclick a call()\n\n");
    expect([pairs, boxes.length]).toEqual([["a>b"], 2]);
    expect(draw("a --> b").pairs).toEqual(["a>b"]);
    expect(draw("endpoint --> classy").pairs).toEqual(["endpoint>classy"]);
  });

  it("AC-1: says which line it can't read", () => {
    expect(problem("flowchart TD\na --> b\n\nb --> ")).toBe("line 4 is not a box or a link");
    for (const line of ["a[Open", 'a["Open]', "--> b", "a b", "a & ", "a -- b", "a -->|x b", "!"]) expect(problem(`graph TD\n${line}`)).toBe("line 2 is not a box or a link");
    expect(problem("flowchart TD")).toBe("the text holds no box");
    expect(problem("")).toBe("the text holds no box");
    expect(problem("a".repeat(MAX_DIAGRAM_TEXT + 1))).toBe("a diagram holds at most 20000 characters");
    const boxes = (count: number) => Array.from({ length: count }, (_, i) => `n${i}`).join("\n");
    expect(draw(boxes(MAX_DIAGRAM_NODES)).boxes).toHaveLength(MAX_DIAGRAM_NODES);
    const limit = "a diagram holds at most 200 boxes and 500 links";
    expect(problem(boxes(MAX_DIAGRAM_NODES + 1))).toBe(limit);
    expect(draw(Array(MAX_DIAGRAM_LINKS).fill("a-->b").join("\n")).links).toHaveLength(MAX_DIAGRAM_LINKS);
    expect(problem(Array(MAX_DIAGRAM_LINKS + 1).fill("a-->b").join("\n"))).toBe(limit);
  });

  it("AC-1: only text with a header calls itself a diagram", () => {
    expect(["flowchart TD\na", "graph LR", "%% hi\nGRAPH", "flowchart"].map(isDiagramText)).toEqual([true, true, true, true]);
    expect(["", "a --> b", "graph paper", "flowchart TDX", "my flowchart"].map(isDiagramText)).toEqual([false, false, false, false, false]);
  });

  it("AC-2: each direction puts the next box further along, with its links on the facing sides", () => {
    const ways = { "": ["bottom", "top"], " TD": ["bottom", "top"], " TB": ["bottom", "top"], " BT": ["top", "bottom"], " LR": ["right", "left"], " RL": ["left", "right"] };
    for (const [way, sides] of Object.entries(ways)) {
      const { named, links, w, h } = draw(`graph${way}\na --> b`);
      const [a, b] = [named("a"), named("b")];
      expect([links[0]?.fromSide, links[0]?.toSide]).toEqual(sides);
      const flat = sides[0] === "right" || sides[0] === "left";
      const [first, second] = sides[0] === "bottom" || sides[0] === "right" ? [a, b] : [b, a];
      expect([first.x, first.y]).toEqual([0, 0]);
      expect([second.x, second.y]).toEqual(flat ? [a.w + 84, 0] : [0, a.h + 84]);
      expect([w, h]).toEqual(flat ? [2 * a.w + 84, a.h] : [a.w, 2 * a.h + 84]);
    }
  });

  /** How many boxes each link runs through, on a real board. */
  const crossed = (text: string) => {
    const doc = new Y.Doc();
    addFacts(doc, draw(text).items);
    const all = listItems(doc);
    const boxes = all.filter((item) => item.kind === "shape");
    return all.flatMap((item) => (item.kind === "connector" ? [item] : [])).map((line) => {
      const points = connectorPoints(line);
      return boxes.filter((box) => points.slice(1).some((b, i) => {
        const a = points[i] as { x: number; y: number };
        return Math.min(a.x, b.x) < box.x + box.w - 3 && Math.max(a.x, b.x) > box.x + 3 && Math.min(a.y, b.y) < box.y + box.h - 3 && Math.max(a.y, b.y) > box.y + 3;
      })).length;
    });
  };

  it("AC-2: a link back goes around the side, and a link to its own box makes a loop", () => {
    const back = (way: string) => draw(`graph ${way}\na --> b --> a\nb --> b`).links.slice(1).map((link) => [link.fromSide, link.toSide]);
    expect(back("TD")).toEqual([["right", "right"], ["right", "top"]]);
    expect(back("LR")).toEqual([["top", "top"], ["top", "right"]]);
    expect(crossed("graph TD\na --> b --> c --> a\nb --> b")).toEqual([0, 0, 0, 0]);
  });

  it("AC-2: a long link goes around the boxes between its ends", () => {
    expect(crossed("graph TD\na --> b --> c --> d\na --> d\nd --> a")).toEqual([0, 0, 0, 0, 0]);
    const signUp = `flowchart LR
      u([Visitor]) --> s[Sign-up page] --> v{Email valid?} -->|No| e[Show the error] --> s
      v -->|Yes| d[(Accounts)] --> m[Send a welcome email] & t[Start the trial]
      t --> p{Pays in 14 days?} -->|Yes| c((Customer))
      p -->|No| r[Reminder] -.-> p
      m --> c
      u --> h[Help centre] --> c`;
    expect(crossed(signUp).filter((count) => count > 0)).toEqual([]);
  });

  it("AC-2: a box lies past every box that leads to it, and no two overlap", () => {
    const { boxes, named, pairs } = draw("graph TD\na --> b --> c --> d\na --> d\na --> e & f & g & h\ne --> d\nh --> i\nz --> i\nlone");
    for (const pair of pairs) {
      const [from, to] = pair.split(">").map(named) as [Box, Box];
      expect(to.y).toBeGreaterThanOrEqual(from.y + from.h + 84);
    }
    for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) expect([a.text, b.text, apart(a, b)]).toEqual([a.text, b.text, true]);
    expect([Math.min(...boxes.map(({ x }) => x)), Math.min(...boxes.map(({ y }) => y))]).toEqual([expect.closeTo(0, 0), 0]);
  });

  it("AC-2: the order of a layer keeps links from crossing", () => {
    const { named } = draw("graph TD\na\nb\nc\nc --> z\nb --> y\na --> x");
    const order = (names: string[]) => names.map(named).sort((p, q) => p.x - q.x).map(({ text }) => text);
    const top = order(["a", "b", "c"]);
    const pair: Record<string, string> = { a: "x", b: "y", c: "z" };
    expect(order(["x", "y", "z"])).toEqual(top.map((name) => pair[name]));
    for (const name of top) expect(Math.abs(named(name).x - named(pair[name] as string).x)).toBeLessThanOrEqual(1);
  });

  it("AC-2: a parent sits over the middle of its children, and boxes of a layer share a middle line", () => {
    const { named } = draw("graph TD\na --> b & c{Is it a long question to ask?}");
    const middle = (box: Box) => box.x + box.w / 2;
    const [a, b, c] = [named("a"), named("b"), named("Is it a long question to ask?")];
    expect(Math.abs(middle(a) - (middle(b) + middle(c)) / 2)).toBeLessThanOrEqual(1);
    expect(b.y + b.h / 2).toBe(c.y + c.h / 2);
    expect(Math.max(b.x, c.x) - (b.x < c.x ? b.x + b.w : c.x + c.w)).toBeGreaterThanOrEqual(47);
  });

  it("AC-2: a box grows with its words, and more so for a slanted outline", () => {
    const size = (text: string) => {
      const [box] = draw(`graph\n${text}`).boxes as [Box];
      return [box.w, box.h];
    };
    expect(size("a[Hi]")).toEqual([140, 60]);
    expect(size("a[Fourteen signs]")).toEqual([160, 60]);
    expect(size(`a[${"word ".repeat(20).trim()}]`)).toEqual([280, 120]);
    expect(size("a[one<br>two<br><br>four]")).toEqual([140, 120]);
    expect(size("a{Hi}")).toEqual([220, 100]);
    expect([size("a((Hi))"), size("a{{Hi}}"), size("a[/Hi/]")]).toEqual(Array(3).fill([180, 80]));
  });

  it("AC-2: a big tangle finishes soon, and goes on a board as it is", () => {
    const lines = Array.from({ length: 400 }, (_, i) => `n${(i * 7) % 150} --> n${(i * 13 + 5) % 150}`);
    const started = performance.now();
    const { items, boxes } = draw(`flowchart LR\n${lines.join("\n")}`);
    expect(performance.now() - started).toBeLessThan(2000);
    expect(boxes.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y))).toBe(true);
    const doc = new Y.Doc();
    addFacts(doc, items);
    expect(listItems(doc)).toHaveLength(items.length);
  });
});
