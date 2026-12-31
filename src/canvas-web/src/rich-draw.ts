import { Container, Graphics, Text, type TextStyleOptions } from "pixi.js";
import { FONT } from "./item-text.ts";
import { LINK_COLOUR, type RichLayout } from "./rich-layout.ts";

/** Several drawn texts that the board sharpens, hides, and moves as one. */
export class TextStack extends Container {
  /** True once it holds letters. */
  readonly text: boolean;
  private readonly parts: readonly (Text | TextStack)[];

  constructor(parts: readonly (Text | TextStack)[], lines?: Graphics) {
    super();
    this.parts = parts;
    this.text = parts.some((part) => Boolean(part.text));
    if (lines) this.addChild(lines);
    if (parts.length) this.addChild(...parts);
  }

  set resolution(value: number) {
    for (const part of this.parts) part.resolution = value;
  }
}

/** True for what the board treats as the text of an object. */
export const isText = (view: Container | undefined): view is Text | TextStack => view instanceof Text || view instanceof TextStack;

/** Draws a layout from its top left corner. Links get another colour and a line below. */
export function drawRich({ lines }: RichLayout, look: { fontSize: number; bold: boolean; colour: string | number; lineHeight: number }, resolution: number): TextStack {
  const underlines = new Graphics();
  const parts = lines.flatMap((line, index) =>
    line.map(({ text, x, w, bold, italic, href }) => {
      const y = index * look.lineHeight;
      const fill = href ? LINK_COLOUR : look.colour;
      if (href) underlines.rect(x, y + look.lineHeight / 2 + look.fontSize * 0.45, w, Math.max(0.5, look.fontSize / 16)).fill(fill);
      const style: TextStyleOptions = {
        fontSize: look.fontSize, fontFamily: FONT, fill, lineHeight: look.lineHeight,
        fontWeight: look.bold || bold ? "700" : "400", fontStyle: italic ? "italic" : "normal",
      };
      return new Text({ text, style, x, y, resolution, roundPixels: true });
    }),
  );
  return new TextStack(parts, underlines);
}
