export {
  BoardModelError,
  COLOUR_PATTERN,
  ID_PATTERN,
  MAX_SIZE,
  MAX_TEXT_LENGTH,
  MIN_SIZE,
  NOTES_ROOT,
  generateId,
  beginTextEdit, createNote, cutText, deleteNote, listNotes, moveNote, setNoteText } from "./notes.ts";
export type { TextEdit } from "./notes.ts";
export type { NewNote, Note } from "./notes.ts";
export {
  ALIGNS, ELEMENTS_ROOT, KINDS, MAX_ELEMENT_SIZE, NO_PAINT, SHAPES, createElement, isElementKind, listElements, rulesOf,
} from "./elements.ts";
export type { BoardElement, ElementKind, ElementOf, NewElement, ShapeName } from "./elements.ts";
export {
  addItem, byDepth, deleteItems, groupItems, hasText, listItems, noteItem, pasteItems, reorderItems, topZ, ungroupItems, updateItems, withGroups,
} from "./items.ts";
export type { BoardItem, DepthMove, ItemKind, ItemPatch, NewItem, NoteItem } from "./items.ts";
export {
  CURSOR_LIMIT,
  MAX_ID_LENGTH,
  MAX_NAME_LENGTH,
  POSITION_LIMIT,
  PRESENCE_MAX_BYTES,
  USER_COLOURS,
  colourForUser,
  parseCursor,
  readPresence,
  stampPresence,
  visibleName,
} from "./presence.ts";
export type { Cursor, Presence, PresenceUser } from "./presence.ts";
export { META_ROOT, RETIRED_KEY, holdsRetired, historyRatio, rebuildBoard, reapplyNotes, retiredClocks } from "./history.ts";
export { BOARD_FORMAT, MAX_IMPORT_ITEMS, itemsFromJson, itemsToJson } from "./exchange.ts";
