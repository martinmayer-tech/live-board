import { addFacts, diagramFromText, listItems, type BoardItem, type ItemPatch } from "board-model";
import * as Y from "yjs";

/** New objects as a board would hold them, for a drawing of them or a paste. */
export function boardItems(patches: readonly ItemPatch[]): BoardItem[] {
  const scratch = new Y.Doc();
  try {
    addFacts(scratch, patches);
    return listItems(scratch);
  } finally {
    scratch.destroy();
  }
}

/** The objects of a diagram in Mermaid or PlantUML text, or what stops the text from being one (ADR-0122, ADR-0151). */
export function diagramItems(text: string): { items: BoardItem[] } | { problem: string } {
  const diagram = diagramFromText(text);
  return "problem" in diagram ? diagram : { items: boardItems(diagram.items) };
}
