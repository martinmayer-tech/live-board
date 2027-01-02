import type * as Y from "yjs";
import { listItems, listThreads, readItem } from "board-model";
import { pinned, type BoardComments } from "./board-comments.ts";
import type { BoardEditor } from "./board-editor.ts";

interface Seeking {
  doc: Y.Doc;
  editor: Pick<BoardEditor, "shown" | "show" | "lookAt">;
  comments: BoardComments;
  /** The connection, which says when the whole board is here. */
  provider: { isSynced: boolean; on(event: "synced", run: () => void): void; off(event: "synced", run: () => void): void };
  onLost: () => void;
}

/** Shows the object or the comment that a link names, once the board holds it (ADR-0148). Returns a function that gives up. */
export function seekPlace(id: string, { doc, editor, comments, provider, onLost }: Seeking): () => void {
  const stops: (() => void)[] = [];
  const stop = () => stops.splice(0).forEach((each) => each());
  const look = () => {
    if (editor.shown.get().items.some((item) => item.id === id)) {
      stop();
      comments.readCall(id);
      return editor.show(id);
    }
    const thread = comments.state.get().threads.find((each) => each.id === id);
    if (!thread) return;
    stop();
    const at = pinned([thread], listItems(doc), true, "")[0]?.at;
    if (at) editor.lookAt(at);
    comments.open(id);
  };
  const check = () => {
    if (readItem(doc, id) || listThreads(doc).some((thread) => thread.id === id)) return;
    stop();
    onLost();
  };
  stops.push(editor.shown.subscribe(look), comments.state.subscribe(look));
  provider.on("synced", check);
  stops.push(() => provider.off("synced", check));
  look();
  if (stops.length && provider.isSynced) check();
  return stop;
}
