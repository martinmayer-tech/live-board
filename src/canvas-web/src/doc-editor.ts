import { defaultKeymap } from "@codemirror/commands";
import { Annotation, EditorState, StateField, Text, type ChangeSpec, type Extension, type Range, type Transaction } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, WidgetType, keymap, placeholder, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import { changedRange, parseDoc, taskAt, type DocBlock, type TextRun } from "board-model";
import { CODE_FONT } from "./code-layout.ts";
import { addressAt, lineClass, looksOf } from "./doc-look.ts";
import type { DocSource, TextChange } from "./doc-source.ts";
import { continueDoc, formatDoc, indentList, type DocCommand } from "./format-doc.ts";
import type { Selected } from "./format-text.ts";

/** The editor of one document. The page loads this file when a person opens the first one (ADR-0149). */
export interface DocEditor {
  run(command: DocCommand): void;
  focus(): void;
  destroy(): void;
}

/** What the page shows beside the text. */
export interface DocState {
  /** The heading of the line with the caret, and 0 for plain text. */
  level: number;
}

const FromOthers = Annotation.define<boolean>();
/** Yjs counts each line end as one letter, so the text goes in line by line. */
const textOf = (letters: string): Text => Text.of(letters.split("\n"));

class Tick extends WidgetType {
  constructor(private readonly done: boolean) {
    super();
  }
  override eq(other: Tick): boolean {
    return other.done === this.done;
  }
  toDOM(view: EditorView): HTMLElement {
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = this.done;
    box.className = "doc-tick";
    box.ariaLabel = "Done";
    box.addEventListener("mousedown", (e) => e.preventDefault());
    box.addEventListener("click", (e) => {
      e.preventDefault();
      const { number } = view.state.doc.lineAt(view.posAtDOM(box));
      const task = taskAt(view.state.doc.toString(), number - 1);
      if (task) view.dispatch({ changes: { from: task.at, to: task.at + 1, insert: task.done ? " " : "x" }, userEvent: "input" });
    });
    return box;
  }
  override ignoreEvent(): boolean {
    return true;
  }
}

class Dot extends WidgetType {
  override eq(): boolean {
    return true;
  }
  toDOM(): HTMLElement {
    const dot = document.createElement("span");
    dot.className = "doc-dot";
    dot.textContent = "•";
    return dot;
  }
}

type TableBlock = Extract<DocBlock, { kind: "table" }>;
type CodeBlock = Extract<DocBlock, { kind: "code" }>;

function write(cell: HTMLElement, runs: readonly TextRun[]): void {
  for (const { text, bold, italic, code, strike, href } of runs) {
    const part = document.createElement(code ? "code" : "span");
    part.textContent = text;
    part.className = [bold && "doc-bold", italic && "doc-italic", strike && "doc-strike", href && "doc-link", code && "doc-code"].filter(Boolean).join(" ");
    cell.append(part);
  }
}

/** A table as a table, until the caret goes in. */
class Table extends WidgetType {
  constructor(private readonly block: TableBlock, private readonly source: string) {
    super();
  }
  override eq(other: Table): boolean {
    return other.source === this.source;
  }
  toDOM(view: EditorView): HTMLElement {
    const host = document.createElement("div");
    const table = host.appendChild(document.createElement("table"));
    host.className = "doc-table";
    this.block.rows.forEach((row, r) => {
      const line = table.insertRow();
      for (const runs of row) write(line.appendChild(document.createElement(r === 0 ? "th" : "td")), runs);
      line.addEventListener("mousedown", (e) => {
        e.preventDefault();
        // The line below the head holds no words.
        const first = view.state.doc.lineAt(view.posAtDOM(host)).number;
        view.dispatch({ selection: { anchor: view.state.doc.line(first + r + (r ? 1 : 0)).to } });
        view.focus();
      });
    });
    return host;
  }
  override ignoreEvent(): boolean {
    return true;
  }
}

interface Parts {
  tables: { from: number; to: number; widget: Table }[];
  codes: { from: number; to: number }[];
}

function partsOf(doc: Text): Parts {
  const source = doc.toString();
  const blocks = parseDoc(source).filter((block): block is TableBlock | CodeBlock => block.kind === "table" || block.kind === "code");
  const span = ({ line, lines }: { line: number; lines: number }) => ({ from: doc.line(line + 1).from, to: doc.line(line + lines).to });
  return {
    tables: blocks.flatMap((block) => (block.kind === "table" ? [{ ...span(block), widget: new Table(block, source.slice(span(block).from, span(block).to)) }] : [])),
    codes: blocks.flatMap((block) => (block.kind === "code" ? [span(block)] : [])),
  };
}

const parts = StateField.define<Parts>({
  create: (state) => partsOf(state.doc),
  update: (value, tr) => (tr.docChanged ? partsOf(tr.newDoc) : value),
});

/** Replaced lines change the height of the page, so they come from the state and not from the view. */
const tables = StateField.define<DecorationSet>({
  create: (state) => tableMarks(state),
  update: (value, tr) => (tr.docChanged || tr.selection ? tableMarks(tr.state) : value),
  provide: (field) => EditorView.decorations.from(field),
});

function tableMarks(state: EditorState): DecorationSet {
  const { main } = state.selection;
  return Decoration.set(state.field(parts).tables
    .filter(({ from, to }) => main.to < from || main.from > to)
    .map(({ from, to, widget }) => Decoration.replace({ widget, block: true }).range(from, to)));
}

const MARKS = Object.fromEntries((["bold", "italic", "strike", "code", "link"] as const).map((kind) => [kind, Decoration.mark({ class: `doc-${kind}` })]));
const HIDDEN = Decoration.replace({});
const DIM = Decoration.mark({ class: "doc-sign" });
const DOT = Decoration.replace({ widget: new Dot() });
const TICKS = { true: Decoration.replace({ widget: new Tick(true) }), false: Decoration.replace({ widget: new Tick(false) }) };
const LINES = Object.fromEntries(["doc-h1", "doc-h2", "doc-h3", "doc-quote", "doc-codeblock"].map((name) => [name, Decoration.line({ class: name })]));

function looks(view: EditorView): DecorationSet {
  const { state } = view;
  const { codes, tables: known } = state.field(parts);
  const { main } = state.selection;
  const marks: Range<Decoration>[] = [];
  for (const { from, to } of view.visibleRanges) {
    for (let at = from; at <= to;) {
      const line = state.doc.lineAt(at);
      at = line.to + 1;
      if (codes.some((block) => line.from >= block.from && line.to <= block.to)) {
        marks.push((LINES["doc-codeblock"] as Decoration).range(line.from));
        continue;
      }
      if (known.some((block) => line.from >= block.from && line.to <= block.to)) continue;
      const own = lineClass(line.text);
      if (own) marks.push((LINES[own] as Decoration).range(line.from));
      const writing = view.hasFocus && main.to >= line.from && main.from <= line.to;
      for (const look of looksOf(line.text)) {
        const [a, b] = [line.from + look.from, line.from + look.to];
        if (look.kind === "sign") marks.push((writing ? DIM : HIDDEN).range(a, b));
        else if (look.kind === "dot") marks.push(DOT.range(a, b));
        else if (look.kind === "task") {
          // The caret may go through the box, and there its letters show.
          if (!writing || main.from > b || main.to < a) marks.push(TICKS[`${line.text[look.to - 2] !== " "}`].range(a, b));
        } else marks.push((MARKS[look.kind] as Decoration).range(a, b));
      }
    }
  }
  return Decoration.set(marks, true);
}

const looksPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = looks(view);
    }
    update(update: ViewUpdate): void {
      if (update.docChanged || update.selectionSet || update.viewportChanged || update.focusChanged) this.decorations = looks(update.view);
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

const mono = { fontFamily: CODE_FONT, fontSize: "0.9em" };
const theme = EditorView.theme({
  "&": { color: "var(--text)", fontSize: "16px", height: "100%" },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { fontFamily: "system-ui, sans-serif", lineHeight: "1.6", overflow: "auto" },
  ".cm-content": { boxSizing: "border-box", width: "100%", maxWidth: "820px", margin: "0 auto", padding: "24px 32px 40vh", caretColor: "var(--text)" },
  ".cm-line": { padding: "0" },
  ".cm-placeholder": { color: "var(--text-muted)" },
  ".doc-h1": { fontSize: "1.9em", fontWeight: "700", lineHeight: "1.3", paddingTop: "0.4em" },
  ".doc-h2": { fontSize: "1.45em", fontWeight: "700", lineHeight: "1.35", paddingTop: "0.4em" },
  ".doc-h3": { fontSize: "1.15em", fontWeight: "700", paddingTop: "0.3em" },
  ".doc-quote": { borderLeft: "3px solid var(--border-strong)", paddingLeft: "14px", color: "var(--text-muted)" },
  ".doc-codeblock": { ...mono, background: "var(--surface-sunken)", padding: "0 12px" },
  ".doc-bold": { fontWeight: "700" },
  ".doc-italic": { fontStyle: "italic" },
  ".doc-strike": { textDecoration: "line-through" },
  ".doc-code": { ...mono, background: "var(--surface-sunken)", borderRadius: "4px", padding: "1px 3px" },
  ".doc-link": { color: "var(--accent)", textDecoration: "underline" },
  ".doc-sign": { color: "var(--text-muted)", fontWeight: "400" },
  ".doc-dot": { display: "inline-block", width: "1ch", textAlign: "center" },
  ".doc-tick": { width: "16px", height: "16px", margin: "0 4px 0 0", verticalAlign: "-2px", accentColor: "var(--accent)", cursor: "pointer" },
  ".doc-table": { padding: "8px 0", overflowX: "auto" },
  ".doc-table table": { borderCollapse: "collapse", minWidth: "50%", cursor: "text" },
  ".doc-table th, .doc-table td": { border: "1px solid var(--border-strong)", padding: "6px 10px", textAlign: "left", verticalAlign: "top", height: "1.6em" },
  ".doc-table th": { background: "var(--surface-sunken)" },
});

/** Turns a change of the whole text into one change of its middle, so the letters of others stay. */
function apply(view: EditorView, source: DocSource, change: (at: Selected) => Selected | undefined): boolean {
  const value = view.state.doc.toString();
  const { from, to } = view.state.selection.main;
  const next = change({ value, start: from, end: to });
  if (!next) return false;
  source.cut();
  const middle = changedRange(value, next.value);
  const changes: ChangeSpec = middle ? { from: middle.start, to: middle.oldEnd, insert: textOf(next.value.slice(middle.start, middle.newEnd)) } : [];
  view.dispatch({ changes, selection: { anchor: next.start, head: next.end }, scrollIntoView: true, userEvent: "input" });
  source.cut();
  return true;
}

const KEYS: readonly (readonly [string, DocCommand])[] = [
  ["Mod-b", "bold"], ["Mod-i", "italic"], ["Mod-e", "code"], ["Mod-Shift-x", "strike"], ["Mod-k", "link"],
  ["Mod-Alt-0", "heading0"], ["Mod-Alt-1", "heading1"], ["Mod-Alt-2", "heading2"], ["Mod-Alt-3", "heading3"],
  ["Mod-Shift-7", "numbers"], ["Mod-Shift-8", "dots"], ["Mod-Shift-9", "tasks"],
];

function keys(source: DocSource): Extension {
  const act = (run: () => void) => () => {
    run();
    return true;
  };
  return keymap.of([
    { key: "Mod-z", run: act(() => source.undo()), shift: act(() => source.redo()), preventDefault: true },
    { key: "Mod-y", run: act(() => source.redo()), preventDefault: true },
    { key: "Enter", run: (view) => apply(view, source, continueDoc) },
    { key: "Tab", run: (view) => apply(view, source, (at) => indentList(at, 1)), shift: (view) => apply(view, source, (at) => indentList(at, -1)) },
    ...KEYS.map(([key, command]) => ({ key, preventDefault: true, run: (view: EditorView) => apply(view, source, (at) => formatDoc(at, command)) })),
    ...defaultKeymap,
  ]);
}

/** The changes of one transaction, as places in the text before it. */
function changesOf(tr: Transaction): TextChange[] {
  const changes: TextChange[] = [];
  tr.changes.iterChanges((from, to, _a, _b, inserted) => changes.push({ from, gone: to - from, letters: inserted.toString() }));
  return changes;
}

/** Opens the editor in a shadow root, where the content policy lets it bring its own look. */
export function openDocEditor(host: HTMLElement, source: DocSource, onState: (state: DocState) => void): DocEditor {
  const root = host.shadowRoot ?? host.attachShadow({ mode: "open" });
  const { most } = source;
  const tell = (state: EditorState) => onState({ level: Math.min(3, /^(#{1,6})\s/.exec(state.doc.lineAt(state.selection.main.head).text)?.[1]?.length ?? 0) });
  const view = new EditorView({
    parent: root,
    root,
    state: EditorState.create({
      doc: textOf(source.value),
      extensions: [
        keys(source), parts, tables, looksPlugin, theme, EditorView.lineWrapping, placeholder("Write here. # starts a heading, - a list, and - [ ] a task."),
        EditorView.contentAttributes.of({ "aria-label": "Document", spellcheck: "true", autocapitalize: "sentences" }),
        EditorState.changeFilter.of((tr) => tr.annotation(FromOthers) === true || tr.newDoc.length <= Math.max(most, tr.startState.doc.length)),
        EditorView.domEventHandlers({
          mousedown(e, editor) {
            if (!(e.ctrlKey || e.metaKey)) return false;
            const at = editor.posAtCoords({ x: e.clientX, y: e.clientY });
            const line = at === null ? undefined : editor.state.doc.lineAt(at);
            const address = line && addressAt(line.text, (at as number) - line.from);
            if (!address) return false;
            window.open(address, "_blank", "noopener,noreferrer");
            return true;
          },
        }),
        EditorView.updateListener.of((update) => {
          for (const tr of update.transactions) if (tr.docChanged && !tr.annotation(FromOthers)) source.write(changesOf(tr));
          if (update.docChanged || update.selectionSet) tell(update.state);
        }),
      ],
    }),
  });
  const stop = source.watch((changes) => {
    view.dispatch({ changes: changes.map(({ from, gone, letters }) => ({ from, to: from + gone, insert: textOf(letters) })), annotations: FromOthers.of(true) });
  });
  tell(view.state);
  return {
    run(command) {
      apply(view, source, (at) => formatDoc(at, command));
      view.focus();
    },
    focus: () => view.focus(),
    destroy() {
      stop();
      view.destroy();
    },
  };
}
