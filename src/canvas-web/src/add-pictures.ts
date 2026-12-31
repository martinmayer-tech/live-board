import type { BoardEditor } from "./board-editor.ts";
import type { BoardPictures } from "./board-pictures.ts";
import type { Point } from "./camera.ts";

const STEP = 24;

/** The pictures among some files. */
export const pictureFiles = (files: Iterable<File>): File[] => [...files].filter((file) => file.type.startsWith("image/"));

/** Puts pictures on the board, one after the other. Without a place, they go in the middle of the view. */
export async function addPictures(files: readonly File[], pictures: Pick<BoardPictures, "add">, editor: Pick<BoardEditor, "insertPicture">, at?: Point): Promise<void> {
  let shift = 0;
  for (const file of files) {
    const added = await pictures.add(file);
    if (!added) continue;
    editor.insertPicture(added, shift, at);
    shift += STEP;
  }
}

/** Takes the pictures that a person drops on the board. Returns a remover. */
export function watchDrops(host: HTMLElement, onDrop: (files: File[], e: MouseEvent) => void): () => void {
  const stop = new AbortController();
  // Without this, the browser leaves the board and opens the file.
  host.addEventListener("dragover", (e) => e.preventDefault(), { signal: stop.signal });
  host.addEventListener(
    "drop",
    (e) => {
      e.preventDefault();
      const files = pictureFiles(e.dataTransfer?.files ?? []);
      if (files.length) onDrop(files, e);
    },
    { signal: stop.signal },
  );
  return () => stop.abort();
}
