import { colourForUser, type Author } from "board-model";
import { initials } from "./board-session.ts";
import { matching, mentionAt, putMention } from "./mentions.ts";

export interface NameList {
  readonly element: HTMLElement;
  /** The people whom the person chose. */
  readonly chosen: readonly Author[];
  place(box: { left: number; top: number; height: number }): void;
  /** Handles a key, and returns true for one that the open list takes. */
  key(e: KeyboardEvent): boolean;
}

const KEYS = ["ArrowDown", "ArrowUp", "Enter", "Tab", "Escape"];

/** Offers the members of a board after an `@` in the text of an object (ADR-0148). */
export function createNameList(field: HTMLTextAreaElement, members: () => Promise<readonly Author[]>): NameList {
  const element = document.createElement("ul");
  element.className = "mention-list on-board";
  element.role = "listbox";
  element.id = "board-names";
  element.ariaLabel = "People on this board";
  element.dataset["testid"] = "board-names";
  element.hidden = true;
  field.setAttribute("aria-autocomplete", "list");
  const chosen: Author[] = [];
  let people: readonly Author[] = [];
  let choices: Author[] = [];
  let current = 0;
  /** The place of an `@` whose list the person closed. */
  let closed = -1;

  const draw = () => {
    element.hidden = choices.length === 0;
    element.replaceChildren(
      ...choices.map((person, i) => {
        const row = document.createElement("li");
        row.id = `board-name-${i}`;
        row.role = "option";
        row.ariaSelected = String(i === current);
        const face = document.createElement("span");
        face.className = "face";
        face.style.background = colourForUser(person.id);
        face.ariaHidden = "true";
        face.textContent = initials(person.name);
        row.append(face, ` ${person.name}`);
        row.addEventListener("click", () => choose(person));
        return row;
      }),
    );
    if (choices.length === 0) {
      field.removeAttribute("aria-controls");
      field.removeAttribute("aria-activedescendant");
      return;
    }
    field.setAttribute("aria-controls", element.id);
    field.setAttribute("aria-activedescendant", `board-name-${current}`);
  };
  const look = () => {
    const mention = mentionAt(field.value, field.selectionStart);
    if (!mention) closed = -1;
    choices = mention && mention.from !== closed ? matching(people, mention.word) : [];
    current = 0;
    draw();
  };
  const choose = (person: Author) => {
    const mention = mentionAt(field.value, field.selectionStart);
    if (!mention) return;
    const next = putMention(field.value, mention.from, field.selectionStart, person.name);
    if (next.text.length > field.maxLength) return;
    chosen.push(person);
    field.value = next.text;
    field.setSelectionRange(next.caret, next.caret);
    field.dispatchEvent(new Event("input"));
    field.focus();
  };

  // The text keeps the focus, because it closes without it.
  for (const press of ["pointerdown", "mousedown"]) element.addEventListener(press, (e) => e.preventDefault());
  for (const change of ["input", "click", "keyup"]) {
    field.addEventListener(change, (e) => {
      if (!(change === "keyup" && KEYS.includes((e as KeyboardEvent).key))) look();
    });
  }
  void members().then((found) => {
    people = found;
    if (field.isConnected) look();
  });

  return {
    element,
    chosen,
    place({ left, top, height }) {
      element.style.left = `${left}px`;
      element.style.top = `${top + height + 4}px`;
    },
    key(e) {
      const person = choices[current];
      if (!person || !KEYS.includes(e.key) || e.shiftKey || e.altKey) return false;
      if (e.key === "Escape") {
        closed = mentionAt(field.value, field.selectionStart)?.from ?? -1;
        choices = [];
        draw();
      } else if (e.key.startsWith("Arrow")) {
        current = (current + (e.key === "ArrowDown" ? 1 : choices.length - 1)) % choices.length;
        draw();
      } else choose(person);
      return true;
    },
  };
}
