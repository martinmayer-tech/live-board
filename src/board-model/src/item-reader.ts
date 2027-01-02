import * as Y from "yjs";
import { elementsRoot, readElement, type BoardElement, type ElementOf } from "./elements.ts";
import { withHops } from "./hops.ts";
import { resolveConnector, type ConnectorItem, type Target } from "./connect.ts";
import { byDepth, noteItem, type BoardItem, type BoxItem } from "./items.ts";
import { NOTES_ROOT, readNote } from "./notes.ts";

type Line = ElementOf<"connector">;
const isLine = (item: BoxItem | BoardElement): item is Line => item.kind === "connector";

/** The objects of one root, as they were at the last read. */
class Shelf<T> {
  readonly known = new Map<string, T>();
  private readonly stale = new Set<string>();
  private readonly onChange = (events: Y.YEvent<Y.AbstractType<unknown>>[]) => {
    for (const event of events) {
      // A change deeper down names its object first. One of the root itself lists the objects that came or went.
      const [id] = event.path;
      if (id === undefined) for (const key of event.changes.keys.keys()) this.stale.add(key);
      else this.stale.add(String(id));
    }
  };

  private readonly root: Y.Map<unknown>;
  private readonly read: (id: string, map: unknown) => T | undefined;

  constructor(root: Y.Map<unknown>, read: (id: string, map: unknown) => T | undefined) {
    this.root = root;
    this.read = read;
    for (const id of root.keys()) this.stale.add(id);
    root.observeDeep(this.onChange);
  }

  /** Reads what changed since the last call, and returns its ids. */
  refresh(): string[] {
    const changed = [...this.stale];
    this.stale.clear();
    for (const id of changed) {
      const item = this.read(id, this.root.get(id));
      if (item) this.known.set(id, item);
      else this.known.delete(id);
    }
    return changed;
  }

  stop(): void {
    this.root.unobserveDeep(this.onChange);
  }
}

/**
 * Gives the same list as `listItems`, and reads only what changed since the last call (ADR-0123).
 * An object that didn't change stays the same object, so a page can compare by identity.
 */
export class ItemReader {
  private readonly notes: Shelf<BoxItem>;
  private readonly elements: Shelf<BoxItem | Line>;
  private readonly lines = new Map<string, ConnectorItem>();
  private items: BoardItem[] = [];

  constructor(doc: Y.Doc) {
    this.notes = new Shelf(doc.getMap(NOTES_ROOT), (id, map) => {
      const note = map instanceof Y.Map ? readNote(id, map as Y.Map<unknown>) : undefined;
      return note && noteItem(note);
    });
    this.elements = new Shelf(elementsRoot(doc) as Y.Map<unknown>, readElement);
  }

  read(): readonly BoardItem[] {
    const changed = new Set([...this.notes.refresh(), ...this.elements.refresh()]);
    if (changed.size === 0) return this.items;
    const boxes: BoxItem[] = [...this.notes.known.values()];
    const raw: Line[] = [];
    for (const element of this.elements.known.values()) {
      if (isLine(element)) raw.push(element);
      else boxes.push(element);
    }
    const targets = new Map<string, Target>(boxes.map((box) => [box.id, box]));
    const before = new Map(this.lines);
    this.lines.clear();
    for (const line of raw) {
      const old = before.get(line.id);
      const moved = !old || changed.has(line.id) || changed.has(line.from) || changed.has(line.to);
      this.lines.set(line.id, moved ? resolveConnector(line, targets) : old);
    }
    const lines = withHops([...this.lines.values()].sort(byDepth));
    for (const line of lines) this.lines.set(line.id, line);
    this.items = [...boxes, ...lines].sort(byDepth);
    return this.items;
  }

  /** Stops the watch on the document. */
  stop(): void {
    this.notes.stop();
    this.elements.stop();
  }
}
