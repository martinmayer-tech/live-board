import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { COMMENTS_ROOT, MAX_MENTIONS, listThreads, reply, startThread } from "../src/index.ts";
import { copyComments } from "../src/comments.ts";

const PIN = { x: 0, y: 0, on: "" };
const ADA = { id: "ada", name: "Ada" };
const BO = { id: "bo", name: "Bo" };

describe("0000153 REQ-001: a message names people (ADR-0137)", () => {
  it("AC-1: keeps whom it names, and copies them with the board", () => {
    const [doc, copy] = [new Y.Doc(), new Y.Doc()];
    const id = startThread(doc, PIN, ADA, "@Bo look", 1, [BO]);
    reply(doc, id, BO, "yes", 2);
    reply(doc, id, ADA, "@Bo and more", 3, Array.from({ length: 12 }, () => BO));
    copyComments(doc, copy);
    for (const each of [doc, copy]) {
      const messages = listThreads(each)[0]?.messages ?? [];
      expect(messages.map(({ to }) => to?.length)).toEqual([1, undefined, MAX_MENTIONS]);
      expect(messages[0]?.to).toEqual([BO]);
      expect(messages[1]).not.toHaveProperty("to");
    }
  });

  it("AC-1: leaves out what isn't a person, and keeps the message", () => {
    const doc = new Y.Doc();
    const thread = new Y.Map<unknown>();
    doc.getMap(COMMENTS_ROOT).set("t", thread);
    for (const [field, value] of Object.entries({ x: 0, y: 0 })) thread.set(field, value);
    const say = (id: string, to: unknown) => ({ id, author: ADA, text: id, at: 1, to });
    thread.set("messages", Y.Array.from([say("a", "bo"), say("b", [null, 7, { id: "bo" }, { id: "x".repeat(300), name: "X" }]), say("c", [{ id: "bo", name: "B\u202eo", more: 1 }]), { ...say("d", []), author: null }]));
    expect(listThreads(doc)[0]?.messages.map(({ id, to }) => [id, to])).toEqual([["a", undefined], ["b", undefined], ["c", [BO]]]);
  });
});
