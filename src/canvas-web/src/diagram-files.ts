import { MAX_DIAGRAM_TEXT, moveDiagram, type BoardItem } from "board-model";
import { boardItems, diagramItems } from "./diagram-items.ts";
import { framePages } from "./drawn-page.ts";

/** Diagrams in files from other tools (ADR-0151). The page reads them itself, and sends none of them on. */
const MAX_FILE = 20_000_000;
const TEXT = /\.(?:mmd|mermaid|puml|plantuml|iuml|pu|wsd)$/i;
const DRAWN = /\.(?:drawio|dio|vsdx|drawio\.(?:xml|svg))$/i;
const OLD = /\.(?:vsd|vsdm|lucid|graffle)$/i;
export const DIAGRAM_TYPES = ".mmd,.mermaid,.puml,.plantuml,.drawio,.dio,.vsdx";

/** The files of diagrams among some files. An XML file may come from draw.io. */
export const diagramFiles = (files: Iterable<File>): File[] => [...files].filter(({ name }) => TEXT.test(name) || DRAWN.test(name) || OLD.test(name) || /\.xml$/i.test(name));

/** The objects of a diagram file, or why the page can't read it. */
export async function readDiagramFile(file: File): Promise<{ items: BoardItem[] } | { problem: string }> {
  if (file.size > MAX_FILE) return { problem: "it is over 20 MB" };
  if (OLD.test(file.name)) return { problem: "save it as .vsdx or .drawio first" };
  try {
    if (TEXT.test(file.name)) {
      const text = await file.text();
      return text.length > MAX_DIAGRAM_TEXT ? { problem: `it holds more than ${MAX_DIAGRAM_TEXT} characters` } : diagramItems(text);
    }
    // Most boards never open such a file, so its reader loads with the first one.
    const pages = /\.vsdx$/i.test(file.name)
      ? await (await import("./visio-file.ts")).readVisio(new Uint8Array(await file.arrayBuffer()))
      : await (await import("./drawio-file.ts")).readDrawio(await file.text());
    const items = boardItems(framePages(pages, moveDiagram));
    return items.length ? { items } : { problem: "it holds no objects" };
  } catch (error) {
    return { problem: error instanceof Error && error.constructor === Error ? error.message : "it is damaged" };
  }
}
