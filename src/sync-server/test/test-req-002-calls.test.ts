import { addItem, authorMark, deleteItems, generateId, listItems, setPrivate, readSession, updateItems } from "board-model";
import pino from "pino";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { createMemoryMembership } from "../src/membership.ts";
import { createMemoryFollowers, createMemoryNotices, createNoticeWatch } from "../src/notices.ts";

describe("0000164 REQ-002: an object calls a member", () => {
  const setup = async (fill: (doc: Y.Doc) => void = () => undefined) => {
    const [store, members, followers] = [createMemoryNotices(), createMemoryMembership(), createMemoryFollowers()];
    await members.open("b", { userId: "ada", name: "Ada" });
    for (const [id, name] of [["bo", "Bo"], ["cy", "Cy"], ["cy2", "Cy"]] as const) {
      const hash = Buffer.from(id);
      await members.createInvite("b", hash, new Date(Date.now() + 1000));
      await members.acceptInvite("b", hash, { userId: id, name });
    }
    const watch = createNoticeWatch({ store, members, followers, logger: pino({ level: "silent" }) });
    const doc = new Y.Doc();
    fill(doc);
    watch.follow(doc);
    /** Changes the board as a person, and gives what each of the others then has. */
    const act = async (work: () => void, sender: string | undefined = "ada") => {
      doc.transact(work);
      watch.changed("b", doc, sender ? { userId: sender, name: sender === "ada" ? "Ada" : sender } : undefined);
      await watch.idle();
      const of = async (id: string) => (await store.list(id)).map(({ kind, words }) => `${kind}: ${words}`);
      return { bo: await of("bo"), cy: await of("cy"), ada: await of("ada"), cy2: await of("cy2") };
    };
    return { doc, act, store };
  };
  const none = { bo: [], cy: [], ada: [], cy2: [] };

  it("AC-1: a new name in the text gives one notice, and the same name again gives none", async () => {
    const { doc, act, store } = await setup();
    let id = "";
    expect(await act(() => (id = addItem(doc, { kind: "note", x: 0, y: 0, text: "@Bo and @Ada", named: "bo ada stranger" })))).toEqual({ ...none, bo: ["object: @Bo and @Ada"] });
    expect((await store.list("bo"))[0]).toMatchObject({ board: "b", thread: id, message: id, author: "Ada" });
    await store.clear("bo");
    expect(await act(() => updateItems(doc, new Map([[id, { x: 50 }]])))).toEqual(none);
    expect(await act(() => updateItems(doc, new Map([[id, { named: "cy bo" }]])))).toEqual({ ...none, cy: ["object: @Bo and @Ada"] });
  });

  it("AC-1: old objects, the server itself, and an undo of a delete call nobody", async () => {
    const note = { id: "n1", kind: "note", x: 0, y: 0, text: "@Bo", named: "bo" } as const;
    const { doc, act } = await setup((board) => void addItem(board, note));
    expect(await act(() => updateItems(doc, new Map([["n1", { text: "@Bo again" }]])))).toEqual(none);
    await act(() => deleteItems(doc, ["n1"]));
    expect(await act(() => addItem(doc, note))).toEqual(none);
    expect(await act(() => addItem(doc, { ...note, id: "n2" }), "")).toEqual(none);
    expect(await act(() => updateItems(doc, new Map([["n2", { named: "bo cy" }]])))).toEqual({ ...none, cy: ["object: @Bo"] });
  });

  it("AC-1: a deleted object takes its notice along", async () => {
    const { doc, act } = await setup();
    let id = "";
    expect((await act(() => (id = addItem(doc, { kind: "shape", shape: "rect", x: 0, y: 0, w: 100, h: 100, text: "@Bo", named: "bo" })))).bo).toHaveLength(1);
    expect(await act(() => deleteItems(doc, [id]))).toEqual(none);
  });

  it("AC-2: a card reaches the one member with its name", async () => {
    const { doc, act } = await setup();
    let id = "";
    expect(await act(() => (id = addItem(doc, { kind: "card", x: 0, y: 0, w: 200, h: 100, text: "Ship it", person: "Bo" })))).toEqual({ ...none, bo: ["card: Ship it Bo"] });
    expect(await act(() => updateItems(doc, new Map([[id, { person: "Cy" }]])))).toMatchObject({ cy: [], cy2: [] });
    expect(await act(() => updateItems(doc, new Map([[id, { person: "Ada" }]])))).toMatchObject({ ada: [] });
    expect(await act(() => updateItems(doc, new Map([[id, { person: "Ada", named: "bo" }]])), "bo")).toMatchObject({ bo: ["card: Ship it Bo"] });
  });

  it("AC-1: private words wait for the end of the round", async () => {
    const { doc, act } = await setup();
    setPrivate(doc, true);
    const { round } = readSession(doc);
    expect(round).not.toBe("");
    const mark = `${round}_${generateId()}`;
    expect(typeof authorMark).toBe("function");
    expect(await act(() => addItem(doc, { kind: "note", x: 0, y: 0, text: "@Bo secret", named: "bo", by: mark }))).toEqual(none);
    expect(await act(() => addItem(doc, { kind: "note", x: 0, y: 0, text: "Open" }))).toEqual(none);
    expect(listItems(doc)).toHaveLength(2);
    expect(await act(() => setPrivate(doc, false), "cy")).toEqual({ ...none, bo: ["object: @Bo secret"] });
  });
});
