import { writeCsv, type BoardItem } from "board-model";
import { useRef, useState, useSyncExternalStore } from "react";
import type { BoardEditor } from "./board-editor.ts";
import { boardFile, drawingOf, pictureBytes, readBoardFile, saveFile, svgFile, type Drawing } from "./board-export.ts";
import type { BoardPictures } from "./board-pictures.ts";
import { Icon } from "./Icon.tsx";
import type { SpaceEntry } from "./home-client.ts";
import { whyNotKept, type TemplateClient } from "./own-templates.ts";
import { rowsFromItems } from "./csv-items.ts";
import { overlaps, type Box } from "./geometry.ts";
import { itemsIn } from "./item-shape.ts";
import { jpegOf, partsOf, pdfFile, type PdfPage } from "./pdf-file.ts";
import { framesInOrder } from "./prototype.ts";
import { measureText } from "./item-text.ts";

export interface ShareProps {
  editor: BoardEditor;
  pictures: BoardPictures;
  /** Draws items as the board does, into a PNG file. */
  snapshot: (drawing: Drawing) => Promise<Blob | null>;
  /** The start of the name of each file. */
  name: string;
  /** The templates of the person. Undefined without a sign-in. */
  templates?: TemplateClient | undefined;
  /** The name of the board, for the title of a PDF. */
  title?: () => string;
  /** Opens a new board with the contents of a board file. Undefined for a guest, who owns no boards. */
  onCopy: ((file: string) => void) | undefined;
}

type Kind = "png" | "pdf" | "sheet" | "svg" | "csv" | "json";
const KINDS: [Kind, string][] = [["png", "Picture (PNG)"], ["pdf", "Pages (PDF)"], ["sheet", "One page (PDF)"], ["svg", "Drawing (SVG)"], ["csv", "Rows (CSV)"], ["json", "Board file (JSON)"]];

/** Lines, heads, and titles reach past the box of their object by less than this. */
const EDGE = 400;

/** What a part of a sheet can show, with the depth of each object kept. */
function nearPart(items: readonly BoardItem[], { x, y, w, h }: Box): BoardItem[] {
  const around = { x: x - EDGE, y: y - EDGE, w: w + 2 * EDGE, h: h + 2 * EDGE };
  const near = new Set(itemsIn(items, around));
  return items.filter((item) => near.has(item) || (item.kind === "frame" && overlaps(item, around)));
}

/** Saves the board or the selection as a file, and adds the contents of a board file. */
export function ShareMenu({ editor, pictures, snapshot, name, onCopy, templates, title }: ShareProps) {
  const [notice, setNotice] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const { selected, readOnly, panel } = useSyncExternalStore(editor.state.subscribe, editor.state.get);
  const { items } = useSyncExternalStore(editor.shown.subscribe, editor.shown.get);
  const open = panel === "share";
  const shut = () => editor.showPanel(null);
  const [naming, setNaming] = useState<string | null>(null);
  const [spaces, setSpaces] = useState<readonly SpaceEntry[]>([]);
  const [into, setInto] = useState("");
  const frames = framesInOrder(selected.length ? selected : items);
  const framesAlone = frames.length > 0 && (selected.length === 0 || frames.length === selected.length);
  /** One page for each chosen frame, or for every frame, or else one page for the drawing. */
  const pdf = async (drawing: Drawing, whole: boolean): Promise<Blob | null> => {
    const sheets = framesAlone && !whole ? frames.map((frame) => drawingOf(items, [frame]) as Drawing) : [drawing];
    await pictureBytes(sheets.flatMap((sheet) => sheet.items), pictures);
    const pages: PdfPage[] = [];
    for (const { items: drawn, box } of sheets) {
      const made = [];
      for (const part of partsOf(box)) {
        const picture = await snapshot({ items: nearPart(drawn, part), box: part });
        const jpeg = picture && (await jpegOf(picture));
        if (!jpeg) return null;
        made.push({ ...jpeg, at: { x: part.x - box.x, y: part.y - box.y, w: part.w, h: part.h } });
      }
      pages.push({ pictures: made, size: box });
    }
    return pdfFile(pages, title?.() || name);
  };
  const keep = async (as: string) => {
    const drawing = drawingOf(items, selected);
    if (!drawing || !templates) return;
    try {
      await (into ? templates.ofSpace(into) : templates).add(as, await boardFile(drawing, pictures));
      setNaming(null);
      setNotice(`The template is in the gallery, under ${into ? `From ${spaces.find(({ id }) => id === into)?.name ?? ""}` : "Yours"}.`);
    } catch (error) {
      setNotice(whyNotKept(error));
    }
  };
  const beginName = () => {
    setNaming("");
    // Without this list, the person can still keep the template for themselves.
    templates?.spaces().then((found) => setSpaces(found.filter(({ role }) => role === "owner" || role === "member")), () => undefined);
  };
  const save = async (kind: Kind) => {
    const drawing = drawingOf(items, selected);
    if (!drawing) return;
    let blob: Blob | null;
    if (kind === "png") {
      // The drawing takes only the pictures that the page has, and it never asked for those off the screen.
      await pictureBytes(drawing.items, pictures);
      blob = await snapshot(drawing);
    }
    else if (kind === "pdf" || kind === "sheet") blob = await pdf(drawing, kind === "sheet");
    else if (kind === "csv") blob = new Blob([writeCsv(rowsFromItems(selected.length ? drawing.items : items, items))], { type: "text/csv" });
    else if (kind === "json") blob = new Blob([await boardFile(drawing, pictures)], { type: "application/json" });
    else {
      const addresses = await pictureBytes(drawing.items, pictures);
      blob = new Blob([svgFile(drawing, measureText, (id) => addresses[id])], { type: "image/svg+xml" });
    }
    if (!blob) return setNotice("The browser couldn't draw this file. Choose fewer objects.");
    saveFile(blob, `${name}.${kind === "sheet" ? "pdf" : kind}`);
    shut();
  };
  const copy = async () => {
    const drawing = drawingOf(items, []);
    if (drawing) onCopy?.(await boardFile(drawing, pictures));
  };
  const read = async (chosen: File | undefined) => {
    if (!chosen) return;
    const found = await readBoardFile(await chosen.text(), pictures);
    if (!found?.length) return setNotice("This file holds no board.");
    editor.insertTemplate(found);
    shut();
  };
  const toggle = () => {
    setNotice("");
    setNaming(null);
    editor.showPanel(open ? null : "share");
  };
  return (
    <>
      <button type="button" className="icon-button" data-testid="share" aria-label="Save or open a file" aria-expanded={open} title="Save or open a file" onClick={toggle}>
        <Icon name="share" />
      </button>
      {open && (
        <div className="share-menu bar" role="group" aria-label="Save or open a file" data-testid="share-menu">
          <p>{selected.length ? "Save the selection as" : "Save the board as"}</p>
          {KINDS.filter(([kind]) => kind !== "sheet" || framesAlone).map(([kind, label]) => (
            <button key={kind} type="button" className="text-button" data-testid={`save-${kind}`} disabled={items.length === 0} onClick={() => void save(kind)}>{label}</button>
          ))}
          <span className="bar-line across" />
          {onCopy && <button type="button" className="text-button" data-testid="copy-board" disabled={items.length === 0} onClick={() => void copy()}>Copy to a new board</button>}
          {!readOnly && (
            <button type="button" className="text-button" data-testid="open-file" onClick={() => file.current?.click()}>Add a board file</button>
          )}
          {templates && naming === null && (
            <button type="button" className="text-button" data-testid="keep-template" disabled={items.length === 0} onClick={beginName}>{selected.length ? "Keep the selection as a template" : "Keep as a template"}</button>
          )}
          {naming !== null && (
            <form
              className="template-name" onSubmit={(e) => {
                e.preventDefault();
                if (naming.trim()) void keep(naming.trim());
              }}
            >
              <label>
                Name of the template
                <input data-testid="template-name" autoFocus maxLength={64} value={naming} onChange={(e) => setNaming(e.target.value)} />
              </label>
              {spaces.length > 0 && (
                <label>
                  For
                  <select data-testid="template-for" value={into} onChange={(e) => setInto(e.target.value)}>
                    <option value="">Me alone</option>
                    {spaces.map(({ id, name }) => <option key={id} value={id}>Everyone in {name}</option>)}
                  </select>
                </label>
              )}
              <button type="submit" className="text-button strong" data-testid="template-keep">Keep</button>
            </form>
          )}
          {notice && <p role="alert">{notice}</p>}
        </div>
      )}
      <input
        ref={file} type="file" hidden accept="application/json,.json" data-testid="board-file" onChange={(e) => {
          void read(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </>
  );
}
