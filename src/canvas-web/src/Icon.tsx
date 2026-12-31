/** Line icons on a 24 unit grid. Each string is the path data of one icon. */
const PATHS = {
  select: "M5 3l14 8-6 2-3 6z",
  home: "M4 11l8-7 8 7M6 10v10h12V10M10 20v-6h4v6",
  hand: "M7 12V6a1.5 1.5 0 013 0v5V4.5a1.5 1.5 0 013 0V11V5.5a1.5 1.5 0 013 0V12V8.5a1.5 1.5 0 013 0V15a6 6 0 01-6 6h-1a6 6 0 01-5-3l-3-5a1.5 1.5 0 012.5-1.5z",
  note: "M4 4h16v10l-6 6H4zM14 20v-6h6",
  text: "M5 6V4h14v2M12 4v16M9 20h6",
  connector: "M4 5h7v14h9M16 15l4 4-4 4",
  frame: "M7 3v18M17 3v18M3 7h18M3 17h18",
  templates: "M3 4h18v6H3zM3 14h8v6H3zM15 14h6v6h-6z",
  close: "M6 6l12 12M18 6L6 18",
  pen: "M4 20l1-5L16 4l4 4L9 19zM13 7l4 4",
  highlighter: "M9 14l-3 3v3h4l2-2M9 14l3 4 8-9-5-5zM4 21h16",
  eraser: "M8 20h12M4 14l9-9 6 6-9 9H8zM9 9l6 6",
  stamp: "M12 21a9 9 0 100-18 9 9 0 000 18zM8 14a5 5 0 008 0M9 9v.5M15 9v.5",
  session: "M12 21a8 8 0 100-16 8 8 0 000 16zM12 13V9M9 2h6M12 13l3 2",
  play: "M7 4l12 8-12 8z",
  pause: "M8 5v14M16 5v14",
  comment: "M4 5h16v11h-9l-5 4v-4H4z",
  link: "M10 14a4 4 0 006 0l3-3a4 4 0 00-6-6l-1 1M14 10a4 4 0 00-6 0l-3 3a4 4 0 006 6l1-1",
  wireframe: "M3 4h18v16H3zM3 8h18M7 12h5v4H7zM15 12h2M15 16h2",
  previous: "M15 5l-7 7 7 7",
  next: "M9 5l7 7-7 7",
  connect: "M3 4h6v6H3zM15 14h6v6h-6zM9 7h9v7",
  elbow: "M4 5h8v14h8",
  straight: "M4 19L20 5",
  curved: "M4 19C14 19 10 5 20 5",
  shapes: "M3 3h10v10H3zM21 15.5a5.5 5.5 0 11-11 0 5.5 5.5 0 0111 0z",
  picture: "M3 4h18v16H3zM3 17l5-5 4 4 4-5 5 6M8.5 9.5v.01",
  share: "M12 15V3M7 8l5-5 5 5M4 14v7h16v-7",
  describe: "M4 5h16M4 10h16M4 15h10M4 20h6",
  undo: "M4 9h10a6 6 0 010 12h-3M4 9l5-5M4 9l5 5",
  redo: "M20 9H10a6 6 0 000 12h3M20 9l-5-5M20 9l-5 5",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  fit: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5",
  bold: "M7 4h6a4 4 0 010 8H7zM7 12h7a4 4 0 010 8H7z",
  left: "M4 6h16M4 12h10M4 18h13",
  center: "M4 6h16M7 12h10M5 18h14",
  right: "M4 6h16M10 12h10M7 18h13",
  alignLeft: "M4 3v18M8 6h12v4H8zM8 14h7v4H8z",
  alignCentre: "M12 3v18M5 6h14v4H5zM8 14h8v4H8z",
  alignRight: "M20 3v18M4 6h12v4H4zM9 14h7v4H9z",
  alignTop: "M3 4h18M6 8h4v12H6zM14 8h4v7h-4z",
  alignMiddle: "M3 12h18M6 5h4v14H6zM14 8h4v8h-4z",
  alignBottom: "M3 20h18M6 4h4v12H6zM14 9h4v7h-4z",
  spreadX: "M4 3v18M20 3v18M9 7h6v10H9z",
  spreadY: "M3 4h18M3 20h18M7 9h10v6H7z",
  tidy: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
  front: "M9 9h11v11H9zM4 15V4h11",
  back: "M4 4h11v11H4zM20 9v11H9",
  group: "M3 7V3h4M17 3h4v4M21 17v4h-4M7 21H3v-4M7 7h6v6H7zM11 11h6v6h-6z",
  ungroup: "M4 4h7v7H4zM13 13h7v7h-7z",
  lock: "M6 11h12v9H6zM8 11V8a4 4 0 018 0v3",
  unlock: "M6 11h12v9H6zM8 11V8a4 4 0 017.5-2",
  copy: "M8 8h12v12H8zM4 16V4h12",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5",
  arrange: "M4 6h10v4H4zM4 14h16v4H4z",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
