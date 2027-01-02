/** Rows of a spreadsheet as text (ADR-0152). */
export const MAX_CSV_TEXT = 5_000_000;
export const MAX_CSV_ROWS = 5000;
const MARK = /^'(?=[=+\-@])/;
/** A spreadsheet runs a cell that starts with one of these signs. A number stays as it is. */
const RUNS = /^(?:[=+@]|-(?!\d+(?:\.\d+)?$))/;

/** The sign between the cells: the one that the first row has most often, outside quotes. */
function signOf(text: string): string {
  const counts = new Map([[",", 0], [";", 0], ["\t", 0]]);
  let quoted = false;
  for (const letter of text) {
    if (letter === '"') quoted = !quoted;
    else if (quoted) continue;
    else if (letter === "\n" || letter === "\r") break;
    else if (counts.has(letter)) counts.set(letter, (counts.get(letter) as number) + 1);
  }
  return [...counts].reduce((best, next) => (next[1] > best[1] ? next : best))[0];
}

/** The rows of a CSV text, without blank ones, each as long as the longest. It reads commas, semicolons, and tabs. */
export function readCsv(whole: string): string[][] {
  // Some programs name the sign in a first line of its own.
  const named = /^\ufeff?sep=([,;\t])\r?\n/i.exec(whole);
  const text = named ? whole.slice(named[0].length) : whole.replace(/^\ufeff/, "");
  const sign = named?.[1] ?? signOf(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const endCell = () => {
    row.push(cell.trim().replace(MARK, ""));
    cell = "";
  };
  const endRow = () => {
    endCell();
    if (row.some(Boolean)) rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length && rows.length < MAX_CSV_ROWS; i++) {
    const letter = text[i] as string;
    if (quoted) {
      if (letter !== '"') cell += letter;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (letter === '"' && cell.trim() === "") {
      cell = "";
      quoted = true;
    } else if (letter === sign) endCell();
    else if (letter === "\n" || letter === "\r") endRow();
    else cell += letter;
  }
  if (rows.length < MAX_CSV_ROWS) endRow();
  const width = rows.reduce((most, { length }) => Math.max(most, length), 0);
  return rows.map((cells) => Array.from({ length: width }, (_, i) => cells[i]?.replace(/\r\n?/g, "\n") ?? ""));
}

const writeCell = (cell: string): string => {
  const safe = RUNS.test(cell) ? `'${cell}` : cell;
  return /[",;\t\r\n]|^\s|\s$/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

/** Rows as CSV, with a mark at the start that tells a spreadsheet about the letters. */
export const writeCsv = (rows: readonly (readonly string[])[]): string => `\ufeff${rows.map((row) => row.map(writeCell).join(",")).join("\r\n")}\r\n`;
