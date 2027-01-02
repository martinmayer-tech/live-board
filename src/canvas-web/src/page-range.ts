/** More pages would fill a board, and pass the limit of the server for a minute. */
export const MAX_PAGES = 50;

/** The pages that words such as "1-3, 7" name, in their order on paper. Undefined for words that name none. */
export function pagesOf(text: string, count: number): number[] | undefined {
  const pages = new Set<number>();
  for (const part of text.replace(/\s*([-–])\s*/g, "$1").split(/[,;\s]+/).filter(Boolean)) {
    const [, from, dash, to] = /^(\d+)?([-–])?(\d+)?$/.exec(part) ?? [];
    if (!from && !to) return undefined;
    const first = Number(from ?? 1);
    const last = dash ? Number(to ?? count) : first;
    if (first < 1 || first > count || last < first) return undefined;
    for (let page = first; page <= Math.min(last, count); page++) pages.add(page);
  }
  return pages.size ? [...pages].sort((a, b) => a - b) : undefined;
}

/** The shortest words for some pages. */
export function rangeOf(pages: readonly number[]): string {
  const runs: [number, number][] = [];
  for (const page of [...pages].sort((a, b) => a - b)) {
    const last = runs.at(-1);
    if (last && page === last[1] + 1) last[1] = page;
    else runs.push([page, page]);
  }
  return runs.map(([from, to]) => (from === to ? `${from}` : `${from}-${to}`)).join(", ");
}
