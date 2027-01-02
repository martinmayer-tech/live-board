import { useEffect, useRef, useState } from "react";
import type { BoardEditor } from "./board-editor.ts";
import type { BoardPictures } from "./board-pictures.ts";
import { clockText, elapsedText } from "./board-session.ts";
import { addMedia } from "./add-media.ts";
import { recordVoice, type VoiceRecorder } from "./walk-sound.ts";

export const MAX_VOICE_MS = 10 * 60_000;
const TICK_MS = 250;

/** Records the voice of the person, and puts it on the board as a sound (ADR-0153). */
export function VoiceNote({ editor, pictures }: { editor: BoardEditor; pictures: BoardPictures }) {
  const recorder = useRef<VoiceRecorder | null>(null);
  const [began, setBegan] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const [refused, setRefused] = useState(false);
  const close = () => {
    editor.showDialog(null);
    editor.focus();
  };
  useEffect(() => {
    let closed = false;
    recordVoice().then((made) => {
      if (closed) return void made.stop();
      recorder.current = made;
      setBegan(Date.now());
      setNow(Date.now());
    }, () => !closed && setRefused(true));
    return () => {
      closed = true;
      void recorder.current?.stop();
      recorder.current = null;
    };
  }, []);
  const finish = async () => {
    const made = recorder.current;
    recorder.current = null;
    const sound = await made?.stop();
    close();
    if (sound) await addMedia(new File([sound], editor.voiceName, { type: sound.type }), pictures, editor);
  };
  const at = began === null ? 0 : now - began;
  useEffect(() => {
    if (began === null) return;
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, [began]);
  useEffect(() => {
    if (at >= MAX_VOICE_MS) void finish();
  });
  return (
    <div className="walk-bar bar" role="group" aria-label="Voice note" data-testid="voice-recorder">
      {refused ? <span role="alert">The browser gave no microphone. Allow it for this page, and try again.</span> : (
        <>
          <span className="recording-dot" aria-hidden="true" />
          <span role="status">{began === null ? "Allow the microphone" : "Recording your voice"}</span>
          <span className="clock">{elapsedText(at)} / {clockText(MAX_VOICE_MS)}</span>
          <button type="button" className="text-button strong" data-testid="voice-finish" disabled={began === null} onClick={() => void finish()}>Add to the board</button>
        </>
      )}
      <button type="button" className="text-button" data-testid="voice-drop" onClick={close}>{refused ? "Close" : "Throw away"}</button>
    </div>
  );
}
