import { GlobalWorkerOptions, getDocument, version, type PDFDocumentProxy } from "pdfjs-dist/legacy/build/pdf.mjs";
import { MAX_SIDE } from "./board-pictures.ts";

/** An open PDF file, which draws one page at a time (ADR-0153). */
export interface PdfBook {
  pages: number;
  /** Draws a page whose longest side has so many pixels. */
  draw(page: number, side?: number): Promise<Blob | null>;
  close(): void;
}

/** The build puts the files of the reader here, under a new name for each version. */
const FILES = `/assets/pdf-${version}/`;
/** A page for a board is sharp at this size, and stays far under the limit of a picture. */
const PAGE_SIDE = Math.min(2000, MAX_SIDE);

/** Opens a PDF file in the browser. The file goes nowhere. */
export async function openPdf(file: Blob): Promise<PdfBook | "locked" | "broken"> {
  GlobalWorkerOptions.workerSrc = `${FILES}pdf.worker.js`;
  const task = getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    cMapUrl: `${FILES}cmaps/`, cMapPacked: true, standardFontDataUrl: `${FILES}standard_fonts/`, iccUrl: `${FILES}iccs/`, wasmUrl: `${FILES}wasm/`,
    // The policy of the page allows no WebAssembly, and the reader brings plain code for the same work.
    useWasm: false,
  });
  // A prompt would ask for the password over and over.
  let locked = false;
  task.onPassword = () => {
    locked = true;
    void task.destroy();
  };
  let book: PDFDocumentProxy;
  try {
    book = await task.promise;
  } catch {
    return locked ? "locked" : "broken";
  }
  return {
    pages: book.numPages,
    async draw(number, side = PAGE_SIDE) {
      const page = await book.getPage(number);
      try {
        const own = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: side / Math.max(own.width, own.height) });
        const canvas = Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(viewport.width)), height: Math.max(1, Math.round(viewport.height)) });
        await page.render({ canvas, viewport, background: "#ffffff" }).promise;
        return await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", 0.92));
      } finally {
        page.cleanup();
      }
    },
    close: () => void task.destroy(),
  };
}
