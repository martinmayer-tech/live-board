import type { ShapeName } from "board-model";

/** The shapes by what people draw with them, each with its name. A page shows them in this order (ADR-0144). */
const GROUPS = {
  Basic: {
    rect: "Rectangle", round: "Rounded rectangle", ellipse: "Ellipse", diamond: "Diamond", triangle: "Triangle", rightTriangle: "Right triangle",
    parallelogram: "Parallelogram", trapezoid: "Trapezoid", pentagon: "Pentagon", hexagon: "Hexagon", octagon: "Octagon", plus: "Cross",
    star: "Star", heart: "Heart", arrow: "Block arrow", arrowBoth: "Block arrow both ways", chevron: "Chevron", speech: "Speech bubble",
    cloud: "Cloud", tape: "Tape",
  },
  Flowchart: {
    process: "Predefined process", document: "Document", documents: "Documents", cylinder: "Cylinder", storedData: "Stored data", internalStorage: "Internal storage",
    manualInput: "Manual input", manualStep: "Manual step", delay: "Delay", display: "Display", offPage: "Off-page link", cutCorner: "Card",
    paperTape: "Paper tape", junction: "Summing junction", joinOr: "Or",
  },
  "Process (BPMN)": {
    eventMiddle: "Event on the way", eventEnd: "End event", eventMessage: "Message event", eventTimer: "Timer event",
    gatewayOnly: "Gateway: one path", gatewayAll: "Gateway: all paths", gatewayAny: "Gateway: any paths", noteCorner: "Data object or note",
  },
  "Software (UML)": { classBox: "Class with parts", package: "Package", component: "Component", cube: "Node", person: "Person" },
  Network: { server: "Server", laptop: "Laptop", phone: "Phone", monitor: "Screen", firewall: "Firewall", router: "Router" },
} as const satisfies Record<string, Partial<Record<ShapeName, string>>>;

export const SHAPE_GROUPS = Object.entries(GROUPS).map(([title, shapes]) => ({ title, shapes: Object.keys(shapes) as ShapeName[] }));
export const SHAPE_LABELS: Readonly<Record<ShapeName, string>> = Object.assign({}, ...Object.values(GROUPS)) as Record<ShapeName, string>;
