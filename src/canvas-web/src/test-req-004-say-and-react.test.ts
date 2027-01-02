import { isEmoji } from "board-model";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BoardTalk, REACTION_MS, REACTIONS, WORDS_MS } from "./board-talk.ts";
import { createHarness, type Harness } from "./editor-harness.ts";
import { mount } from "./hook-runtime.ts";
vi.mock("react", async (original) => ({ ...(await original<object>()), ...(await import("./hook-runtime.ts")).fakeReact }));
const { TalkBar } = await import("./TalkBar.tsx");

let h: Harness;
let talk: BoardTalk;
beforeEach(() => {
  vi.useFakeTimers();
  h = createHarness();
  talk = new BoardTalk();
});
afterEach(() => vi.useRealTimers());

describe("req-004-say-and-react: what others get", () => {
  it("AC-1: words last some seconds, and new words start the time again", () => {
    talk.say("  hello\u202e there ");
    expect(talk.state.get().words).toBe("hello there");
    vi.advanceTimersByTime(WORDS_MS - 1);
    talk.say("more");
    vi.advanceTimersByTime(WORDS_MS - 1);
    expect(talk.state.get().words).toBe("more");
    vi.advanceTimersByTime(1);
    expect(talk.state.get().words).toBe("");
    talk.say(" \u200b ");
    expect(talk.state.get().words).toBe("");
  });

  it("AC-2: the same emoji twice counts twice, and goes after its time", () => {
    talk.react("🎉");
    expect(talk.state.get().reaction).toEqual({ stamp: "🎉", at: 1 });
    vi.advanceTimersByTime(REACTION_MS - 1);
    talk.react("🎉");
    vi.advanceTimersByTime(REACTION_MS - 1);
    expect(talk.state.get().reaction).toEqual({ stamp: "🎉", at: 2 });
    vi.advanceTimersByTime(1);
    expect(talk.state.get().reaction).toBeNull();
  });

  it("nothing waits after the board closed", () => {
    talk.say("a");
    talk.react("👍");
    talk.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("req-004-say-and-react: the bar", () => {
  const start = () => mount(createElement(TalkBar, { editor: h.editor, talk }));
  const call = (props: Record<string, unknown> | undefined, handler: string, event: object) => (props?.[handler] as (e: unknown) => void)(event);
  const key = (name: string, isComposing = false) => ({ key: name, nativeEvent: { isComposing }, preventDefault: () => {} });

  it("AC-3: the slash key opens it, Enter sends the words, and Escape closes it", () => {
    const view = start();
    expect(view.has("talk-bar")).toBe(false);
    expect(h.key("/")).toBe(true);
    const field = () => view.named("talk-words");
    expect(view.named("talk-send")?.["disabled"]).toBe(true);
    call(field(), "onChange", { target: { value: "over here" } });
    call(field(), "onKeyDown", key("Enter", true));
    call(field(), "onKeyDown", key("a"));
    expect(talk.state.get().words).toBe("");
    call(field(), "onKeyDown", key("Enter"));
    expect(talk.state.get().words).toBe("over here");
    expect(field()?.["value"]).toBe("");
    expect(view.text()).toContain("Others read: over here");
    call(field(), "onChange", { target: { value: "again" } });
    view.click("talk-send");
    expect(talk.state.get().words).toBe("again");
    call(view.named("talk-bar"), "onKeyDown", key("a"));
    expect(view.has("talk-bar")).toBe(true);
    call(view.named("talk-bar"), "onKeyDown", key("Escape"));
    expect(view.has("talk-bar")).toBe(false);
  });

  it("AC-2 and AC-3: every emoji has a name, and a viewer sends one too", () => {
    h.editor.setReadOnly(true);
    h.editor.showPanel("talk");
    const view = start();
    for (const [stamp, name] of REACTIONS) {
      expect(isEmoji(stamp)).toBe(true);
      view.click(name);
      expect(talk.state.get().reaction?.stamp).toBe(stamp);
    }
  });
});
