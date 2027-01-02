import { MAX_DOC_TEXT, liveTextOf } from "board-model";
import type * as Y from "yjs";

/** A pause this long ends a step of undo, and so does a new line. */
const PAUSE_MS = 600;

/** One change of a text, as both the editor and Yjs count places. */
export interface TextChange {
  from: number;
  /** How many letters go. */
  gone: number;
  letters: string;
}

/**
 * The live text of one document for its wide view (ADR-0149). Each key reaches the others at once, and undo takes back
 * only what this person wrote since the view opened.
 */
export class DocSource {
  private readonly start: number;
  private undone = 0;
  private last = 0;
  private own = false;

  private constructor(private readonly text: Y.Text, private readonly undoer: Y.UndoManager, private readonly now: () => number) {
    undoer.stopCapturing();
    this.start = undoer.undoStack.length;
  }

  static open(doc: Y.Doc, id: string, undoer: Y.UndoManager, now: () => number = Date.now): DocSource | undefined {
    const text = liveTextOf(doc, id);
    return text && new DocSource(text, undoer, now);
  }

  get value(): string {
    return this.text.toJSON();
  }

  /** The most letters that the text may hold. One that is longer already may stay so. */
  get most(): number {
    return Math.max(MAX_DOC_TEXT, this.text.length);
  }

  /** Writes changes whose places count from the text before any of them, in order. */
  write(changes: readonly TextChange[]): void {
    const now = this.now();
    if (now - this.last > PAUSE_MS || changes.some(({ letters }) => letters.includes("\n"))) this.undoer.stopCapturing();
    this.last = now;
    this.undone = 0;
    let moved = 0;
    this.own = true;
    try {
      this.text.doc?.transact(() => {
        for (const { from, gone, letters } of changes) {
          if (gone) this.text.delete(from + moved, gone);
          if (letters) this.text.insert(from + moved, letters);
          moved += letters.length - gone;
        }
      });
    } finally {
      this.own = false;
    }
  }

  /** Begins a step of undo, for the work of a button. */
  cut(): void {
    this.undoer.stopCapturing();
  }

  undo(): void {
    if (this.undoer.undoStack.length <= this.start) return;
    this.undoer.undo();
    this.undone++;
    this.last = 0;
  }

  redo(): void {
    if (this.undone === 0) return;
    this.undone--;
    this.undoer.redo();
  }

  /** Runs for each change that the editor didn't write itself, such as one of another person. Returns a remover. */
  watch(onChange: (changes: TextChange[]) => void): () => void {
    const run = (event: Y.YTextEvent) => {
      if (this.own) return;
      const changes: TextChange[] = [];
      let at = 0;
      for (const { retain = 0, insert, delete: gone = 0 } of event.changes.delta) {
        at += retain;
        if (insert === undefined && gone === 0) continue;
        // Anything but letters takes one place.
        changes.push({ from: at, gone, letters: typeof insert === "string" ? insert : insert === undefined ? "" : "\ufffc" });
        at += gone;
      }
      onChange(changes);
    };
    this.text.observe(run);
    return () => this.text.unobserve(run);
  }
}
