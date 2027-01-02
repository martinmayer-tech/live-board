import type { Tool } from "./board-state.ts";
import type { IconName } from "./Icon.tsx";

/** The tools with a button of their own, for the tool rail and the command list. */
export const TOOLS: { tool: Tool; label: string; keys: string; icon: IconName }[] = [
  { tool: { name: "select" }, label: "Select", keys: "V", icon: "select" },
  { tool: { name: "hand" }, label: "Move around", keys: "H", icon: "hand" },
  { tool: { name: "note" }, label: "Sticky note", keys: "N", icon: "note" },
  { tool: { name: "text" }, label: "Text", keys: "T", icon: "text" },
  { tool: { name: "connector" }, label: "Connector", keys: "L", icon: "connector" },
  { tool: { name: "frame" }, label: "Frame", keys: "F", icon: "frame" },
  { tool: { name: "card" }, label: "Task", keys: "K", icon: "card" },
  { tool: { name: "table" }, label: "Table", keys: "B", icon: "table" },
  { tool: { name: "code" }, label: "Code", keys: "X", icon: "code" },
  { tool: { name: "doc" }, label: "Document", keys: "W", icon: "doc" },
  { tool: { name: "comment" }, label: "Comment", keys: "C", icon: "comment" },
];
