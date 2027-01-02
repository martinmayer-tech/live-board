import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  LANGUAGES, MAX_CODE_LENGTH, MAX_ICON_PATH, MAX_TEXT_LENGTH, SHAPES, addFacts, addItem, beginTextEdit, createNote, isIconPath, listItems, setNoteText, type NewItem,
} from "../src/index.ts";

const box = { x: 0, y: 0, w: 100, h: 100 };

describe("icon paths (ADR-0144)", () => {
  it.each([
    "M0 0", "m1 2", "M4 11l8-7 8 7M6 10v10h12V10", "M1.5.5L-.5-1.5", "M2,3 L4,5", "M0 0a1 1 0 1 0 2 0z", "M0 0A112 112 360 0 1 5 5", "M0 0C1 2 3 4 5 6 1 2 3 4 5 6", "M0 0s1 2 3 4q1 2 3 4t1 2Z", "M48 -48", "M+1 +2", "M12.5 1", "M1 .75",
  ])("takes %s", (path) => expect(isIconPath(path)).toBe(true));

  it.each([
    "", "l1 2", "0 0", "M", "M1", "M1 2 3", "M0 0z1", "M0 0h", "M0 0b1 2", "M0 0 é", "l1 1m0 0", "M0 0a1 1 0 49 0 2 2", "M0 0;", "M0 0e1 2", "M49 0", "M0 -48.1", "M0 0a1001 1 0 0 1 2 2", "M0 0a1 1 0 0 1 49 2", "M0 0L1e9 2", "M0 0\"", "M0 0<", "M0 0L1 2;", "M0 0L1 . 2", "M0 0L1 - 2", "M0 0l1", "M0 0v1 2 x", "M0 0C1 2 3 4 5", "M0 0q1 2 3", "M0 0s1 2 3", "M0 0t1",
  ])("refuses %s", (path) => expect(isIconPath(path)).toBe(false));

  it("refuses what is no text, and what is too long", () => {
    expect([undefined, 5, null, ["M0 0"]].map(isIconPath)).toEqual([false, false, false, false]);
    const long = `M0 0${"h1".repeat((MAX_ICON_PATH - 4) / 2)}`;
    expect([long.length, isIconPath(long), isIconPath(`${long}z`)]).toEqual([MAX_ICON_PATH, true, false]);
  });
});

describe("new kinds (ADR-0144)", () => {
  it("an icon keeps its own lines, and needs them", () => {
    const doc = new Y.Doc();
    addItem(doc, { kind: "icon", id: "i", ...box, path: "M0 0h5", name: "line" });
    expect(listItems(doc)).toMatchObject([{ kind: "icon", path: "M0 0h5", name: "line", stroke: "#1f2328", link: "" }]);
    expect(() => addItem(doc, { kind: "icon", ...box } as NewItem)).toThrow("path is not valid");
    expect(() => addItem(doc, { kind: "icon", ...box, path: "M0 0", name: "a\nb" })).toThrow("name is not valid");
  });

  it("a code block holds more text than a note, and keeps it while two people write", () => {
    const doc = new Y.Doc();
    const code = "x".repeat(MAX_CODE_LENGTH);
    addItem(doc, { kind: "code", id: "c", ...box, text: code });
    expect(listItems(doc)).toMatchObject([{ kind: "code", text: code, language: "text", dark: false, fontSize: 14 }]);
    expect(() => addItem(doc, { kind: "code", ...box, text: `${code}y` })).toThrow("text is not valid");
    expect(() => addItem(doc, { kind: "code", ...box, language: "cobol" } as unknown as NewItem)).toThrow("language is not valid");

    addItem(doc, { kind: "code", id: "d", ...box, text: "a b" });
    const edit = beginTextEdit(doc, "d");
    beginTextEdit(doc, "d").commit("a b\n\tc");
    edit.commit(`${"z".repeat(MAX_TEXT_LENGTH)}a b`);
    expect(listItems(doc).find((item) => item.id === "d")).toMatchObject({ text: `${"z".repeat(MAX_TEXT_LENGTH)}a b\n\tc` });
    expect(() => beginTextEdit(doc, "d").commit(`${code}y`)).toThrow(`text exceeds ${MAX_CODE_LENGTH} characters`);
  });

  it("a note keeps its own limit", () => {
    const doc = new Y.Doc();
    const id = createNote(doc, { x: 0, y: 0 });
    expect(() => beginTextEdit(doc, id).commit("x".repeat(MAX_TEXT_LENGTH + 1))).toThrow(`text exceeds ${MAX_TEXT_LENGTH} characters`);
    expect(() => setNoteText(doc, id, "x".repeat(MAX_TEXT_LENGTH + 1))).toThrow(`text exceeds ${MAX_TEXT_LENGTH} characters`);
  });

  it("an agent adds them without a size, and every shape by its name", () => {
    const doc = new Y.Doc();
    addFacts(doc, [{ kind: "icon", x: 0, y: 0, path: "M0 0h5" }, { kind: "code", x: 0, y: 0, text: "a", language: "go" }, ...SHAPES.map((shape) => ({ kind: "shape", shape, x: 0, y: 0 }))]);
    const [icon, code, ...shapes] = listItems(doc);
    expect([icon, code]).toMatchObject([{ w: 48, h: 48 }, { w: 420, h: 180, language: "go" }]);
    expect(shapes.map((item) => item.kind === "shape" && item.shape)).toEqual([...SHAPES]);
  });

  it("names each shape and each language once", () => {
    expect([new Set(SHAPES).size, new Set(LANGUAGES).size]).toEqual([SHAPES.length, LANGUAGES.length]);
    expect(SHAPES).toEqual(expect.arrayContaining(["process", "gatewayOnly", "eventTimer", "component", "person", "server", "tape"]));
  });
});
