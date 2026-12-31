import type { NewItem, ShapeName } from "board-model";

/** Parts of a screen, made from shapes and text, so every one can take a style and a link (ADR-0118). */
const INK = "#1f2328";
const GREY = "#81858c";
const LINE = "#c4c7cc";
const FILL = "#eceef0";
const ACCENT = "#2f5bd3";

const box = (x: number, y: number, w: number, h: number, extra: object = {}, shape: ShapeName = "round"): NewItem => ({ kind: "shape", shape, x, y, w, h, fill: "#ffffff", stroke: LINE, strokeWidth: 1, ...extra });
const words = (x: number, y: number, w: number, text: string, fontSize = 16, extra: object = {}): NewItem => ({ kind: "text", x, y, w, h: Math.ceil(text.split("\n").length * fontSize * 1.3), text, fontSize, ...extra });
const plain = { stroke: "none" };
const dark = { fill: ACCENT, textColour: "#ffffff", ...plain, bold: true };

export interface Part {
  id: string;
  name: string;
  build: () => NewItem[];
}

export const button = (x: number, y: number, w: number, text: string, extra: object = {}): NewItem => box(x, y, w, 48, { ...dark, text, ...extra });
export const field = (x: number, y: number, w: number, text: string): NewItem => box(x, y, w, 48, { text, align: "left", textColour: GREY });
/** The mark for a picture: a box with a hill and a sun. */
export const picture = (x: number, y: number, w: number, h: number): NewItem[] => {
  const size = Math.min(w, h) * 0.4;
  return [
    box(x, y, w, h, { fill: FILL, ...plain }, "rect"),
    box(x + (w - size) / 2, y + (h - size) / 2 + size * 0.1, size, size * 0.8, { fill: LINE, ...plain }, "triangle"),
    box(x + (w + size) / 2, y + (h - size) / 2 - size * 0.1, size * 0.3, size * 0.3, { fill: LINE, ...plain }, "ellipse"),
  ];
};
const face = (x: number, y: number, size: number): NewItem[] => [box(x, y, size, size, { fill: FILL, ...plain, text: "AB", textColour: GREY, bold: true, fontSize: Math.round(size / 3) }, "ellipse")];
export const row = (x: number, y: number, w: number, title: string, extra: object = {}): NewItem[] => [
  box(x, y, w, 72, extra, "rect"),
  ...face(x + 12, y + 12, 48),
  words(x + 68, y + 12, w - 110, title, 16, { bold: true }),
  words(x + 68, y + 38, w - 110, "More about this", 14, { textColour: GREY }),
  words(x + w - 40, y + 22, 34, "›", 22, { textColour: GREY }),
];
export const topBar = (x: number, y: number, w: number, title: string): NewItem[] => [box(x, y, w, 56, { fill: "#ffffff", text: title, bold: true, fontSize: 18 }, "rect")];
export const tabBar = (x: number, y: number, w: number, names: string[], chosen = 0): NewItem[] =>
  names.map((text, i) => box(x + (i * w) / names.length, y, w / names.length, 56, { text, fontSize: 14, bold: i === chosen, textColour: i === chosen ? ACCENT : GREY }, "rect"));
export const card = (x: number, y: number, w: number, title: string): NewItem[] => [
  box(x, y, w, 240),
  ...picture(x + 12, y + 12, w - 24, 130),
  words(x + 4, y + 152, w - 8, title, 18, { bold: true }),
  words(x + 4, y + 180, w - 8, "Two short lines that say\nwhat this is about.", 14, { textColour: GREY }),
];
const screen = (text: string, w: number, h: number) => (): NewItem[] => [{ kind: "frame", x: 0, y: 0, w, h, text }];

export const allParts = (): readonly Part[] => [
  { id: "phone", name: "Phone screen", build: screen("Phone screen", 390, 844) },
  { id: "tablet", name: "Tablet screen", build: screen("Tablet screen", 820, 1180) },
  { id: "desktop", name: "Desktop screen", build: screen("Desktop screen", 1280, 800) },
  { id: "button", name: "Button", build: () => [button(0, 0, 160, "Button")] },
  { id: "second-button", name: "Second button", build: () => [button(0, 0, 160, "Cancel", { fill: "#ffffff", textColour: INK, stroke: LINE })] },
  { id: "field", name: "Text field", build: () => [words(-8, 0, 280, "Label", 14, { bold: true }), field(0, 24, 280, "Write here")] },
  { id: "search", name: "Search", build: () => [field(0, 0, 320, ""), words(34, 13, 200, "Search", 16, { textColour: GREY }), box(16, 15, 15, 15, { stroke: GREY, strokeWidth: 2, fill: "none" }, "ellipse")] },
  { id: "dropdown", name: "Dropdown", build: () => [field(0, 0, 280, "Choose one"), words(240, 10, 36, "▾", 20, { textColour: GREY })] },
  { id: "checkbox", name: "Checkbox", build: () => [box(0, 2, 24, 24, { fill: ACCENT, ...plain, text: "✓", textColour: "#ffffff", bold: true, fontSize: 14 }, "rect"), words(28, 4, 180, "An option")] },
  { id: "switch", name: "Switch", build: () => [box(0, 0, 52, 32, { fill: ACCENT, ...plain }), box(24, 4, 24, 24, plain, "ellipse"), words(58, 5, 180, "A setting")] },
  { id: "top-bar", name: "Top bar", build: () => topBar(0, 0, 390, "Title") },
  { id: "tab-bar", name: "Tab bar", build: () => tabBar(0, 0, 390, ["Home", "Search", "Profile"]) },
  { id: "list", name: "List", build: () => ["First", "Second", "Third"].flatMap((title, i) => row(0, i * 72, 358, title)) },
  { id: "card", name: "Card", build: () => card(0, 0, 280, "Card title") },
  { id: "picture", name: "Picture", build: () => picture(0, 0, 280, 180) },
  { id: "avatar", name: "Avatar", build: () => face(0, 0, 64) },
  { id: "paragraph", name: "Heading and text", build: () => [words(0, 0, 320, "A clear heading", 28, { bold: true }), words(0, 46, 320, "A few lines of text show how much\nroom the words will need.", 16, { textColour: GREY })] },
  { id: "dialog", name: "Dialog", build: () => [box(0, 0, 340, 200), words(12, 20, 316, "Are you sure?", 20, { bold: true }), words(12, 56, 316, "Say what will happen next.", 16, { textColour: GREY }), button(20, 132, 140, "Cancel", { fill: "#ffffff", textColour: INK, stroke: LINE }), button(180, 132, 140, "Go on")] },
];

/** Gives the parts of one thing a common group, so they move as one. */
export const grouped = (group: string, items: NewItem[]): NewItem[] => items.map((item) => ({ ...item, group }));

/** Screens next to each other, with their contents placed inside. */
export function screens(size: { w: number; h: number }, list: { id: string; name: string; content: NewItem[] }[]): NewItem[] {
  return list.flatMap(({ id, name, content }, i) => {
    const left = i * (size.w + 80);
    return [{ kind: "frame", id, x: left, y: 0, ...size, text: name }, ...content.map((item) => ({ ...item, x: (item as { x: number }).x + left }) as NewItem)];
  });
}

export const text = words;
