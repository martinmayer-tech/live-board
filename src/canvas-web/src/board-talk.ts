import { visibleWords, type Reaction, type Stamp } from "board-model";
import { Store } from "./board-state.ts";
import { RAISED_HAND } from "./high-five.ts";

/** How long others see the words of a person, and how long a reaction stays in the presence (ADR-0132). */
export const WORDS_MS = 8000;
export const REACTION_MS = 2500;

/** The emoji of the bar, with their names for people who can't see them. */
export const REACTIONS: readonly (readonly [stamp: Stamp, name: string])[] = [
  ["👍", "Thumbs up"], ["❤️", "Heart"], ["🎉", "Party"], ["😂", "Laugh"], ["😮", "Wow"], ["👀", "Looking"], ["🙏", "Thanks"], ["❓", "Question"], [RAISED_HAND, "Raise a hand"],
];

export interface TalkView {
  /** What others read beside the pointer of this person, or `""`. */
  words: string;
  reaction: Reaction | null;
}

/** The words and the reactions of this person. They reach only those who are here, and nothing stores them. */
export class BoardTalk {
  readonly state = new Store<TalkView>({ words: "", reaction: null });
  private count = 0;
  private wordsTimer: ReturnType<typeof setTimeout> | undefined;
  private reactionTimer: ReturnType<typeof setTimeout> | undefined;

  say(text: string): void {
    const words = visibleWords(text);
    if (!words) return;
    clearTimeout(this.wordsTimer);
    this.wordsTimer = setTimeout(() => this.state.set({ words: "" }), WORDS_MS);
    this.state.set({ words });
  }

  react(stamp: Stamp): void {
    clearTimeout(this.reactionTimer);
    this.reactionTimer = setTimeout(() => this.state.set({ reaction: null }), REACTION_MS);
    this.state.set({ reaction: { stamp, at: ++this.count } });
  }

  destroy(): void {
    clearTimeout(this.wordsTimer);
    clearTimeout(this.reactionTimer);
  }
}
