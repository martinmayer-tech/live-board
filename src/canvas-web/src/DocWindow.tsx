import { docTitle, plainDoc, taskAt, type ElementOf } from "board-model";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import type { BoardEditor } from "./board-editor.ts";
import { saveFile } from "./board-export.ts";
import type { DocEditor } from "./doc-editor.ts";
import type { DocSource } from "./doc-source.ts";
import { DocPage } from "./DocPage.tsx";
import type { DocCommand } from "./format-doc.ts";
import { Icon } from "./Icon.tsx";

const BUTTONS: readonly (readonly [command: DocCommand, label: string, face: string, keys: string])[] = [
  ["bold", "Bold", "B", "Ctrl+B"], ["italic", "Italic", "I", "Ctrl+I"], ["strike", "Strike through", "S", "Ctrl+Shift+X"], ["code", "Code", "<>", "Ctrl+E"], ["link", "Link", "Link", "Ctrl+K"],
  ["dots", "List", "• List", "Ctrl+Shift+8"], ["numbers", "Numbers", "Numbers", "Ctrl+Shift+7"], ["tasks", "Tasks", "☑ Tasks", "Ctrl+Shift+9"],
  ["quote", "Quote", "Quote", ""], ["table", "Table", "Table", ""], ["rule", "Line across", "Line", ""],
];
const LEVELS = ["Text", "Title", "Heading", "Small heading"];

/** The name of the file of a document. */
export const docFileName = (text: string): string =>
  `${docTitle(text).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "document"}.md`;

/** Holds the editor, which the page loads now. */
function Writing({ source, onReady, onLevel }: { source: DocSource; onReady: (editor: DocEditor | null) => void; onLevel: (level: number) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let editor: DocEditor | undefined;
    let closed = false;
    void import("./doc-editor.ts").then(({ openDocEditor }) => {
      if (closed || !host.current) return;
      editor = openDocEditor(host.current, source, ({ level }) => onLevel(level));
      onReady(editor);
      editor.focus();
    }, () => setFailed(true));
    return () => {
      closed = true;
      editor?.destroy();
      onReady(null);
    };
  }, [source, onReady, onLevel]);
  return <>{failed && <p role="alert">The editor didn't load. Check the connection, and open the document again.</p>}<div ref={host} className="doc-editor" data-testid="doc-editor" /></>;
}

function Window({ item, editor, canWrite }: { item: ElementOf<"doc">; editor: BoardEditor; canWrite: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [reading, setReading] = useState(false);
  const [tools, setTools] = useState<DocEditor | null>(null);
  const [level, setLevel] = useState(0);
  const [printing, setPrinting] = useState(false);
  const { id, text } = item;
  useEffect(() => dialog.current?.showModal(), []);
  const source = useMemo(() => (canWrite ? editor.docSource(id) : undefined), [editor, id, canWrite]);
  const words = useMemo(() => plainDoc(text).split(/\s+/).filter(Boolean).length, [text]);
  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(false);
    window.addEventListener("afterprint", done);
    window.print();
    return () => window.removeEventListener("afterprint", done);
  }, [printing]);
  const tick = (line: number) => {
    const task = source && taskAt(source.value, line);
    if (task) source.write([{ from: task.at, gone: 1, letters: task.done ? " " : "x" }]);
  };
  // The browser tells of a close a moment later, and by then the next document may be open.
  const close = () => {
    if (!dialog.current) return;
    dialog.current.close();
    editor.closeDoc();
  };
  const writing = source && !reading;
  return (
    <dialog ref={dialog} className="gallery doc-window" aria-label="Document" data-testid="doc-window" onCancel={(e) => {
      e.preventDefault();
      close();
    }} onClose={close}>
      <header>
        <h1>{docTitle(text) || "Document"}</h1>
        <span className="doc-count">{words === 1 ? "1 word" : `${words} words`}</span>
        {source && <button type="button" className="text-button" data-testid="doc-read" aria-pressed={reading} onClick={() => setReading(!reading)}>{reading ? "Write" : "Read"}</button>}
        <button type="button" className="icon-button" data-testid="doc-download" aria-label="Download as Markdown" title="Download as Markdown" onClick={() => saveFile(new Blob([text], { type: "text/markdown;charset=utf-8" }), docFileName(text))}><Icon name="download" /></button>
        <button type="button" className="icon-button" data-testid="doc-print" aria-label="Print" title="Print, or save as PDF" onClick={() => setPrinting(true)}><Icon name="print" /></button>
        <button type="button" className="icon-button" data-testid="doc-close" aria-label="Close" onClick={close}><Icon name="close" /></button>
      </header>
      {writing && (
        // The text keeps the focus and its selection while a person presses a button.
        <div className="doc-tools" role="toolbar" aria-label="Text" onMouseDown={(e) => (e.target as Element).tagName !== "SELECT" && e.preventDefault()}>
          <select aria-label="Kind of line" data-testid="doc-level" value={level} disabled={!tools} onChange={(e) => tools?.run(`heading${e.target.value}` as DocCommand)}>
            {LEVELS.map((name, i) => <option key={name} value={i}>{name}</option>)}
          </select>
          {BUTTONS.map(([command, label, face, keys]) => (
            <button key={command} type="button" className={`text-button doc-${command}`} data-testid={`doc-${command}`} aria-label={label} title={keys ? `${label} (${keys})` : label} disabled={!tools} onClick={() => tools?.run(command)}>{face}</button>
          ))}
          <button type="button" className="icon-button" data-testid="doc-undo" aria-label="Undo" title="Undo (Ctrl+Z)" onClick={() => source.undo()}><Icon name="undo" /></button>
          <button type="button" className="icon-button" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" onClick={() => source.redo()}><Icon name="redo" /></button>
        </div>
      )}
      {writing ? <Writing source={source} onReady={setTools} onLevel={setLevel} /> : (
        // A person without a pointer scrolls with the keys.
        <div className="doc-reader" data-testid="doc-reader" tabIndex={0} role="region" aria-label="Text of the document">
          {text.trim() ? <DocPage text={text} onTick={source && tick} /> : <p>This document is empty.</p>}
        </div>
      )}
      {printing && createPortal(<div className="doc-print"><DocPage text={text} /></div>, document.body)}
    </dialog>
  );
}

/** The wide view of a document over the board (ADR-0149). */
export function DocWindow({ editor }: { editor: BoardEditor }) {
  const { doc, readOnly } = useSyncExternalStore(editor.state.subscribe, editor.state.get);
  const { items } = useSyncExternalStore(editor.shown.subscribe, editor.shown.get);
  const item = doc === null ? undefined : items.find((entry) => entry.id === doc);
  const gone = doc !== null && item?.kind !== "doc";
  useEffect(() => {
    if (gone) editor.closeDoc();
  }, [gone, editor]);
  if (item?.kind !== "doc") return null;
  return <Window key={item.id} item={item} editor={editor} canWrite={!readOnly && !item.locked} />;
}
