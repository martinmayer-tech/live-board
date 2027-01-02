import { useEffect, useState } from "react";
import { whenText } from "./board-comments.ts";
import type { BoardEditor } from "./board-editor.ts";
import type { NoticeClient, Work } from "./board-notices.ts";
import { Icon } from "./Icon.tsx";

const DEEDS = ["added", "changed", "deleted"] as const;

/** What a person did, such as "added 3 and changed 1". */
export function deedsOf(work: Pick<Work, (typeof DEEDS)[number]>): string {
  const parts = DEEDS.filter((deed) => work[deed] > 0).map((deed) => `${deed} ${work[deed]}`);
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : (parts[0] ?? "");
}

interface WorkPanelProps {
  client: Pick<NoticeClient, "work">;
  board: string;
  editor: BoardEditor;
  onClose: () => void;
}

/** Lists who added, changed, and deleted objects on the board (ADR-0148). */
export function WorkPanel({ client, board, editor, onClose }: WorkPanelProps) {
  const [rows, setRows] = useState<{ work: readonly Work[]; now: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const [gone, setGone] = useState("");
  useEffect(() => {
    let active = true;
    client.work(board).then(
      (work) => active && setRows({ work, now: Date.now() }),
      () => active && setFailed(true),
    );
    return () => void (active = false);
  }, [client, board]);
  const show = ({ id, items }: Work) => setGone(editor.showAll(items) ? "" : id);
  return (
    <aside className="thread-list bar work" aria-label="Who did what" data-testid="work" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <header>
        <strong>Who did what</strong>
        <button type="button" className="icon-button" autoFocus aria-label="Close the list" onClick={onClose}><Icon name="close" size={16} /></button>
      </header>
      {failed && <p role="alert">The list didn&apos;t load. Close it, and try again.</p>}
      {!failed && !rows && <p role="status">Loading the list</p>}
      {rows?.work.length === 0 && <p>Nobody has changed this board in the last 90 days.</p>}
      <ul>
        {rows?.work.map((work) => (
          <li key={work.id}>
            <button type="button" data-testid="work-row" onClick={() => show(work)}>
              <span><strong>{work.name}</strong>{deedsOf(work)}</span>
              <span className="when">{whenText(Date.parse(work.endedAt), Math.max(rows.now, Date.parse(work.endedAt)))}</span>
            </button>
          </li>
        ))}
      </ul>
      <p role="status">{gone && "None of these objects is on the board now."}</p>
    </aside>
  );
}
