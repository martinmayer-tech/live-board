import { MAX_WORDS_LENGTH } from "board-model";
import { useState, useSyncExternalStore } from "react";
import type { BoardEditor } from "./board-editor.ts";
import { REACTIONS, type BoardTalk } from "./board-talk.ts";
import { EmojiFinder } from "./EmojiFinder.tsx";
import { Icon } from "./Icon.tsx";

/** Sends an emoji or a few words to the people who are here (ADR-0132). Two raised hands make a high five (ADR-0145). */
export function TalkBar({ editor, talk }: { editor: BoardEditor; talk: BoardTalk }) {
  const { panel } = useSyncExternalStore(editor.state.subscribe, editor.state.get);
  return panel === "talk" ? <Talker editor={editor} talk={talk} /> : null;
}

function Talker({ editor, talk }: { editor: BoardEditor; talk: BoardTalk }) {
  const { words } = useSyncExternalStore(talk.state.subscribe, talk.state.get);
  const [text, setText] = useState("");
  const [finding, setFinding] = useState(false);
  const send = () => {
    talk.say(text);
    setText("");
  };
  return (
    <div className="float-bar talk-bar bar" role="group" aria-label="Say or react" data-testid="talk-bar" onKeyDown={(e) => e.key === "Escape" && editor.showPanel(null)}>
      {words && <p role="status" data-testid="my-words">Others read: {words}</p>}
      <div className="reactions">
        {REACTIONS.map(([stamp, name]) => (
          <button key={stamp} type="button" className="icon-button" aria-label={name} title={name} onClick={() => talk.react(stamp)}>{stamp}</button>
        ))}
        <button type="button" className="text-button" data-testid="more-emoji" aria-expanded={finding} onClick={() => setFinding(!finding)}>More</button>
      </div>
      {finding && <EmojiFinder onPick={(emoji) => talk.react(emoji)} />}
      <input
        type="text"
        autoFocus
        aria-label="A few words for the people here"
        placeholder="Say a few words"
        data-testid="talk-words"
        maxLength={MAX_WORDS_LENGTH}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
          e.preventDefault();
          send();
        }}
      />
      <button type="button" className="text-button strong" data-testid="talk-send" disabled={!text.trim()} onClick={send}>Say it</button>
      <button type="button" className="icon-button" aria-label="Close the bar" title="Close (Escape)" onClick={() => editor.showPanel(null)}>
        <Icon name="close" />
      </button>
    </div>
  );
}
