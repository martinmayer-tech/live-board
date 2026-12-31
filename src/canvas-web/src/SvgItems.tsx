import type { BoardItem } from "board-model";
import { createElement, type ReactNode } from "react";
import { itemSvg, type AddressOf, type SvgNode } from "./item-svg.ts";
import { measureText } from "./item-text.ts";

const draw = (node: SvgNode, key: number): ReactNode => createElement(node.tag, { ...node.attrs, key }, node.text, ...(node.children ?? []).map(draw));

/** Board items as SVG elements, in world units. */
export function SvgItems({ items, addressOf }: { items: readonly BoardItem[]; addressOf?: AddressOf }) {
  return items.map((item) => <g key={item.id}>{itemSvg(item, measureText, addressOf).map(draw)}</g>);
}
