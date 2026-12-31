import { continueList, makeLink, toggleList, toggleMark, type Selected } from "./format-text.ts";

type Change = (selected: Selected) => Selected | undefined;

const TOOLS: readonly { label: string; text: string; look?: string; key?: string; change: Change }[] = [
  { label: "Bold", text: "B", look: "font-weight:700", key: "b", change: (at) => toggleMark(at, "**") },
  { label: "Italic", text: "I", look: "font-style:italic", key: "i", change: (at) => toggleMark(at, "*") },
  { label: "List", text: "• List", change: (at) => toggleList(at, "dots") },
  { label: "Numbers", text: "Numbers", change: (at) => toggleList(at, "numbers") },
  { label: "Link", text: "Link", look: "text-decoration:underline", key: "k", change: (at) => makeLink(at) },
];
const BAR_GAP = 8;
const BAR_HEIGHT = 40;
const TOP_BAR = 56;

export interface TextTools {
  readonly element: HTMLElement;
  /** Goes above the text, or below it where the top of the window is near. */
  place(box: { left: number; top: number; height: number }): void;
  /** Handles a key, and returns true for one that it knows. */
  key(e: KeyboardEvent): boolean;
}

/** The buttons and keys that mark text while a person writes (ADR-0135). */
export function createTextTools(field: HTMLTextAreaElement): TextTools {
  const apply = (change: Change): boolean => {
    const before = { value: field.value, start: field.selectionStart, end: field.selectionEnd };
    const next = change(before);
    if (!next) return false;
    if (field.maxLength >= 0 && next.value.length > Math.max(field.maxLength, before.value.length)) return true;
    // This old command keeps the undo steps of the browser. A browser without it gets the text all the same.
    field.setSelectionRange(0, before.value.length);
     
    const kept = document.execCommand?.("insertText", false, next.value) && field.value === next.value;
    if (!kept) {
      field.value = next.value;
      field.dispatchEvent(new Event("input"));
    }
    field.setSelectionRange(next.start, next.end);
    return true;
  };

  const element = document.createElement("div");
  element.className = "text-tools bar";
  element.role = "toolbar";
  element.ariaLabel = "Text";
  element.dataset["testid"] = "text-tools";
  for (const { label, text, look = "", key, change } of TOOLS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "text-button";
    button.textContent = text;
    button.ariaLabel = label;
    button.title = key ? `${label} (Ctrl+${key.toUpperCase()})` : label;
    button.style.cssText = look;
    // The keys cover the same ground, and a Tab away from the text would close it.
    button.tabIndex = -1;
    button.addEventListener("click", () => apply(change));
    element.append(button);
  }
  // The text keeps the focus, because it closes without it.
  element.addEventListener("pointerdown", (e) => e.preventDefault());
  element.addEventListener("mousedown", (e) => e.preventDefault());

  field.addEventListener("paste", (e) => {
    const address = e.clipboardData?.getData("text/plain").trim() ?? "";
    if (address && apply((at) => makeLink(at, address))) e.preventDefault();
  });

  return {
    element,
    place({ left, top, height }) {
      const above = top - BAR_GAP - BAR_HEIGHT;
      element.style.left = `${Math.max(8, Math.min(document.documentElement.clientWidth - element.offsetWidth - 8, left))}px`;
      element.style.top = `${above >= TOP_BAR ? above : top + height + BAR_GAP}px`;
    },
    key(e) {
      if (e.key === "Enter" && e.shiftKey) return apply(continueList);
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return false;
      const tool = TOOLS.find(({ key }) => key === e.key.toLowerCase());
      if (tool) apply(tool.change);
      return tool !== undefined;
    },
  };
}
