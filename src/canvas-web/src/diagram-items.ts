import { addFacts, diagramFromText, listItems, type BoardItem } from "board-model";
import * as Y from "yjs";

/** The objects of a flowchart in Mermaid text, or what stops the text from being one (ADR-0122). */
export function diagramItems(text: string): { items: BoardItem[] } | { problem: string } {
  const diagram = diagramFromText(text);
  if ("problem" in diagram) return diagram;
  const scratch = new Y.Doc();
  addFacts(scratch, diagram.items);
  const items = listItems(scratch);
  scratch.destroy();
  return { items };
}
