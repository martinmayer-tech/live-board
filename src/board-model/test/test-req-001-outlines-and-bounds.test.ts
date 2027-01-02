import { beforeEach, describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  COMMENTS_ROOT, MAX_COMMENT_LENGTH, MAX_ID_LENGTH, POSITION_LIMIT, anchorOf, isEmoji, listThreads, reply, startThread, type ShapeName,
} from "../src/index.ts";

describe("where a line meets an outline", () => {
  const box = { x: 0, y: 0, w: 10_000, h: 10_000 };
  /** How far the outline sits inside its box, in ten-thousandths: top, right, bottom, left. */
  const insets = (shape: ShapeName) => {
    const at = (side: "top" | "right" | "bottom" | "left") => anchorOf({ ...box, shape }, side);
    return [at("top").y, 10_000 - at("right").x, 10_000 - at("bottom").y, at("left").x].map(Math.round);
  };

  it.each<[ShapeName, number[]]>([
    ["triangle", [0, 2500, 0, 2500]],
    ["parallelogram", [0, 1000, 0, 1000]],
    ["document", [0, 0, 800, 0]],
    ["star", [0, 2284, 3000, 2284]],
    ["cloud", [700, 700, 700, 700]],
    ["rightTriangle", [5000, 5000, 0, 0]],
    ["trapezoid", [0, 1000, 0, 1000]],
    ["pentagon", [0, 363, 0, 363]],
    ["heart", [2400, 870, 0, 870]],
    ["arrowBoth", [2500, 0, 2500, 0]],
    ["chevron", [0, 0, 0, 2000]],
    ["speech", [0, 0, 2000, 0]],
    ["tape", [0, 300, 0, 300]],
    ["documents", [0, 0, 526, 0]],
    ["storedData", [0, 1500, 0, 0]],
    ["manualInput", [1250, 0, 0, 0]],
    ["manualStep", [0, 1000, 0, 1000]],
    ["paperTape", [800, 0, 800, 0]],
    ["package", [2000, 0, 0, 0]],
    ["component", [0, 0, 0, 1000]],
    ["person", [0, 3700, 0, 3700]],
    ["laptop", [0, 1200, 0, 1200]],
  ])("touches the %s on each side", (shape, expected) => {
    expect(insets(shape)).toEqual(expected);
  });
});

describe("the limits of a comment from another page", () => {
  const ada = { id: "u1", name: "Ada" };
  let doc: Y.Doc;
  beforeEach(() => void (doc = new Y.Doc()));
  const put = (id: string, fields: Record<string, unknown>, message: Record<string, unknown>) => {
    const thread = new Y.Map<unknown>(Object.entries({ x: 0, y: 0, on: "", ...fields }));
    thread.set("messages", Y.Array.from([{ id: "m1", author: ada, text: "Hi", at: 5, ...message }]));
    doc.getMap(COMMENTS_ROOT).set(id, thread);
  };

  it("takes the last good value and refuses the next one", () => {
    put("a", { x: POSITION_LIMIT }, { at: 0 });
    put("b", { y: -POSITION_LIMIT }, { at: 8.64e15 });
    put("c", { x: POSITION_LIMIT + 1 }, {});
    put("d", {}, { at: -1 });
    put("e", {}, { at: 8.64e15 + 2 });
    put("f", {}, { at: 1, author: { id: "u".repeat(MAX_ID_LENGTH), name: "Long" } });
    put("g", {}, { author: { id: "u".repeat(MAX_ID_LENGTH + 1), name: "Longer" } });
    expect(listThreads(doc).map(({ id }) => id)).toEqual(["a", "f", "b"]);
  });

  it("cuts a long text, and ignores a tie to something that is no id", () => {
    put("a", { on: 7 }, { text: "x".repeat(MAX_COMMENT_LENGTH + 1) });
    const [thread] = listThreads(doc);
    expect([thread?.on, thread?.messages[0]?.text.length]).toEqual(["", MAX_COMMENT_LENGTH]);
  });

  it("orders threads of the same moment by id, whatever the order of writing", () => {
    for (const id of ["b", "a", "d", "c"]) put(id, {}, {});
    expect(listThreads(doc).map(({ id }) => id)).toEqual(["a", "b", "c", "d"]);
  });

  it("cuts what this page writes, and names nobody unasked", () => {
    const id = startThread(doc, { x: 0, y: 0, on: "" }, { id: "u".repeat(MAX_ID_LENGTH + 9), name: "Ada" }, "y".repeat(MAX_COMMENT_LENGTH + 9), 1);
    reply(doc, id, ada, "Yes", 2);
    const written = (doc.getMap<Y.Map<Y.Array<{ author: { id: string }; text: string; to?: unknown }>>>(COMMENTS_ROOT).get(id)?.get("messages"))?.toArray() ?? [];
    expect([written[0]?.author.id.length, written[0]?.text.length]).toEqual([MAX_ID_LENGTH, MAX_COMMENT_LENGTH]);
    expect(written.map((message) => "to" in message)).toEqual([false, false]);
  });
});

it("takes an emoji as a text only", () => {
  expect([isEmoji("👍"), isEmoji(["👍"]), isEmoji(5), isEmoji("👍👍")]).toEqual([true, false, false, false]);
});
