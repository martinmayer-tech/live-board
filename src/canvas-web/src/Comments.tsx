import { MAX_COMMENT_LENGTH, colourForUser, type Message, type Thread } from "board-model";
import { useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { pinned, whenText, type BoardComments } from "./board-comments.ts";
import type { BoardEditor } from "./board-editor.ts";
import { initials } from "./board-session.ts";
import { worldToScreen, type Point } from "./camera.ts";
import { Icon } from "./Icon.tsx";

const PANEL = { w: 324, h: 380 };
/** Leaves room for a pin with a count. */
const PIN = 64;

function Face({ message }: { message: Message | undefined }) {
  if (!message) return null;
  return <span className="face" style={{ background: colourForUser(message.author.id) }} aria-hidden="true">{initials(message.author.name)}</span>;
}

function Composer({ comments, placeholder }: { comments: BoardComments; placeholder: string }) {
  const [text, setText] = useState("");
  const send = () => comments.send(text) && setText("");
  const onKeyDown = (e: KeyboardEvent) => {
    // An input method uses Enter to end its composition (ADR-0036).
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    send();
  };
  return (
    <div className="composer">
      <textarea autoFocus rows={2} maxLength={MAX_COMMENT_LENGTH} placeholder={placeholder} aria-label={placeholder} value={text} data-testid="comment-text" onChange={(e) => setText(e.target.value)} onKeyDown={onKeyDown} />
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
            <button type="button" className="icon-button" aria-label="Delete the thread" title="Delete the thread" onClick={() => comments.remove(thread.id)}><Icon name="trash" size={16} /></button>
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
                <p>{message.text}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
      {!readOnly && <Composer key={thread?.id ?? "draft"} comments={comments} placeholder={thread ? "Reply" : "Write a comment"} />}
    </section>
  );
}

function ThreadList({ comments, readOnly, onPick }: { comments: BoardComments; readOnly: boolean; onPick: (thread: Thread) => void }) {
  const { threads, all } = comments.state.get();
  const shown = threads.filter((thread) => all || !thread.resolved).reverse();
  return (
    <aside className="thread-list bar" aria-label="Comments" data-testid="thread-list">
      <header>
        <strong>Comments</strong>
        <label><input type="checkbox" checked={all} onChange={(e) => comments.showAll(e.target.checked)} /> Show resolved</label>
        <button type="button" className="icon-button" aria-label="Close the list" onClick={() => comments.showList(false)}><Icon name="close" size={16} /></button>
      </header>
      {shown.length === 0 && <p>No comments yet.{readOnly ? "" : " Press C, then a place on the board."}</p>}
      <ul>
        {shown.map((thread) => {
          const [first] = thread.messages;
          return (
            <li key={thread.id}>
              <button type="button" onClick={() => onPick(thread)}>
                <Face message={first} />
                <span><strong>{first?.author.name}</strong>{first?.text}</span>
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
  const { threads, open, draft, listOpen, all } = useSyncExternalStore(comments.state.subscribe, comments.state.get);
  const { items, camera } = useSyncExternalStore(editor.shown.subscribe, editor.shown.get);
  const { readOnly } = useSyncExternalStore(editor.state.subscribe, editor.state.get);
  const pins = pinned(threads, items, all, open);
  const chosen = pins.find(({ thread }) => thread.id === open);
  const [started] = draft ? pinned([{ ...draft, id: "draft", resolved: false, messages: [] }], items, true, "") : [];
  const active = chosen ?? started;
  const unresolved = threads.filter((thread) => !thread.resolved).length;
  const label = `Comments (${unresolved} open)`;
  return (
    <div className="comments">
      {pins.map(({ thread, at }) => {
        const [first] = thread.messages;
        const { x, y } = worldToScreen(camera, at);
        const name = `Comment from ${first?.author.name ?? ""}: ${first?.text.slice(0, 80) ?? ""}`;
        return (
          <button key={thread.id} type="button" className={thread.resolved ? "pin resolved" : "pin"} data-testid="pin" style={{ left: x, top: y }} aria-label={name} title={name} aria-expanded={thread.id === open} onClick={() => (thread.id === open ? comments.close() : comments.open(thread.id))}>
            <Face message={first} />
            {thread.messages.length > 1 && <span className="count">{thread.messages.length}</span>}
          </button>
        );
      })}
      {started && !chosen && <span className="pin draft" style={{ left: worldToScreen(camera, started.at).x, top: worldToScreen(camera, started.at).y }}><Icon name="comment" size={16} /></span>}
      {active && <ThreadPanel key={open || "draft"} comments={comments} thread={chosen?.thread} at={worldToScreen(camera, active.at)} readOnly={readOnly} />}
      <button type="button" className="comments-toggle bar" data-testid="comments-toggle" aria-label={label} title={label} aria-expanded={listOpen} onClick={() => comments.showList(!listOpen)}>
        <Icon name="comment" /> {unresolved > 0 && unresolved}
      </button>
      {listOpen && (
        <ThreadList
          comments={comments}
          readOnly={readOnly}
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
