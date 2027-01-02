import { parseDoc, type DocBlock, type TextRun } from "board-model";
import type { ReactNode } from "react";

/** The words of a line with their looks. An address opens in a new tab, which learns nothing about the board. */
function Words({ runs }: { runs: readonly TextRun[] }) {
  return runs.map(({ text, bold, italic, code, strike, href }, i) => {
    let words: ReactNode = text;
    if (code) words = <code>{words}</code>;
    if (strike) words = <s>{words}</s>;
    if (italic) words = <em>{words}</em>;
    if (bold) words = <strong>{words}</strong>;
    return href ? <a key={i} href={href} target="_blank" rel="noopener noreferrer">{words}</a> : <span key={i}>{words}</span>;
  });
}

type Item = Extract<DocBlock, { kind: "item" }>;
type OnTick = (line: number) => void;

/** A list with the deeper lists inside its lines. */
function List({ items, onTick }: { items: readonly Item[]; onTick?: OnTick | undefined }) {
  const level = Math.min(...items.map((item) => item.level));
  const groups: { item: Item | undefined; inner: Item[] }[] = [];
  for (const item of items) {
    const last = groups.at(-1);
    if (item.level === level) groups.push({ item, inner: [] });
    else if (last) last.inner.push(item);
    else groups.push({ item: undefined, inner: [item] });
  }
  const numbered = groups.some(({ item }) => item && item.mark !== "•");
  const Tag = numbered ? "ol" : "ul";
  return (
    <Tag {...(numbered ? { start: Number.parseInt(groups[0]?.item?.mark ?? "1", 10) } : {})}>
      {groups.map(({ item, inner }, i) => (
        <li key={i} className={item?.done === undefined ? undefined : "doc-task"}>
          {item?.done === undefined ? item && <Words runs={item.runs} /> : (
            <label>
              <input type="checkbox" checked={item.done} disabled={!onTick} onChange={() => onTick?.(item.line)} />
              <span><Words runs={item.runs} /></span>
            </label>
          )}
          {inner.length > 0 && <List items={inner} onTick={onTick} />}
        </li>
      ))}
    </Tag>
  );
}

/** True for lines that belong to one list: both have numbers, or neither has. */
const alike = (a: Item, b: Item): boolean => b.level > 0 || (a.mark === "•") === (b.mark === "•");

/** A document to read, with real headings, lists, and tables (ADR-0149). */
export function DocPage({ text, onTick }: { text: string; onTick?: OnTick | undefined }) {
  const parts: ReactNode[] = [];
  let list: Item[] = [];
  let words: TextRun[][] = [];
  const key = () => parts.length;
  const close = () => {
    if (list.length) parts.push(<List key={key()} items={list} onTick={onTick} />);
    if (words.length) parts.push(<p key={key()}>{words.map((runs, i) => <span key={i} className="doc-line"><Words runs={runs} /></span>)}</p>);
    list = [];
    words = [];
  };
  for (const block of parseDoc(text)) {
    if (block.kind === "item") {
      if (words.length || (list[0] && !alike(list[0], block))) close();
      list.push(block);
      continue;
    }
    if (block.kind === "text") {
      if (list.length) close();
      words.push(block.runs);
      continue;
    }
    close();
    if (block.kind === "heading") {
      // The window has the first heading of the page.
      const Tag = `h${block.level + 1}` as "h2" | "h3" | "h4";
      parts.push(<Tag key={key()} className={`doc-h${block.level}`}><Words runs={block.runs} /></Tag>);
    } else if (block.kind === "quote") parts.push(<blockquote key={key()}><Words runs={block.runs} /></blockquote>);
    else if (block.kind === "code") parts.push(<pre key={key()} tabIndex={0}><code>{block.text}</code></pre>);
    else if (block.kind === "rule") parts.push(<hr key={key()} />);
    else if (block.kind === "table") {
      const [head = [], ...rows] = block.rows;
      parts.push(
        <div key={key()} className="doc-table">
          <table>
            <thead><tr>{head.map((cell, i) => <th key={i} scope="col"><Words runs={cell} /></th>)}</tr></thead>
            <tbody>{rows.map((row, r) => <tr key={r}>{row.map((cell, i) => <td key={i}><Words runs={cell} /></td>)}</tr>)}</tbody>
          </table>
        </div>,
      );
    }
  }
  close();
  return <article className="doc-page">{parts}</article>;
}
