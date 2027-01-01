import { MAX_MENTIONS, type Author } from "board-model";

const MAX_CHOICES = 6;
/** An `@` that starts a word, and what stands between it and the caret. */
const OPEN = /(?:^|[\s(])@([^\s@][^@\n]{0,40}|)$/u;

/** The name that a person begins to write before the caret. */
export function mentionAt(text: string, caret: number): { from: number; word: string } | undefined {
  const word = OPEN.exec(text.slice(0, caret))?.[1];
  return word === undefined ? undefined : { from: caret - word.length - 1, word };
}

/** The people with a name part that starts with the word, or whose whole name does. */
export function matching(people: readonly Author[], word: string): Author[] {
  const start = word.toLowerCase();
  return people.filter(({ name }) => [name, ...name.split(/\s+/)].some((part) => part.toLowerCase().startsWith(start))).slice(0, MAX_CHOICES);
}

/** Puts a name in place of the begun one, with a space after it. */
export function putMention(text: string, from: number, caret: number, name: string): { text: string; caret: number } {
  const start = `${text.slice(0, from)}@${name} `;
  return { text: start + text.slice(caret).replace(/^ /, ""), caret: start.length };
}

/** The chosen people whom the text still names. */
export function namedIn(text: string, chosen: readonly Author[]): Author[] {
  const people = new Map(chosen.filter(({ name }) => text.includes(`@${name}`)).map((person) => [person.id, person]));
  return [...people.values()].slice(0, MAX_MENTIONS);
}

/** The words of a message, with the names that it holds apart. A longer name wins over the start of it. */
export function wordParts(text: string, to: readonly Author[] = []): { text: string; person?: Author }[] {
  const people = [...to].sort((a, b) => b.name.length - a.name.length);
  const parts: { text: string; person?: Author }[] = [];
  let rest = 0;
  for (let at = text.indexOf("@"); at >= 0; at = text.indexOf("@", at + 1)) {
    const person = people.find(({ name }) => name && text.startsWith(name, at + 1));
    if (!person) continue;
    if (at > rest) parts.push({ text: text.slice(rest, at) });
    parts.push({ text: `@${person.name}`, person });
    rest = at + 1 + person.name.length;
  }
  return rest < text.length ? [...parts, { text: text.slice(rest) }] : parts;
}
