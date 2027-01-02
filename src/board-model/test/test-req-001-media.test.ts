import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { addFacts, addItem, clockOf, cropOf, digestOf, isWebAddress, itemsToJson, joinCrop, lineOf, listFacts, listItems, mediaFromJson, picturesFromJson, picturesOf, siteOf, updateItems, type NewItem } from "../src/index.ts";
import { MAX_ADDRESS, isCrop, isLine } from "../src/media.ts";

const PICTURE = "p".repeat(43);
const box = { x: 0, y: 0, w: 320, h: 120 };
const add = (...items: NewItem[]) => {
  const doc = new Y.Doc();
  return { doc, ids: items.map((item) => addItem(doc, item)) };
};

describe("req-001-media: links, files, and crops on the board", () => {
  it("REQ-001 AC-1: a link holds an address on the web and nothing else", () => {
    expect(["https://example.com", "http://example.com:8080/a?b=c#d", "HTTPS://Example.com/a'b", "https://example.com?x"].map(isWebAddress)).toEqual([true, true, true, true]);
    const bad = ["", "example.com", "ftp://example.com", "javascript:alert(1)", "https://", "https://a b.com", "https://me:secret@example.com", "https://example.com/a b", 'https://example.com/"', "https://example.com/<b>", "https://example.com\\a", " https://example.com", "https://example.com ", "xhttps://example.com", 3, null, `https://example.com/${"a".repeat(MAX_ADDRESS)}`];
    expect(bad.filter(isWebAddress)).toEqual([]);
    const most = "https://a.b/".padEnd(MAX_ADDRESS, "a");
    expect([isWebAddress(most), isWebAddress(`${most}a`)]).toEqual([true, false]);
  });

  it("REQ-001 AC-1: a title is one line", () => {
    expect([isLine("a b", 3), isLine("a b", 2), isLine("a\nb", 9), isLine(3, 9), isLine("", 0)]).toEqual([true, false, false, false, true]);
    expect([lineOf("  a\n\t b\u0000c  ", 20), lineOf("abcdef", 3), lineOf("ab😀", 3), lineOf("ab😀", 4)]).toEqual(["a b c", "abc", "ab", "ab😀"]);
    expect(["https://www.Example.com/a", "http://a.example.com:80", "https://wwwx.example.com?x", "nothing"].map(siteOf)).toEqual(["example.com", "a.example.com", "wwwx.example.com", ""]);
  });

  it("REQ-003 AC-2: a crop lies inside its picture, and the whole picture stores nothing", () => {
    expect(["", "0,0,10000,10000", "9900,9900,100,100", "100,200,300,400"].map(isCrop)).toEqual([true, true, true, true]);
    expect(["9901,0,100,100", "0,9901,100,100", "0,0,99,100", "0,0,100,99", "0,0,100", "0,0,100,100,1", "x0,0,100,100", "0,0,100,100x", "-1,0,100,100", "1.5,0,100,100", "0,0,100000,100", 3, null].filter(isCrop)).toEqual([]);
    expect([cropOf(""), cropOf("rubbish"), cropOf("1000,2000,3000,4000")]).toEqual([{ x: 0, y: 0, w: 1, h: 1 }, { x: 0, y: 0, w: 1, h: 1 }, { x: 0.1, y: 0.2, w: 0.3, h: 0.4 }]);
    expect([
      joinCrop({ x: 0, y: 0, w: 1, h: 1 }), joinCrop({ x: 0.5, y: -1, w: 2, h: 0.5 }), joinCrop({ x: 0.9, y: 0.9, w: 0.5, h: 0.5 }), joinCrop({ x: -1, y: 0.25, w: 0, h: 0 }), joinCrop({ x: 0.25, y: 0, w: 0.5, h: 1 }), joinCrop({ x: 0.00016, y: 0, w: 0.5, h: 0.5 }),
    ]).toEqual(["", "0,0,10000,5000", "5000,5000,5000,5000", "0,2500,100,100", "2500,0,5000,10000", "2,0,5000,5000"]);
  });

  it("REQ-002 AC-1: a length reads as on a clock", () => {
    expect([0, 5, 59.6, 65, 3599, 3600, 3723].map(clockOf)).toEqual(["0:00", "0:05", "1:00", "1:05", "59:59", "1:00:00", "1:02:03"]);
  });

  it("REQ-001 AC-1, REQ-002 AC-1, REQ-003 AC-3: the board keeps each kind, and drops what no page can draw", () => {
    const { doc, ids } = add(
      { kind: "web", url: "https://example.com", title: "A page", about: "Words", site: "Example", cover: PICTURE, ...box },
      { kind: "media", file: "f".repeat(43), type: "sound", name: "talk.mp3", seconds: 65, ...box },
      { kind: "image", picture: PICTURE, crop: "0,0,5000,5000", corners: "circle", ...box },
      { kind: "image", picture: PICTURE, ...box },
    );
    expect(listItems(doc)).toMatchObject([{ kind: "web", title: "A page", cover: PICTURE }, { kind: "media", type: "sound", seconds: 65, cover: "" }, { crop: "0,0,5000,5000", corners: "circle" }, { crop: "", corners: "square" }]);
    expect(listItems(doc).flatMap(picturesOf)).toEqual([PICTURE, PICTURE, PICTURE]);
    expect([{}, { kind: "image", picture: 3 }, { kind: "note", picture: PICTURE }, { kind: "media", cover: "" }].flatMap(picturesOf)).toEqual([]);
    for (const patch of [{ url: "javascript:alert(1)" }, { title: "a\nb" }, { about: "x".repeat(501) }, { cover: "short" }]) expect(() => updateItems(doc, new Map([[ids[0]!, patch]]))).toThrow("is not valid");
    for (const patch of [{ file: "" }, { type: "film" }, { seconds: 86_401 }, { name: "x".repeat(201) }]) expect(() => updateItems(doc, new Map([[ids[1]!, patch]]))).toThrow("is not valid");
    expect(digestOf(doc).words.split("\n")).toEqual(["A page Words https://example.com", "talk.mp3"]);
    expect(digestOf(doc).sketch.marks).toHaveLength(4);
  });

  it("REQ-001 AC-1, REQ-002 AC-4: an agent adds a link, and only reads a media file", () => {
    const { doc } = add({ kind: "media", file: "f".repeat(43), name: "talk.mp3", ...box });
    addFacts(doc, [{ kind: "web", url: "https://example.com", x: 0, y: 200 }]);
    expect(listFacts(doc)).toMatchObject([{ kind: "media", name: "talk.mp3" }, { kind: "web", url: "https://example.com", w: 320, h: 120 }]);
    expect(() => addFacts(doc, [{ kind: "media", file: "f".repeat(43), x: 0, y: 0, w: 10, h: 10 }])).toThrow("kind is not valid");
    expect(() => addFacts(doc, [{ kind: "web", x: 0, y: 0 }])).toThrow("url is not valid");
  });
});

describe("0000169 REQ-002: a board file carries videos and sounds", () => {
  it("AC-1: gives back the files of a known kind, and no others", () => {
    const id = "m".repeat(43);
    const json = itemsToJson([], {}, { [id]: "data:video/webm;base64,AAAA", short: "data:audio/wav;base64,AAAA", ["n".repeat(43)]: "data:text/html;base64,AAAA", ["o".repeat(43)]: "data:audio/mpeg;base64,BBB=" });
    expect([...mediaFromJson(json)]).toEqual([[id, "data:video/webm;base64,AAAA"], ["o".repeat(43), "data:audio/mpeg;base64,BBB="]]);
    expect([...picturesFromJson(json)]).toEqual([]);
    expect(itemsToJson([])).not.toContain("media");
    for (const other of ["no", "null", '{"media":3}', '{"media":null}']) expect(mediaFromJson(other).size).toBe(0);
  });
});
