import { beforeEach, describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  COMMENTS_ROOT, MAX_COMMENT_LENGTH, addItem, deleteItems, deleteMessage, deleteThread, listItems, listThreads, placeOf, rebuildBoard, reply, resolveThread, startThread,
} from "../src/index.ts";

const ada = { id: "u1", name: "Ada" };
const alan = { id: "u2", name: "Alan" };
let doc: Y.Doc;
const root = () => doc.getMap<Y.Map<unknown>>(COMMENTS_ROOT);
const start = (text = "Why?", at = 100, on = "") => startThread(doc, { x: 5, y: 6, on }, ada, text, at);
const only = () => listThreads(doc)[0]!;

beforeEach(() => {
  doc = new Y.Doc();
});

describe("comment threads (ADR-0119)", () => {
  it("starts, answers, resolves, and opens again on an answer", () => {
    const id = start("  Why? \n");
    expect(only()).toMatchObject({ id, x: 5, y: 6, on: "", resolved: false, messages: [{ author: ada, text: "Why?", at: 100 }] });
    expect(reply(doc, id, alan, "Because", 200)).toBe(true);
    expect(only().messages.map(({ author, text }) => [author.name, text])).toEqual([["Ada", "Why?"], ["Alan", "Because"]]);
    resolveThread(doc, id, true);
    expect(only().resolved).toBe(true);
    resolveThread(doc, id, false);
    expect(only().resolved).toBe(false);
    resolveThread(doc, id, true);
    reply(doc, id, ada, "One more thing", 300);
    expect([only().resolved, root().get(id)!.has("resolved")]).toEqual([false, false]);
  });

  it("takes no empty text, and cuts a long one", () => {
    expect([start(" \n"), listThreads(doc)]).toEqual(["", []]);
    const id = start("x".repeat(MAX_COMMENT_LENGTH + 5));
    expect(only().messages[0]!.text).toHaveLength(MAX_COMMENT_LENGTH);
    expect([reply(doc, id, ada, " ", 1), reply(doc, "gone", ada, "x", 1)]).toEqual([false, false]);
    resolveThread(doc, "gone", true);
    deleteMessage(doc, "gone", "x");
    expect(listThreads(doc)).toHaveLength(1);
  });

  it("lists the oldest first", () => {
    start("b", 200);
    start("a", 100);
    expect(listThreads(doc).map(({ messages }) => messages[0]!.text)).toEqual(["a", "b"]);
  });

  it("removes a message, and the thread with its last one", () => {
    const id = start();
    reply(doc, id, alan, "Because", 200);
    deleteMessage(doc, id, "nothing");
    deleteMessage(doc, id, only().messages[0]!.id);
    expect(only().messages.map(({ text }) => text)).toEqual(["Because"]);
    deleteMessage(doc, id, only().messages[0]!.id);
    expect([listThreads(doc), root().size]).toEqual([[], 0]);
    deleteThread(doc, start());
    expect(root().size).toBe(0);
  });

  it("merges two answers written at once", () => {
    const id = start();
    const other = new Y.Doc();
    Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
    reply(doc, id, ada, "one", 200);
    reply(other, id, alan, "two", 200);
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(other));
    expect(only().messages.map(({ text }) => text).sort()).toEqual(["Why?", "one", "two"]);
  });

  it("follows its object, and rests where it was when the object goes", () => {
    addItem(doc, { kind: "note", id: "n", x: 100, y: 200, text: "" });
    start("On a note", 1, "n");
    start("On the board", 2);
    const items = new Map(listItems(doc).map((item) => [item.id, item]));
    expect(listThreads(doc).map((thread) => placeOf(thread, items))).toEqual([{ x: 105, y: 206 }, { x: 5, y: 6 }]);
    expect(placeOf(only(), new Map())).toBeUndefined();
    deleteItems(doc, ["n"]);
    expect(listThreads(doc).map(({ x, y, on }) => [x, y, on])).toEqual([[105, 206, ""], [5, 6, ""]]);
  });

  it("skips what no page can show", () => {
    const good = { id: "m", author: ada, text: "x", at: 1 };
    const put = (id: string, fields: object, messages: unknown = Y.Array.from([good])) => root().set(id, new Y.Map<unknown>(Object.entries({ x: 0, y: 0, on: "", messages, ...fields })));
    put("bad id", {});
    put("a", { x: "0" });
    put("b", { y: 2e9 });
    put("c", {}, "text");
    put("d", {}, new Y.Array());
    const bad = [null, 5, { ...good, id: "a b" }, { ...good, id: 1 }, { ...good, author: null }, { ...good, author: { id: 1, name: "x" } }, { ...good, author: { id: "x".repeat(129), name: "x" } }, { ...good, author: { id: "x" } }, { ...good, text: 5 }, { ...good, at: -1 }, { ...good, at: "1" }, { ...good, at: 1e17 }];
    put("e", {}, Y.Array.from(bad));
    doc.getMap(COMMENTS_ROOT).set("f", 5);
    expect(listThreads(doc)).toEqual([]);
    put("g", { on: "a b", resolved: 1 }, Y.Array.from([...bad, good]));
    expect(listThreads(doc)).toEqual([{ id: "g", x: 0, y: 0, on: "", resolved: false, messages: [good] }]);
    deleteMessage(doc, "g", "m");
    expect(listThreads(doc)).toEqual([]);
  });

  it("survives a history reset", () => {
    const id = start("Why?", 100);
    reply(doc, id, alan, "Because", 200);
    resolveThread(doc, id, true);
    start("Open", 300);
    expect(listThreads(rebuildBoard(doc))).toEqual(listThreads(doc));
  });
});
