import { boardNameFromHash, newBoardHash } from "./board-name.ts";
import { allTemplates, type Template } from "./templates.ts";

let waiting: { board: string; template: string } | null = null;

/** Opens a new board. The board takes its template once it can draw. */
export function startNewBoard(template?: Template): void {
  const hash = newBoardHash();
  waiting = template ? { board: boardNameFromHash(hash), template: template.id } : null;
  location.hash = hash;
}

/** The template that a new board waits for. Each call after the first finds none. */
export function takeTemplate(board: string): Template | undefined {
  if (waiting?.board !== board) return undefined;
  const { template } = waiting;
  waiting = null;
  return allTemplates().find(({ id }) => id === template);
}
