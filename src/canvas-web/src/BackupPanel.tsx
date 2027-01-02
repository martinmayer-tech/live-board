import { useEffect, useRef, useState } from "react";
import { openBackup, type Backup, type BackupOptions, type KeptBoard } from "./backup.ts";
import type { BoardEntry } from "./board-list.ts";
import { saveFile } from "./board-export.ts";
import { startFromFile } from "./new-board.ts";

export interface BackupProps {
  boards: readonly BoardEntry[];
  /** Packs the boards. Undefined without a sign-in, when only the browser knows them. */
  save: ((boards: readonly BoardEntry[], options: BackupOptions) => Promise<Backup>) | undefined;
}

const count = (number: number) => `${number} ${number === 1 ? "board" : "boards"}`;

/** Saves all boards of a person in one file, and brings boards back from one (ADR-0152). */
export function BackupPanel({ boards, save }: BackupProps) {
  const [done, setDone] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const [kept, setKept] = useState<KeptBoard[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);
  const begin = async () => {
    const control = new AbortController();
    stop.current = control;
    setNotice("");
    setDone(0);
    try {
      const { file, saved, missing } = await (save as NonNullable<typeof save>)(boards, { onStep: setDone, signal: control.signal });
      if (saved) saveFile(file, `live-board-backup-${new Date().toISOString().slice(0, 10)}.zip`);
      setNotice([saved && `The file holds ${count(saved)}.`, missing.length && `These didn't load: ${missing.join(", ")}.`].filter(Boolean).join(" "));
    } catch {
      setNotice(control.signal.aborted ? "" : "The backup didn't work. Try again soon.");
    }
    setDone(null);
  };
  const open = async (file: File | undefined) => {
    if (!file) return;
    setNotice("");
    const found = await openBackup(file).catch(() => undefined);
    setKept(found ?? []);
    if (!found) setNotice("This file holds no boards.");
  };
  const bring = (board: KeptBoard) =>
    void board.read().catch(() => undefined).then((found) => (found ? startFromFile(found.title, found.file) : setNotice(`${board.name} didn't open. Its part of the file is damaged.`)));
  return (
    <section aria-label="Backup" data-testid="backup">
      <h2>Backup</h2>
      <p>{save ? "One file keeps your boards with their pictures. Comments and votes stay on the server." : "Open a board file, or a backup with many boards."}</p>
      <div className="app-settings">
        {save && done === null && <button type="button" className="text-button strong" data-testid="backup-save" disabled={boards.length === 0} onClick={() => void begin()}>Save all my boards</button>}
        {done !== null && (
          <>
            <progress aria-label="Boards in the file" max={boards.length} value={done} />
            <span role="status" data-testid="backup-step">{done} of {count(boards.length)}</span>
            <button type="button" className="text-button" onClick={() => stop.current?.abort()}>Stop</button>
          </>
        )}
        <button type="button" className="text-button strong" data-testid="backup-open" onClick={() => input.current?.click()}>Open a board file or a backup</button>
        <input
          ref={input} type="file" hidden accept=".zip,.json" data-testid="backup-file" onChange={(e) => {
            void open(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      {notice && <p role="alert" data-testid="backup-notice">{notice}</p>}
      {kept.length > 0 && (
        <>
          <h3>Choose a board to bring back as a new one</h3>
          <ul className="news">
            {kept.map((board, at) => (
              <li key={`${at} ${board.name}`}><button type="button" data-testid="backup-board" onClick={() => bring(board)}><strong>{board.name}</strong></button></li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
