/** A small hook runtime with React's dependency rules, for tests. The node test run has no DOM. */
interface Slot {
  value?: unknown;
  deps?: readonly unknown[] | undefined;
  cleanup?: (() => void) | undefined;
}
const runtime = { slots: [] as Slot[], index: 0, effects: [] as Array<() => void> };
const changed = (a?: readonly unknown[], b?: readonly unknown[]) => !a || !b || a.some((v, i) => !Object.is(v, b[i]));
const slot = () => (runtime.slots[runtime.index++] ??= {});

const memoised = (make: () => unknown, deps?: readonly unknown[]) => {
  const own = slot();
  if (changed(own.deps, deps)) {
    own.value = make();
    own.deps = deps;
  }
  return own.value;
};

const effect = (run: () => (() => void) | undefined, deps?: readonly unknown[]) => {
  const own = slot();
  if (!changed(own.deps, deps)) return;
  own.deps = deps;
  runtime.effects.push(() => {
    own.cleanup?.();
    own.cleanup = run() ?? undefined;
  });
};

/** Stands in for the `react` module, through `vi.mock`. */
export const fakeReact = {
  useMemo: memoised,
  useCallback: (fn: unknown, deps?: readonly unknown[]) => memoised(() => fn, deps),
  useRef: (value: unknown) => memoised(() => ({ current: value }), []),
  useState: (initial: unknown) => {
    const own = slot();
    if (!("value" in own)) own.value = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [own.value, (next: unknown) => (own.value = typeof next === "function" ? (next as (v: unknown) => unknown)(own.value) : next)];
  },
  useEffect: effect,
  useLayoutEffect: effect,
  useEffectEvent: (run: unknown) => run,
  useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
};

/** Forgets every hook, as an unmount does. */
export function resetHooks(): void {
  for (const { cleanup } of runtime.slots) cleanup?.();
  runtime.slots = [];
}

/** Renders one component by itself, then runs its effects. */
export function render<T>(component: () => T): T {
  runtime.index = 0;
  const output = component();
  for (const run of runtime.effects.splice(0)) run();
  return output;
}

export type Element = { type: unknown; props: Record<string, unknown> & { children?: unknown } } | null;
/** Finds the props of a child component by name, or of a tag. */
export function find(node: unknown, name: string): Record<string, unknown>[] {
  if (Array.isArray(node)) return node.flatMap((child) => find(child, name));
  if (typeof node !== "object" || node === null || !("props" in node)) return [];
  const { type, props } = node as NonNullable<Element>;
  const own = type === name || (typeof type === "function" && type.name === name) ? [props] : [];
  return [...own, ...find(props.children, name)];
}

type Node = { type: unknown; key?: string | null; props: Record<string, unknown> & { children?: unknown } };

/** Renders a component with everything inside it. Each component keeps its own hooks, by its place in the tree. */
export function mount(root: { type: unknown; props: unknown }) {
  const kept = new Map<string, Slot[]>();
  let seen = new Set<string>();
  const expand = (node: unknown, path: string): unknown => {
    if (Array.isArray(node)) return node.map((child: unknown, i) => expand(child, `${path}/${(child as Node | null)?.key ?? i}`));
    if (typeof node !== "object" || node === null || !("props" in node)) return node;
    const { type, props } = node as Node;
    if (typeof type !== "function") return { type, props: { ...props, children: expand(props.children, `${path}/${String(type)}`) } };
    const place = `${path}/${type.name}:${(node as Node).key ?? ""}`;
    seen.add(place);
    runtime.slots = kept.get(place) ?? [];
    kept.set(place, runtime.slots);
    const output = render(() => (type as (props: unknown) => unknown)(props));
    runtime.slots = [];
    return expand(output, place);
  };
  const tree = () => {
    seen = new Set();
    const output = expand(root, "");
    for (const [place, slots] of kept) {
      if (seen.has(place)) continue;
      for (const { cleanup } of slots) cleanup?.();
      kept.delete(place);
    }
    return output;
  };
  type Match = (props: Record<string, unknown>, type: unknown) => boolean;
  const within = (node: unknown, match: Match): Record<string, unknown>[] => {
    if (Array.isArray(node)) return node.flatMap((child) => within(child, match));
    if (typeof node !== "object" || node === null || !("props" in node)) return [];
    const { type, props } = node as Node;
    return [...(match(props, type) ? [props] : []), ...within(props.children, match)];
  };
  const all = (match: Match) => within(tree(), match);
  const named = (name: string) => all((props) => props["data-testid"] === name || props["aria-label"] === name)[0];
  const words = (node: unknown): string => (Array.isArray(node) ? node.map(words).join("") : typeof node === "string" || typeof node === "number" ? String(node) : typeof node === "object" && node !== null && "props" in node ? words((node as Node).props.children) : "");
  return {
    all,
    /** The first element with a test id or a label. */
    named,
    has: (name: string) => named(name) !== undefined,
    text: () => words(tree()),
    /** The first element of the type with these words. */
    saying: (type: string, text: string) => all((props, own) => own === type && words(props.children).includes(text))[0],
    click(name: string, event: object = {}) {
      const target = named(name);
      if (!target) throw new Error(`nothing is named ${name}`);
      (target["onClick"] as (e: unknown) => void)({ detail: 0, stopPropagation: () => {}, ...event });
    },
  };
}
