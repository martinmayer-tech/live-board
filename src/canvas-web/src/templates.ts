import { button, card, field, grouped, picture, row, screens, tabBar, text as words, topBar, type Part } from "./wireframes.ts";
import { addItem, listItems, type BoardItem, type NewItem, type ShapeName } from "board-model";
import * as Y from "yjs";

/** Ready boards for common sessions (ADR-0115). Each one is a frame with regions, prompts, and a few example notes. */
export const TEMPLATE_GROUPS = ["Retrospectives", "Strategy", "Design", "Planning", "Alignment", "Diagrams", "Prototypes"] as const;
export type TemplateGroup = (typeof TEMPLATE_GROUPS)[number];
export interface Template {
  id: string;
  name: string;
  group: TemplateGroup;
  /** One sentence on when to use it. */
  use: string;
  build(): NewItem[];
}

const YELLOW = "#ffe58a";
const PINK = "#ffb8c6";
const BLUE = "#b5d6ff";
const GREEN = "#bfeaa5";
const PURPLE = "#d9c2ff";
const ORANGE = "#ffc9a3";
const TEAL = "#a8ebe0";
const PALE: Record<string, string> = {
  [YELLOW]: "#fff8e1", [PINK]: "#fdeef1", [BLUE]: "#eaf3ff", [GREEN]: "#eef9e8", [PURPLE]: "#f4eeff", [ORANGE]: "#fff1e6", [TEAL]: "#e6faf6",
};

const PAD = 40;
const GAP = 24;
const HEAD = 96;

interface Region {
  title: string;
  prompt: string;
  colour: string;
  notes?: string[];
}

const text = (x: number, y: number, w: number, value: string, fontSize = 16, extra: object = {}): NewItem => ({ kind: "text", x, y, w, h: Math.ceil(value.split("\n").length * fontSize * 1.3), text: value, fontSize, ...extra });
const note = (x: number, y: number, colour: string, value = "", w = 160, h = 96): NewItem => ({ kind: "note", x, y, w, h, colour, text: value });
const shape = (kind: ShapeName, x: number, y: number, w: number, h: number, value = "", extra: object = {}): NewItem => ({ kind: "shape", shape: kind, x, y, w, h, text: value, ...extra });
const panel = (x: number, y: number, w: number, h: number, colour: string): NewItem => shape("round", x, y, w, h, "", { fill: PALE[colour] ?? "#ffffff", stroke: "none" });
const join = (from: string, to: string, extra: object = {}): NewItem => ({ kind: "connector", from, to, fromX: 0, fromY: 0, toX: 0, toY: 0, ...extra });

function frame(title: string, w: number, h: number, content: NewItem[]): NewItem[] {
  return [{ kind: "frame", x: 0, y: 0, w, h, text: title }, text(PAD, 28, w - 2 * PAD, title, 32, { bold: true }), ...content];
}

function region(x: number, y: number, w: number, h: number, { title, prompt, colour, notes = [] }: Region): NewItem[] {
  const perRow = Math.max(1, Math.floor((w - GAP) / (160 + 12)));
  return [
    panel(x, y, w, h, colour),
    text(x + 12, y + 14, w - 24, title, 20, { bold: true }),
    text(x + 12, y + 44, w - 24, prompt, 14, { textColour: "#5b6168" }),
    ...notes.map((value, i) => note(x + 20 + (i % perRow) * 172, y + 92 + Math.floor(i / perRow) * 108, colour, value)),
  ];
}

/** Regions side by side, or in rows of `perRow`. */
function regions(title: string, list: Region[], perRow = list.length, size = { w: 380, h: 520 }): NewItem[] {
  const rows = Math.ceil(list.length / perRow);
  const w = 2 * PAD + perRow * size.w + (perRow - 1) * GAP;
  const h = HEAD + rows * size.h + (rows - 1) * GAP + PAD;
  return frame(title, w, h, list.flatMap((entry, i) => region(PAD + (i % perRow) * (size.w + GAP), HEAD + Math.floor(i / perRow) * (size.h + GAP), size.w, size.h, entry)));
}

const HALF = { w: 480, h: 300 };

/** A two by two field with named axes. */
function matrix(title: string, across: [string, string, string], down: [string, string, string], cells: [string, string][]): NewItem[] {
  const [left, top, w, h] = [PAD + 60, HEAD, 460, 300];
  return frame(title, left + 2 * w + GAP + PAD, top + 2 * h + GAP + 80, [
      ...cells.flatMap(([name, colour], i) => {
        const [x, y] = [left + (i % 2) * (w + GAP), top + Math.floor(i / 2) * (h + GAP)];
        return [panel(x, y, w, h, colour), text(x + 12, y + 14, w - 24, name, 20, { bold: true })];
      }),
      text(PAD - 20, top, 80, down[1], 14), text(PAD - 20, top + 2 * h, 80, down[2], 14),
      text(PAD - 20, top + h, 80, down[0], 16, { bold: true }),
      text(left, top + 2 * h + GAP + 16, 120, across[1], 14), text(left + 2 * w + GAP - 120, top + 2 * h + GAP + 16, 120, across[2], 14, { align: "right" }),
      text(left + w - 88, top + 2 * h + GAP + 16, 200, across[0], 16, { bold: true, align: "center" }),
    ]);
}

/** A table with a name for each column and row, and an empty note in the first cells. */
function table(title: string, columns: string[], rows: [string, string][], size = { w: 200, h: 130 }): NewItem[] {
  const left = PAD + 160;
  return frame(title, left + columns.length * size.w + PAD, HEAD + 48 + rows.length * (size.h + 12) + PAD, [
      ...columns.map((name, i) => text(left + i * size.w, HEAD, size.w - 12, name, 18, { bold: true, align: "center" })),
      ...rows.flatMap(([name, colour], r) => {
        const y = HEAD + 48 + r * (size.h + 12);
        return [
          panel(PAD, y, 160 + columns.length * size.w, size.h, colour),
          text(PAD + 8, y + 14, 144, name, 16, { bold: true }),
          ...columns.map((_, i) => note(left + i * size.w + 14, y + 17, colour)),
        ];
      }),
    ]);
}

function flowchart(): NewItem[] {
  const step = (id: string, kind: ShapeName, x: number, y: number, value: string, fill: string) => ({ ...shape(kind, x, y, 180, 90, value, { fill }), id }) as NewItem;
  return frame("Flowchart", 1080, 500, [
    step("start", "round", 60, 140, "Start", GREEN), step("read", "parallelogram", 310, 140, "Get the request", BLUE), step("check", "diamond", 560, 140, "Is it complete?", YELLOW),
    step("work", "rect", 840, 140, "Do the work", "#ffffff"), step("ask", "rect", 560, 340, "Ask for more", PINK), step("done", "round", 840, 340, "Done", GREEN),
    join("start", "read"), join("read", "check"), join("check", "work", { text: "Yes" }), join("check", "ask", { text: "No" }), join("ask", "read", { fromSide: "left", toSide: "bottom" }), join("work", "done"),
  ]);
}

function orgChart(): NewItem[] {
  const person = (id: string, x: number, y: number, value: string, fill: string) => ({ ...shape("round", x, y, 200, 80, value, { fill }), id }) as NewItem;
  const under = (from: string, to: string) => join(from, to, { fromSide: "bottom", toSide: "top", endHead: "none" });
  return frame("Organisation chart", 1080, 600, [
    person("lead", 440, 120, "Lead", PURPLE),
    ...["Design", "Engineering", "Operations"].flatMap((team, i) => [person(`t${i}`, 100 + i * 340, 290, team, BLUE), person(`p${i}`, 100 + i * 340, 450, "Name", "#ffffff"), under("lead", `t${i}`), under(`t${i}`, `p${i}`)]),
  ]);
}

/** The branches stand where the layout puts them, so new ones keep the map in order (ADR-0138). */
function mindMap(): NewItem[] {
  const idea = (id: string, x: number, y: number, value: string, fill: string, kind: ShapeName = "round") => ({ ...shape(kind, x, y, 180, 70, value, { fill }), id }) as NewItem;
  const spots: [number, number, string][] = [[190, 211, YELLOW], [190, 305, PINK], [190, 399, ORANGE], [750, 211, BLUE], [750, 305, GREEN], [750, 399, TEAL]];
  return frame("Mind map", 1120, 640, [
    { ...shape("ellipse", 450, 280, 220, 120, "Main idea", { fill: PURPLE, fontSize: 20, bold: true }), id: "main" },
    ...spots.flatMap(([x, y, fill], i) => [idea(`i${i}`, x, y, `Branch ${i + 1}`, fill), join("main", `i${i}`, { route: "curved", endHead: "none", fromSide: x < 450 ? "left" : "right", toSide: x < 450 ? "right" : "left" })]),
  ]);
}

function sailboat(): NewItem[] {
  return frame("Sailboat retrospective", 1240, 760, [
    ...region(PAD, HEAD, 360, 300, { title: "Wind", prompt: "What pushes us forward?", colour: GREEN, notes: [""] }),
    ...region(840, HEAD, 360, 300, { title: "Island", prompt: "Where do we want to be?", colour: YELLOW, notes: [""] }),
    ...region(PAD, 420, 360, 300, { title: "Anchor", prompt: "What holds us back?", colour: PINK, notes: [""] }),
    ...region(840, 420, 360, 300, { title: "Rocks", prompt: "What risks lie ahead?", colour: ORANGE, notes: [""] }),
    shape("triangle", 530, 200, 180, 220, "", { fill: "#ffffff" }), shape("parallelogram", 480, 440, 280, 80, "Our team", { fill: BLUE }),
  ]);
}

const now = (title: string, prompt: string, colour: string, notes: string[] = [""]): Region => ({ title, prompt, colour, notes });

const PHONE = { w: 390, h: 844 };
const withLink = (link: string, items: NewItem[]): NewItem[] => items.map((item) => ({ ...item, link }) as NewItem);

function mobileApp(): NewItem[] {
  const tabs = (chosen: number) => {
    const [home, ...rest] = tabBar(0, 788, 390, ["Home", "Search", "Profile"], chosen);
    return [...withLink("home", home ? [home] : []), ...rest];
  };
  return screens(PHONE, [
    { id: "sign-in", name: "Sign in", content: [
      ...grouped("logo", picture(135, 120, 120, 120)), words(20, 270, 350, "Welcome", 32, { bold: true, align: "center" }),
      field(24, 360, 342, "Email"), field(24, 424, 342, "Password"), button(24, 500, 342, "Sign in", { link: "home" }),
    ] },
    { id: "home", name: "Home", content: [
      ...topBar(0, 0, 390, "Home"), field(16, 72, 358, "Search"),
      ...["First", "Second", "Third", "Fourth"].flatMap((title, i) => grouped(`row${i}`, row(16, 140 + i * 80, 358, title, { link: "detail" }))), ...tabs(0),
    ] },
    { id: "detail", name: "Detail", content: [
      ...topBar(0, 0, 390, "First"), words(4, 14, 90, "‹ Back", 16, { textColour: "#2f5bd3", link: "home" }), ...grouped("photo", picture(0, 56, 390, 260)),
      words(16, 340, 358, "First", 28, { bold: true }), words(16, 390, 358, "Say what a person learns here,\nand what they can do next."), button(24, 700, 342, "Done", { link: "home" }), ...tabs(-1),
    ] },
  ]);
}

function website(): NewItem[] {
  const menu = () => [
    ...topBar(0, 0, 1280, ""), words(32, 16, 160, "Company", 20, { bold: true, link: "start" }),
    words(960, 18, 100, "Start", 16, { link: "start" }), words(1080, 18, 120, "Contact", 16, { link: "contact" }),
  ];
  return screens({ w: 1280, h: 800 }, [
    { id: "start", name: "Start page", content: [
      ...menu(), words(72, 150, 560, "Say what you do\nin one line", 48, { bold: true }), words(72, 300, 520, "Then say who it is for, and why they should care.", 20), button(80, 380, 200, "Get in touch", { link: "contact" }),
      ...grouped("hero", picture(700, 130, 500, 330)), ...["One", "Two", "Three"].flatMap((title, i) => grouped(`card${i}`, card(80 + i * 380, 520, 360, title))),
    ] },
    { id: "contact", name: "Contact page", content: [
      ...menu(), words(432, 130, 416, "Contact", 40, { bold: true }), field(440, 220, 400, "Name"), field(440, 288, 400, "Email"), field(440, 356, 400, "Message"), button(440, 440, 200, "Send", { link: "start" }),
    ] },
  ]);
}

/** Columns that give a task its status (ADR-0136). */
function kanban(): NewItem[] {
  const [w, h] = [288, 560];
  const tasks: [string, string[]][] = [["To do", ["Write what to do", "Name the person and the day"]], ["Doing", ["Drag a task to the next column"]], ["Review", []], ["Done", []]];
  return frame("Kanban board", 2 * PAD + tasks.length * w + (tasks.length - 1) * GAP, HEAD + 28 + h + PAD, tasks.flatMap(([title, cards], i): NewItem[] => {
    const x = PAD + i * (w + GAP);
    const status = (["todo", "doing", "review", "done"] as const)[i] ?? "todo";
    return [{ kind: "frame", x, y: HEAD + 28, w, h, text: title, fill: "#f1f1ee" }, ...cards.map((value, n): NewItem => ({ kind: "card", x: x + GAP, y: HEAD + 28 + GAP + n * 140, w: 240, h: 116, text: value, status }))];
  }));
}

/** Every template, in the order of the gallery. */
export const allTemplates = (): readonly Template[] => [
  { id: "start-stop-continue", name: "Start, stop, continue", group: "Retrospectives", use: "Agree on changes after a sprint or a project.", build: () => regions("Start, stop, continue", [now("Start", "What should we begin?", GREEN), now("Stop", "What should we end?", PINK), now("Continue", "What works, and stays?", BLUE), now("Actions", "Who does what, and by when?", YELLOW)]) },
  { id: "mad-sad-glad", name: "Mad, sad, glad", group: "Retrospectives", use: "Talk about how the work felt.", build: () => regions("Mad, sad, glad", [now("Mad", "What made you angry?", PINK), now("Sad", "What let you down?", BLUE), now("Glad", "What made you happy?", GREEN)]) },
  { id: "four-ls", name: "4 Ls", group: "Retrospectives", use: "Look back on what a team learned.", build: () => regions("4 Ls retrospective", [now("Liked", "What went well?", GREEN), now("Learned", "What do we know now?", BLUE), now("Lacked", "What was missing?", ORANGE), now("Longed for", "What do we wish we had?", PURPLE)], 2, HALF) },
  { id: "sailboat", name: "Sailboat", group: "Retrospectives", use: "See goals, help, and risks in one picture.", build: sailboat },
  { id: "swot", name: "SWOT", group: "Strategy", use: "Weigh what is inside and outside your control.", build: () => regions("SWOT analysis", [now("Strengths", "What do we do better than others?", GREEN), now("Weaknesses", "Where do we fall short?", PINK), now("Opportunities", "Which changes could help us?", BLUE), now("Threats", "Which changes could harm us?", ORANGE)], 2, HALF) },
  { id: "impact-effort", name: "Impact and effort", group: "Strategy", use: "Choose what to do first.", build: () => matrix("Impact and effort", ["Effort", "Low", "High"], ["Impact", "High", "Low"], [["Quick wins", GREEN], ["Big projects", BLUE], ["Fill-ins", YELLOW], ["Time sinks", PINK]]) },
  { id: "business-model", name: "Business model", group: "Strategy", use: "Describe how an organisation makes and delivers value.", build: () => regions("Business model", [now("Customers", "Who do we serve?", YELLOW), now("Value", "Which problem do we solve?", GREEN), now("Channels", "How do we reach people?", BLUE), now("Relationships", "How do we keep them?", PURPLE), now("Income", "What do people pay for?", TEAL), now("Resources", "What do we need?", ORANGE), now("Activities", "What must we do well?", PINK), now("Partners and costs", "Who helps, and what does it cost?", YELLOW)], 4, { w: 380, h: 300 }) },
  { id: "okrs", name: "Goals and key results", group: "Strategy", use: "Tie each goal to a number that shows progress.", build: () => table("Goals and key results", ["Goal", "Key result 1", "Key result 2", "Key result 3"], [["Goal 1", PURPLE], ["Goal 2", BLUE], ["Goal 3", TEAL]]) },
  { id: "journey-map", name: "User journey", group: "Design", use: "Follow one person through each step.", build: () => table("User journey", ["Discover", "Consider", "Start", "Use", "Return"], [["Does", BLUE], ["Thinks", YELLOW], ["Feels", PINK], ["Ideas", GREEN]]) },
  { id: "empathy-map", name: "Empathy map", group: "Design", use: "Share what you know about a user.", build: () => regions("Empathy map", [now("Says", "What did you hear?", YELLOW), now("Thinks", "What matters to them?", BLUE), now("Does", "What did you see them do?", GREEN), now("Feels", "What worries or excites them?", PINK)], 2, HALF) },
  { id: "how-might-we", name: "How might we", group: "Design", use: "Turn a problem into questions and ideas.", build: () => regions("How might we", [now("Problem", "What did we learn?", PINK), now("How might we...", "Write each problem as a question.", YELLOW, ["How might we ", "How might we "]), now("Ideas", "One idea on each note.", GREEN, ["", "", ""]), now("Try first", "Which one can we test this week?", BLUE)]) },
  { id: "crazy-eights", name: "Crazy eights", group: "Design", use: "Sketch eight ideas in eight minutes.", build: () => regions("Crazy eights", Array.from({ length: 8 }, (_, i) => ({ title: `Idea ${i + 1}`, prompt: "One minute", colour: [YELLOW, BLUE, GREEN, PINK][i % 4] as string })), 4, { w: 300, h: 260 }) },
  { id: "kanban", name: "Kanban board", group: "Planning", use: "See what waits, moves, and is done.", build: kanban },
  { id: "roadmap", name: "Now, next, later", group: "Planning", use: "Share direction without promising dates.", build: () => table("Now, next, later", ["Now", "Next", "Later"], [["Theme 1", BLUE], ["Theme 2", GREEN], ["Theme 3", ORANGE]], { w: 260, h: 130 }) },
  { id: "kickoff", name: "Project kickoff", group: "Planning", use: "Start a project with one shared picture.", build: () => regions("Project kickoff", [now("Why", "Which problem do we solve?", YELLOW), now("Done means", "How will we know it worked?", GREEN), now("People", "Who does what?", BLUE), now("In and out", "What do we leave out?", PURPLE), now("Risks", "What could go wrong?", PINK), now("Next steps", "What happens this week?", TEAL)], 3, HALF) },
  { id: "decision", name: "Decision", group: "Alignment", use: "Compare options and record why you chose one.", build: () => table("Decision", ["Option A", "Option B", "Option C"], [["For", GREEN], ["Against", PINK], ["Unknown", YELLOW], ["Agreement", BLUE]], { w: 260, h: 130 }) },
  { id: "agreement", name: "Agreement scale", group: "Alignment", use: "See how far each person backs a proposal.", build: () => regions("Agreement scale", [now("1. No", "I can't support this.", PINK), now("2. Doubts", "We must change something first.", ORANGE), now("3. I can live with it", "I won't stand in the way.", YELLOW), now("4. Yes", "I support this.", BLUE), now("5. Fully", "I will help to make it happen.", GREEN)], 5) },
  { id: "stakeholders", name: "Stakeholder map", group: "Alignment", use: "Decide who to involve, and how closely.", build: () => matrix("Stakeholder map", ["Interest", "Low", "High"], ["Influence", "High", "Low"], [["Keep satisfied", YELLOW], ["Work closely with", GREEN], ["Watch", BLUE], ["Keep informed", PURPLE]]) },
  { id: "working-agreement", name: "Working agreement", group: "Alignment", use: "Write down how the team wants to work.", build: () => regions("Working agreement", [now("We meet", "When, and for how long?", BLUE), now("We talk", "Where, and how fast do we answer?", GREEN), now("We decide", "Who decides what?", YELLOW), now("We disagree", "What do we do then?", PINK)], 2, HALF) },
  { id: "flowchart", name: "Flowchart", group: "Diagrams", use: "Show steps and choices.", build: flowchart },
  { id: "org-chart", name: "Organisation chart", group: "Diagrams", use: "Show who works with whom.", build: orgChart },
  { id: "mind-map", name: "Mind map", group: "Diagrams", use: "Branch out from one idea.", build: mindMap },
  { id: "mobile-app", name: "Mobile app", group: "Prototypes", use: "Play three linked phone screens, and change them.", build: mobileApp },
  { id: "website", name: "Website", group: "Prototypes", use: "Play a start page and a contact page.", build: website },
];

const built = new Map<string, readonly BoardItem[]>();

/** The items of a template, checked and placed by the same rules as a board. */
export const templateItems = (template: Template): readonly BoardItem[] => itemsOf(`template:${template.id}`, () => template.build());

/** The items of a part of a screen, in one group. */
export const partItems = (part: Part): readonly BoardItem[] => itemsOf(`part:${part.id}`, () => {
  const items = part.build();
  return items.length > 1 ? grouped("part", items) : items;
});

function itemsOf(key: string, build: () => NewItem[]): readonly BoardItem[] {
  const known = built.get(key);
  if (known) return known;
  const doc = new Y.Doc();
  for (const [z, item] of build().entries()) addItem(doc, { ...item, z });
  const items = listItems(doc);
  doc.destroy();
  built.set(key, items);
  return items;
}

/** The templates whose name, group, or use holds every word of the search. */
export function findTemplates(search: string): Template[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return allTemplates().filter(({ name, group, use }) => words.every((word) => `${name} ${group} ${use}`.toLowerCase().includes(word)));
}
