import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import type { BoardEditor } from "./board-editor.ts";
import type { BoardEntry } from "./board-list.ts";
import { commandsOf, searchCommands, type Command } from "./commands.ts";
import { Icon } from "./Icon.tsx";

interface PaletteProps {
  editor: BoardEditor;
  /** Commands that the page adds, such as the version history. */
  more?: readonly Command[];
  /** The boards of the person. Undefined for a guest. */
  loadBoards?: (() => Promise<BoardEntry[]>) | undefined;
}

/** True where a person types, so the key belongs to what they type in. */
const isTyping = (target: EventTarget | null): boolean => target instanceof HTMLElement && (target.isContentEditable || target.matches("input, textarea, select"));

/** Ctrl+K opens one list of actions, objects, and boards (ADR-0152). */
export function Palette(props: PaletteProps) {
  const { editor } = props;
  const { panel } = useSyncExternalStore(editor.state.subscribe, editor.state.get);
  useEffect(() => {
    // The board takes this key while it has the keyboard. Here it works from a button as well.
    const press = (e: globalThis.KeyboardEvent) => {
      if (e.defaultPrevented || e.key.toLowerCase() !== "k" || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || isTyping(e.target) || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      editor.showPanel("commands");
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [editor]);
  return panel === "commands" ? <CommandList {...props} /> : null;
}

function CommandList({ editor, more, loadBoards }: PaletteProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const [boards, setBoards] = useState<readonly BoardEntry[]>([]);
  useEffect(() => dialog.current?.showModal(), []);
  useEffect(() => {
    let active = true;
    // The rest of the list works without the boards.
    loadBoards?.().then((found) => active && setBoards(found), () => undefined);
    return () => void (active = false);
  }, [loadBoards]);
  const commands = useMemo(() => commandsOf(editor, more, loadBoards !== undefined), [editor, more, loadBoards]);
  const groups = useMemo(() => searchCommands(editor, commands, boards, query), [editor, commands, boards, query]);
  const all = groups.flatMap((group) => group.commands);
  const chosen = all[Math.min(at, all.length - 1)];
  const close = () => editor.showPanel(null);
  const run = (command: Command) => {
    close();
    command.run();
  };
  const move = (to: number) => {
    const next = (to + all.length) % all.length;
    setAt(next);
    document.getElementById(`command-${all[next]?.id}`)?.scrollIntoView({ block: "nearest" });
  };
  const press = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing || !chosen) return;
    const place = all.indexOf(chosen);
    const moves: Record<string, () => void> = { ArrowDown: () => move(place + 1), ArrowUp: () => move(place - 1), Enter: () => run(chosen) };
    const act = moves[e.key];
    if (!act) return;
    e.preventDefault();
    act();
  };
  return (
    <dialog ref={dialog} className="palette" aria-label="Actions, objects, and boards" data-testid="palette" onClose={close} onClick={(e) => e.target === dialog.current && close()}>
      <div className="palette-body">
        <input
          type="text" role="combobox" autoFocus autoComplete="off" spellCheck={false} aria-expanded="true" aria-controls="command-list" aria-activedescendant={chosen && `command-${chosen.id}`}
          aria-label="What to do or to find" placeholder="Do something, or find an object or a board" data-testid="palette-words" value={query} onKeyDown={press} onChange={(e) => {
            setQuery(e.target.value);
            setAt(0);
          }}
        />
        <div id="command-list" role="listbox" aria-label="Choices" className="palette-list" tabIndex={-1}>
          {groups.map(({ title, commands: fits }) => (
            <div key={title} role="group" aria-label={title}>
              <div className="palette-title" aria-hidden="true">{title}</div>
              {fits.map((command) => (
                // The input holds the keyboard, so these take a pointer alone.
                <div key={command.id} id={`command-${command.id}`} role="option" aria-selected={command === chosen} className="palette-choice" data-testid={`command-${command.id}`} onPointerMove={() => command !== chosen && setAt(all.indexOf(command))} onClick={() => run(command)}>
                  {command.icon && <Icon name={command.icon} size={16} />}
                  <span>{command.label}</span>
                  {command.keys && <kbd>{command.keys}</kbd>}
                </div>
              ))}
            </div>
          ))}
        </div>
        {all.length === 0 && <p role="status" className="palette-none">Nothing found</p>}
      </div>
    </dialog>
  );
}
