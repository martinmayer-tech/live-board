import { MAX_COMMENT_LENGTH, colourForUser, type Author, type Message, type Thread } from "board-model";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { NEWS } from "./board-notices.ts";
import { pinned, whenText, type BoardComments } from "./board-comments.ts";
import type { BoardEditor } from "./board-editor.ts";
import { initials } from "./board-session.ts";
import { worldToScreen, type Point } from "./camera.ts";
import { Icon } from "./Icon.tsx";
import { matching, mentionAt, putMention, wordParts } from "./mentions.ts";

const PANEL = { w: 324, h: 380 };
/** Leaves room for a pin with a count. */
const PIN = 64;

function Face({ message }: { message: Message | undefined }) {
  if (!message) return null;
  return <span className="face" style={{ background: colourForUser(message.author.id) }} aria-hidden="true">{initials(message.author.name)}</span>;
}

/** The words of a message. A name that calls someone stands out, and that of the reader most. */
function Words({ message, me }: { message: Message; me: Author }) {
  return (
    <p>
      {wordParts(message.text, message.to).map(({ text, person }, i) => (person ? <span key={i} className={person.id === me.id ? "mention me" : "mention"} data-testid="mention">{text}</span> : text))}
    </p>
  );
}

function Composer({ comments, placeholder }: { comments: BoardComments; placeholder: string }) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState("");
  const [caret, setCaret] = useState(0);
  const [people, setPeople] = useState<readonly Author[]>([]);
  const [chosen, setChosen] = useState<readonly Author[]>([]);
  const [at, setAt] = useState(0);
  /** The place of an `@` whose list the person closed. */
  const [closed, setClosed] = useState(-1);
  useEffect(() => {
    let active = true;
    void comments.members().then((found) => active && setPeople(found));
    return () => void (active = false);
  }, [comments]);
  const mention = mentionAt(text, caret);
  const choices = mention && mention.from !== closed ? matching(people, mention.word) : [];
  const current = Math.min(at, choices.length - 1);
  const moveTo = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (moveTo.current !== null) field.current?.setSelectionRange(moveTo.current, moveTo.current);
    moveTo.current = null;
  }, [text]);

  const choose = (person: Author) => {
    if (!mention) return;
    const next = putMention(text, mention.from, caret, person.name);
    setText(next.text);
    setCaret(next.caret);
    setChosen([...chosen, person]);
    moveTo.current = next.caret;
    field.current?.focus();
  };
  const send = () => {
    void Promise.resolve(comments.send(text, undefined, chosen)).then((sent) => {
      if (!sent) return;
      setText("");
      setChosen([]);
    });
  };
  const onKeyDown = (e: KeyboardEvent) => {
    // An input method uses Enter to end its composition (ADR-0036).
    if (e.nativeEvent.isComposing) return;
    const person = choices[current];
    if (person && ["ArrowDown", "ArrowUp", "Enter", "Tab", "Escape"].includes(e.key) && !e.shiftKey) {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") setClosed(mention?.from ?? -1);
      else if (e.key.startsWith("Arrow")) setAt((current + (e.key === "ArrowDown" ? 1 : choices.length - 1)) % choices.length);
      else choose(person);
      return;
    }
    if (e.key !== "Enter" || e.shiftKey) return;
    e.preventDefault();
    send();
  };
  return (
    <div className="composer">
      {choices.length > 0 && (
        <ul className="mention-list" role="listbox" id="mention-list" aria-label="People on this board" data-testid="mention-list">
          {choices.map((person, i) => (
            <li key={person.id} id={`mention-${i}`} role="option" aria-selected={i === current} onPointerDown={(e) => e.preventDefault()} onClick={() => choose(person)}>
              <span className="face" style={{ background: colourForUser(person.id) }} aria-hidden="true">{initials(person.name)}</span> {person.name}
            </li>
          ))}
        </ul>
      )}
      <textarea
        ref={field}
        autoFocus
        rows={2}
        maxLength={MAX_COMMENT_LENGTH}
        placeholder={placeholder}
        aria-label={placeholder}
        aria-autocomplete="list"
        aria-controls={choices.length ? "mention-list" : undefined}
        aria-activedescendant={choices.length ? `mention-${current}` : undefined}
        value={text}
        data-testid="comment-text"
        onChange={(e) => {
          setText(e.target.value);
          setCaret(e.target.selectionStart);
          setAt(0);
        }}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
        onKeyDown={onKeyDown}
      />
      <span className="visually-hidden" role="status">{choices.length > 0 && `${choices[current]?.name}, ${current + 1} of ${choices.length}`}</span>
      <button type="button" className="text-button strong" data-testid="comment-send" disabled={!text.trim()} onClick={send}>Send</button>
    </div>
  );
}

function ThreadPanel({ comments, thread, at, readOnly }: { comments: BoardComments; thread: Thread | undefined; at: Point; readOnly: boolean }) {
  const [now] = useState(() => Date.now());
  const left = at.x + PIN + PANEL.w > window.innerWidth ? at.x - PANEL.w - 32 : at.x + PIN;
  const place = { left: Math.max(8, left), top: Math.max(8, Math.min(window.innerHeight - PANEL.h - 8, at.y - 20)) };
  return (
    <section className="thread bar" style={place} aria-label={thread ? "Comment thread" : "New comment"} data-testid="thread" onKeyDown={(e) => e.key === "Escape" && comments.close()}>
      <header>
        <strong>{thread ? "Comments" : "New comment"}</strong>
        {thread && !readOnly && (
          <>
            <button type="button" className="text-button" data-testid="thread-resolve" onClick={() => comments.resolve(thread.id, !thread.resolved)}>{thread.resolved ? "Open again" : "Resolve"}</button>
            {!comments.state.get().through && <button type="button" className="icon-button" aria-label="Delete the thread" title="Delete the thread" onClick={() => comments.remove(thread.id)}><Icon name="trash" size={16} /></button>}
          </>
        )}
        <button type="button" className="icon-button" aria-label="Close" onClick={() => comments.close()}><Icon name="close" size={16} /></button>
      </header>
      {thread && (
        <ol>
          {thread.messages.map((message) => (
            <li key={message.id} data-testid="message">
              <Face message={message} />
              <div>
                <strong>{message.author.name}</strong> <time dateTime={new Date(message.at).toISOString()}>{whenText(message.at, Math.max(now, message.at))}</time>
                {message.author.id === comments.me.id && !readOnly && (
                  <button type="button" className="icon-button small" aria-label="Delete this message" title="Delete this message" onClick={() => comments.removeMessage(thread.id, message.id)}><Icon name="close" size={12} /></button>
                )}
                <Words message={message} me={comments.me} />
              </div>
            </li>
          ))}
        </ol>
      )}
      {comments.state.get().failed && <p role="alert">The server didn't take your words. Try again.</p>}
      {!readOnly && <Composer key={thread?.id ?? "draft"} comments={comments} placeholder={`${thread ? "Reply" : "Write a comment"}${comments.canName ? ", or @ to name someone" : ""}`} />}
    </section>
  );
}

function ThreadList({ comments, readOnly, onPick, onCall }: { comments: BoardComments; readOnly: boolean; onPick: (thread: Thread) => void; onCall: (id: string) => void }) {
  const { threads, all, fresh, calls, follows } = comments.state.get();
  const shown = threads.filter((thread) => all || !thread.resolved).reverse();
  return (
    <aside className="thread-list bar" aria-label="Comments" data-testid="thread-list">
      <header>
        <strong>Comments</strong>
        <label><input type="checkbox" checked={all} onChange={(e) => comments.showAll(e.target.checked)} /> Show resolved</label>
        <button type="button" className="icon-button" aria-label="Close the list" onClick={() => comments.showList(false)}><Icon name="close" size={16} /></button>
      </header>
      {follows !== null && <label><input type="checkbox" data-testid="follow" checked={follows} onChange={(e) => void comments.follow(e.target.checked)} /> Tell me about each comment</label>}
      {calls.length > 0 && (
        <ul aria-label="Objects that call you">
          {calls.map(({ thread, author, kind, words }) => (
            <li key={thread}>
              <button type="button" data-testid="call" onClick={() => onCall(thread)}>
                <span><strong>{author} {NEWS[kind].replace(/ on$/, "")}</strong>{words}</span>
                <span className="new-mark">New</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {shown.length === 0 && <p>No comments yet.{readOnly ? "" : " Press C, then a place on the board."}</p>}
      <ul>
        {shown.map((thread) => {
          const [first] = thread.messages;
          return (
            <li key={thread.id}>
              <button type="button" onClick={() => onPick(thread)}>
                <Face message={first} />
                <span><strong>{first?.author.name}</strong>{first?.text}</span>
                {fresh.has(thread.id) && <span className="new-mark">New</span>}
                {thread.messages.length > 1 && <span className="count">{thread.messages.length}</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}

/** The pins on the board, the open thread, and the list of threads. */
export function Comments({ comments, editor }: { comments: BoardComments; editor: BoardEditor }) {
  const { threads, open, draft, listOpen, all, fresh, through, calls } = useSyncExternalStore(comments.state.subscribe, comments.state.get);
  const { items, camera } = useSyncExternalStore(editor.shown.subscribe, editor.shown.get);
  const { readOnly: looksOnly, tool } = useSyncExternalStore(editor.state.subscribe, editor.state.get);
  const readOnly = looksOnly && !through;
  const pins = pinned(threads, items, all, open);
  const chosen = pins.find(({ thread }) => thread.id === open);
  const [started] = draft ? pinned([{ ...draft, id: "draft", resolved: false, messages: [] }], items, true, "") : [];
  const active = chosen ?? started;
  const unresolved = threads.filter((thread) => !thread.resolved).length;
  const news = threads.filter((thread) => fresh.has(thread.id)).length + calls.length;
  const label = `Comments, ${unresolved} open${news ? `, ${news} new for you` : ""}`;
  return (
    <div className="comments">
      {pins.map(({ thread, at }) => {
        const [first] = thread.messages;
        const { x, y } = worldToScreen(camera, at);
        const isNew = fresh.has(thread.id);
        const writer = first?.author.name ?? "";
        // The name holds what the pin shows, for people who say what they see (WCAG 2.5.3).
        const seen = `${initials(writer)}${thread.messages.length > 1 ? ` ${thread.messages.length}` : ""}`;
        const name = `${isNew ? "New for you. " : ""}${seen}, comment from ${writer}: ${first?.text.slice(0, 80) ?? ""}`;
        return (
          <button key={thread.id} type="button" className={`pin${thread.resolved ? " resolved" : ""}${isNew ? " fresh" : ""}`} data-testid="pin" style={{ left: x, top: y }} aria-label={name} title={name} aria-expanded={thread.id === open} onClick={() => (thread.id === open ? comments.close() : comments.open(thread.id))}>
            <Face message={first} />{" "}
            {thread.messages.length > 1 && <span className="count">{thread.messages.length}</span>}
          </button>
        );
      })}
      {started && !chosen && <span className="pin draft" style={{ left: worldToScreen(camera, started.at).x, top: worldToScreen(camera, started.at).y }}><Icon name="comment" size={16} /></span>}
      {active && <ThreadPanel key={open || "draft"} comments={comments} thread={chosen?.thread} at={worldToScreen(camera, active.at)} readOnly={readOnly} />}
      <button type="button" className={news ? "comments-toggle bar fresh" : "comments-toggle bar"} data-testid="comments-toggle" aria-label={label} title={label} aria-expanded={listOpen} onClick={() => comments.showList(!listOpen)}>
        <Icon name="comment" /> {unresolved > 0 && unresolved}
      </button>
      {looksOnly && through && (
        <button type="button" className="comments-add bar" data-testid="tool-comment" aria-pressed={tool.name === "comment"} aria-keyshortcuts="C" title="Comment (C)" onClick={() => {
          editor.setTool({ name: "comment" });
          editor.focus();
        }}>
          <Icon name="plus" size={18} /> Comment
        </button>
      )}
      {listOpen && (
        <ThreadList
          comments={comments}
          readOnly={readOnly}
          onCall={(id) => {
            comments.readCall(id);
            editor.showAll([id]);
          }}
          onPick={(thread) => {
            const at = pinned([thread], items, true, "")[0]?.at;
            if (at) editor.lookAt(at);
            comments.open(thread.id);
          }}
        />
      )}
    </div>
  );
}
