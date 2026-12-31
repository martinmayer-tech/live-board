/** How text sits in an item. The canvas, the text editor, and the SVG drawing all read these. */
export const FONT = "system-ui, sans-serif";
export const LINE_HEIGHT = 1.3;
export const NOTE_LINE_HEIGHT = 1.2;
export const LABEL_PADDING = 8;
export const FRAME_TITLE_COLOUR = "#5b616b";

/** The width of a line of text, in world units. */
export type Measure = (text: string, fontSize: number, bold: boolean, italic?: boolean) => number;

/** Breaks text at spaces to fit a width. A word that is too long breaks where it must. */
export function wrapText(text: string, width: number, measure: (text: string) => number): string[] {
  return text.split("\n").flatMap((paragraph) => {
    const lines: string[] = [];
    let line = "";
    for (const word of paragraph.split(/(?<=\s)/)) {
      if (measure((line + word).trimEnd()) <= width) {
        line += word;
        continue;
      }
      if (line) lines.push(line.trimEnd());
      line = "";
      for (const letter of word) {
        if (line && measure((line + letter).trimEnd()) > width) {
          lines.push(line);
          line = "";
        }
        line += letter;
      }
    }
    return [...lines, line.trimEnd()];
  });
}

let context: CanvasRenderingContext2D | null | undefined;

/** Measures with the font of the browser. A browser without a canvas gets an estimate. */
export const measureText: Measure = (text, fontSize, bold, italic = false) => {
  context ??= document.createElement("canvas").getContext("2d");
  if (!context) return text.length * fontSize * 0.55;
  context.font = `${italic ? "italic " : ""}${bold ? 700 : 400} ${fontSize}px ${FONT}`;
  return context.measureText(text).width;
};
