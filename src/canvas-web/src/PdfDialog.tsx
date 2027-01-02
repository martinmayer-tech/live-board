import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { BoardEditor } from "./board-editor.ts";
import type { BoardPictures } from "./board-pictures.ts";
import { Icon } from "./Icon.tsx";
import { MAX_PAGES, pagesOf, rangeOf } from "./page-range.ts";
import type { PdfBook } from "./pdf-pages.ts";

const SMALL_SIDE = 220;
/** The pages that show as small pictures. */
const SHOWN = 60;
const PROBLEMS = { locked: "This file needs a password. Save a copy without one, and add that.", broken: "The page can't read this file. It may hold no PDF.", load: "The PDF reader didn't load. Check the connection, and try again." };

/** Asks which pages of a PDF file go on the board (ADR-0153). */
export function PdfDialog({ editor, pictures }: { editor: BoardEditor; pictures: BoardPictures }) {
  const { pdf } = useSyncExternalStore(editor.state.subscribe, editor.state.get);
  return pdf ? <Pages key={`${pdf.name} ${pdf.lastModified}`} file={pdf} editor={editor} pictures={pictures} /> : null;
}

function Pages({ file, editor, pictures }: { file: File; editor: BoardEditor; pictures: BoardPictures }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const open = useRef(true);
  const [book, setBook] = useState<PdfBook | null>(null);
  const [problem, setProblem] = useState("");
  const [range, setRange] = useState("");
  const [small, setSmall] = useState<Readonly<Record<number, string>>>({});
  const [done, setDone] = useState<number | null>(null);
  useEffect(() => dialog.current?.showModal(), []);
  useEffect(() => {
    open.current = true;
    let found: PdfBook | undefined;
    const addresses: string[] = [];
    const read = async () => {
      const { openPdf } = await import("./pdf-pages.ts");
      const answer = await openPdf(file);
      if (typeof answer === "string") return setProblem(PROBLEMS[answer]);
      found = answer;
      if (!open.current) return answer.close();
      setBook(answer);
      setRange(rangeOf(Array.from({ length: Math.min(answer.pages, MAX_PAGES) }, (_, i) => i + 1)));
      for (let page = 1; open.current && page <= Math.min(SHOWN, answer.pages); page++) {
        const picture = await answer.draw(page, SMALL_SIDE).catch(() => null);
        if (!picture || !open.current) continue;
        const address = URL.createObjectURL(picture);
        addresses.push(address);
        setSmall((all) => ({ ...all, [page]: address }));
      }
    };
    read().catch(() => setProblem(PROBLEMS.load));
    return () => {
      open.current = false;
      found?.close();
      addresses.forEach((address) => URL.revokeObjectURL(address));
    };
  }, [file]);
  const close = () => editor.showPdf(null);
  const chosen = book ? (pagesOf(range, book.pages) ?? []) : [];
  const toggle = (page: number) => setRange(rangeOf(chosen.includes(page) ? chosen.filter((each) => each !== page) : [...chosen, page]));
  const add = async () => {
    if (!book) return;
    const made: { id: string; w: number; h: number; page: number }[] = [];
    for (const [at, page] of chosen.entries()) {
      setDone(at);
      const picture = await book.draw(page).catch(() => null);
      const added = picture && open.current ? await pictures.add(picture) : undefined;
      // A full board takes no more pages, and its notice says so.
      if (!added) break;
      made.push({ ...added, page });
    }
    if (!open.current) return;
    if (made.length) editor.insertPages(file.name, made);
    if (made.length < chosen.length) pictures.tell(`${made.length} of ${chosen.length} pages are on the board. ${pictures.state.get().notice}`.trim());
    close();
  };
  const status = problem || (!book ? "Opening the file" : done !== null ? `Adding page ${done + 1} of ${chosen.length}` : chosen.length === 0 ? `Write pages from 1 to ${book.pages}, such as 1-3, 7.` : chosen.length > MAX_PAGES ? `Choose ${MAX_PAGES} pages at most. ${chosen.length} are chosen.` : `${chosen.length} of ${book.pages} pages`);
  return (
    <dialog ref={dialog} className="gallery pdf" aria-label="Pages of a PDF file" data-testid="pdf-dialog" onClose={close}>
      <div className="gallery-body">
        <header>
          <h2>{file.name}</h2>
          <button type="button" className="icon-button" aria-label="Close" onClick={close}><Icon name="close" /></button>
        </header>
        <div className="panel-row">
          <label>Pages <input className="pdf-range" data-testid="pdf-range" value={range} disabled={!book || done !== null} onChange={(e) => setRange(e.target.value)} /></label>
        </div>
        <div className="pdf-grid" role="group" aria-label="Pages">
          {book && Array.from({ length: Math.min(SHOWN, book.pages) }, (_, i) => i + 1).map((page) => (
            <button key={page} type="button" className="pdf-page" data-testid="pdf-page" aria-label={`Page ${page}`} aria-pressed={chosen.includes(page)} disabled={done !== null} onClick={() => toggle(page)}>
              <span className="pdf-picture">{small[page] && <img src={small[page]} alt="" />}</span>
              {page}
            </button>
          ))}
        </div>
        <footer>
          <p role={problem ? "alert" : "status"} data-testid="pdf-status">{status}</p>
          <button type="button" className="text-button strong" data-testid="pdf-add" disabled={!book || done !== null || chosen.length === 0 || chosen.length > MAX_PAGES} onClick={() => void add()}>Add to the board</button>
        </footer>
      </div>
    </dialog>
  );
}
