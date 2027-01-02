import { boardNameFromHash, newBoardHash } from "./board-name.ts";
import { allTemplates, type Template } from "./templates.ts";

/** What a new board takes over from another one. */
export interface BoardCopy {
  title: string;
  /** A board file, with its pictures. */
  file: string;
}

let waiting: { board: string; template: string } | null = null;
let copy: ({ board: string } & BoardCopy) | null = null;

let thread: { board: string; id: string } | null = null;

/** Goes to a board. It opens the thread once its comments are there. */
export function openThread(board: string, id: string): void {
  thread = { board: `board:${board}`, id };
  location.hash = `#${board}`;
}

/** The thread that a board opens first. Each call after the first finds none. */
export function takeThread(board: string): string | undefined {
  if (thread?.board !== board) return undefined;
  const { id } = thread;
  thread = null;
  return id;
}

let item: { board: string; id: string } | null = null;
let space: { board: string; id: string } | null = null;

/** Goes to an object on a board, once the board holds it. */
export function openItem(board: string, id: string): void {
  item = { board: `board:${board}`, id };
  location.hash = `#${board}`;
}

/** The object that a board shows first. Each call after the first finds none. */
export function takeItem(board: string): string | undefined {
  if (item?.board !== board) return undefined;
  const { id } = item;
  item = null;
  return id;
}

/** The space that the new board on the screen goes into, once the server knows its owner (ADR-0147). */
export function putInSpace(id: string): void {
  space = { board: boardNameFromHash(location.hash), id };
}

export function takeSpace(board: string): string | undefined {
  if (space?.board !== board) return undefined;
  const { id } = space;
  space = null;
  return id;
}

/** Opens a new board. The board takes its template once it can draw. */
export function startNewBoard(template?: Template): void {
  const hash = newBoardHash();
  waiting = template ? { board: boardNameFromHash(hash), template: template.id } : null;
  location.hash = hash;
}

/** Opens a new board, which takes the contents of a board file once the server lets the person in. */
export function startFromFile(title: string, file: string): void {
  startNewBoard();
  copy = { board: boardNameFromHash(location.hash), title, file };
}

export const startCopy = (title: string, file: string): void => startFromFile(`Copy of ${title || "a board"}`, file);

/** The contents that a new board waits for. Each call after the first finds none. */
export function takeCopy(board: string): BoardCopy | undefined {
  if (copy?.board !== board) return undefined;
  const { title, file } = copy;
  copy = null;
  return { title, file };
}

/** The template that a new board waits for. Each call after the first finds none. */
export function takeTemplate(board: string): Template | undefined {
  if (waiting?.board !== board) return undefined;
  const { template } = waiting;
  waiting = null;
  return allTemplates().find(({ id }) => id === template);
}
