import { createNote } from "board-model";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { createBoardFeed, MAX_STREAMS_PER_OWNER, MAX_STREAMS_PER_TOKEN, MAX_UNREAD_BYTES, STREAM_INTERVAL_MS } from "../src/board-events.ts";
import { startAgentHarness, type AgentHarness } from "./agent-harness.ts";
import { openStream, type StreamClient } from "./stream-client.ts";

class FakeSocket {
  bufferedAmount = 0;
  readonly sent: string[] = [];
  send(data: string): void {
    this.sent.push(data);
  }
}

describe("req-003-shared-feed: one message per board and window", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const setup = () => {
    const doc = new Y.Doc();
    const build = vi.fn((from: Y.Doc) => String(from.getMap("notes").size));
    const feed = createBoardFeed(doc, build);
    const add = () => createNote(doc, { x: 0, y: 0, text: "a" });
    return { doc, build, feed, add };
  };

  it("AC-1: every stream gets one message that the server builds once", () => {
    const { build, feed, add } = setup();
    const sockets = Array.from({ length: 10 }, () => new FakeSocket());
    for (const socket of sockets) feed.join(socket);
    expect(build).toHaveBeenCalledTimes(1);
    add();
    add();
    vi.advanceTimersByTime(STREAM_INTERVAL_MS);
    expect(build).toHaveBeenCalledTimes(2);
    for (const socket of sockets) expect(socket.sent).toHaveLength(2);
  });

  it("AC-1: a stream that joins between a change and the message gets the new list, and so do the others", () => {
    const { build, feed, add } = setup();
    const [first, late] = [new FakeSocket(), new FakeSocket()];
    feed.join(first);
    add();
    vi.advanceTimersByTime(STREAM_INTERVAL_MS);
    add();
    feed.join(late);
    vi.advanceTimersByTime(STREAM_INTERVAL_MS);
    expect(build).toHaveBeenCalledTimes(3);
    expect(late.sent).toHaveLength(1);
    expect(first.sent.at(-1)).toBe(late.sent[0]);
  });

  it("AC-2: a slow reader misses lists, and gets the latest one when it has caught up", () => {
    const { feed, add } = setup();
    const [slow, quick] = [new FakeSocket(), new FakeSocket()];
    feed.join(slow);
    feed.join(quick);
    slow.bufferedAmount = MAX_UNREAD_BYTES + 1;
    for (let i = 0; i < 3; i++) {
      add();
      vi.advanceTimersByTime(STREAM_INTERVAL_MS);
    }
    expect(slow.sent).toHaveLength(1);
    expect(quick.sent).toHaveLength(4);
    slow.bufferedAmount = MAX_UNREAD_BYTES;
    vi.advanceTimersByTime(STREAM_INTERVAL_MS);
    expect(slow.sent).toHaveLength(2);
    expect(slow.sent[1]).toBe(quick.sent[3]);
    vi.advanceTimersByTime(STREAM_INTERVAL_MS * 5);
    expect(quick.sent).toHaveLength(4);
  });

  it("AC-1: the feed stops with its last stream, and a later one starts it with a new list", () => {
    const { build, feed, add } = setup();
    const [first, second] = [new FakeSocket(), new FakeSocket()];
    feed.join(first);
    feed.join(second);
    expect(feed.leave(first)).toBe(false);
    add();
    expect(feed.leave(second)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    add();
    expect(vi.getTimerCount()).toBe(0);
    const third = new FakeSocket();
    feed.join(third);
    expect(build).toHaveBeenCalledTimes(2);
    expect(third.sent).toHaveLength(1);
  });
});

describe("req-003-shared-feed: the streams of one person", () => {
  let harness: AgentHarness | undefined;
  const streams: StreamClient[] = [];
  afterEach(async () => {
    for (const stream of streams.splice(0)) stream.socket.terminate();
    await harness?.close();
  });

  it("AC-3: all tokens of a person share a cap, a closed stream frees a place, and others keep theirs", async () => {
    harness = await startAgentHarness();
    const h = harness;
    const open = async (token: string) => {
      const stream = openStream(h, token);
      streams.push(stream);
      await stream.opened;
      return stream;
    };
    const ada = await h.issuer.token("ada");
    const tokens: string[] = [];
    for (let i = 0; i <= MAX_STREAMS_PER_OWNER / MAX_STREAMS_PER_TOKEN; i++) tokens.push((await h.issue(ada, "read")).token);
    const spare = tokens.pop() ?? "";
    for (const token of tokens) for (let i = 0; i < MAX_STREAMS_PER_TOKEN; i++) await open(token);
    await expect(open(spare)).rejects.toThrow('429 {"error":"too-many-streams"}');
    await open((await h.issue(await h.issuer.token("bo"), "read")).token);
    streams[0]?.socket.close();
    await streams[0]?.closed;
    await vi.waitFor(() => open(spare), 5000);
  });
});
