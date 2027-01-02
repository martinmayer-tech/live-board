import { addMedia, mediaFiles } from "./add-media.ts";
import type { BoardEditor } from "./board-editor.ts";
import type { BoardPictures } from "./board-pictures.ts";
import type { Point } from "./camera.ts";
import { MAX_CSV_TEXT, MAX_DOC_TEXT, readCsv } from "board-model";
import { diagramFiles, readDiagramFile } from "./diagram-files.ts";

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

/** The files of Markdown or plain text among some files. */
export const docFiles = (files: Iterable<File>): File[] => [...files].filter(({ name, type }) => /\.(md|markdown|txt)$/i.test(name) || type === "text/markdown");

/** The files of rows among some files. */
export const rowFiles = (files: Iterable<File>): File[] => [...files].filter(({ name, type }) => /\.(csv|tsv)$/i.test(name) || type === "text/csv");

export const pdfFiles = (files: Iterable<File>): File[] => [...files].filter(({ name, type }) => type === "application/pdf" || /\.pdf$/i.test(name));

/** Every file among some files that the board can take. */
export const knownFiles = (files: Iterable<File>): File[] => {
  const all = [...files];
  return [...new Set([...pictureFiles(all), ...docFiles(all), ...rowFiles(all), ...diagramFiles(all), ...mediaFiles(all), ...pdfFiles(all)])];
};

/** Puts files of every known kind on the board. A notice says what the page can't read, and that a document past the limit loses its end. */
export async function addFiles(files: readonly File[], pictures: Pick<BoardPictures, "add" | "tell" | "media">, editor: Pick<BoardEditor, "insertPicture" | "insertDoc" | "insertTemplate" | "showRows" | "showPdf" | "insertMedia">, at?: Point): Promise<void> {
  let shift = 0;
  for (const file of docFiles(files)) {
    const text = (await file.text()).replace(/^\ufeff/, "");
    editor.insertDoc(text, shift, at);
    if (text.length > MAX_DOC_TEXT) pictures.tell(`${file.name} is too long for one document, so its end is missing.`);
    shift += STEP;
  }
  // One window asks about one file, so the others wait for another drop.
  const [sheet] = rowFiles(files);
  if (sheet) {
    const rows = sheet.size > MAX_CSV_TEXT ? [] : readCsv(await sheet.text());
    if (rows.length) editor.showRows({ name: sheet.name, rows });
    else pictures.tell(`${sheet.name} didn't open: ${sheet.size > MAX_CSV_TEXT ? "it is over 5 MB" : "it holds no rows"}.`);
  }
  const [pdf] = pdfFiles(files);
  if (pdf) editor.showPdf(pdf);
  const diagrams = diagramFiles(files);
  for (const file of diagrams) {
    const read = await readDiagramFile(file);
    if ("problem" in read) pictures.tell(`${file.name} didn't open: ${read.problem}.`);
    else editor.insertTemplate(read.items, at);
  }
  await addPictures(pictureFiles(files).filter((file) => !diagrams.includes(file)), pictures, editor, at);
  let moved = 0;
  for (const file of mediaFiles(files)) if (await addMedia(file, pictures, editor, moved, at)) moved += STEP;
}

/** Takes the pictures, documents, and diagrams that a person drops on the board. Returns a remover. */
export function watchDrops(host: HTMLElement, onDrop: (files: File[], e: MouseEvent) => void): () => void {
  const stop = new AbortController();
  // Without this, the browser leaves the board and opens the file.
  host.addEventListener("dragover", (e) => e.preventDefault(), { signal: stop.signal });
  host.addEventListener(
    "drop",
    (e) => {
      e.preventDefault();
      const files = knownFiles(e.dataTransfer?.files ?? []);
      if (files.length) onDrop(files, e);
    },
    { signal: stop.signal },
  );
  return () => stop.abort();
}
