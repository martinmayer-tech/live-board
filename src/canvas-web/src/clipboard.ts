import { docFiles, pictureFiles } from "./add-pictures.ts";
import type { BoardEditor } from "./board-editor.ts";

type Clipboard = Pick<BoardEditor, "copy" | "pasteFrom" | "deleteSelected">;

/** True while the keyboard is in a text field, which copies and pastes for itself. */
function inField(target: EventTarget | null): boolean {
  const { tagName, closest } = (target ?? {}) as Partial<Element>;
  // A window over the board, such as a document, keeps its own words too.
  return tagName === "INPUT" || tagName === "TEXTAREA" || Boolean(closest?.call(target, "dialog"));
}

/** Connects copy, cut, and paste of the page to the board. Returns a remover. */
export function watchClipboard(page: Pick<Document, "addEventListener" | "removeEventListener">, editor: Clipboard, onPictures: (files: File[]) => void = () => {}): () => void {
  const listen = (run: (data: DataTransfer) => boolean) => (e: ClipboardEvent) => {
    if (inField(e.target) || !e.clipboardData) return;
    if (run(e.clipboardData)) e.preventDefault();
  };
  const listeners = {
    copy: listen((data) => editor.copy(data)),
    cut: listen((data) => {
      const copied = editor.copy(data);
      if (copied) editor.deleteSelected();
      return copied;
    }),
    paste: listen((data) => {
      // A spreadsheet copies its text and a picture of it, and there the text is worth more.
      const files = data.getData("text/plain").trim() ? [] : [...pictureFiles(data.files), ...docFiles(data.files)];
      if (files.length === 0) return editor.pasteFrom(data);
      onPictures(files);
      return true;
    }),
  };
  const names = ["copy", "cut", "paste"] as const;
  for (const name of names) page.addEventListener(name, listeners[name]);
  return () => {
    for (const name of names) page.removeEventListener(name, listeners[name]);
  };
}
