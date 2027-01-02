/** Records the voice of the person, and plays one (ADR-0146). */
export interface VoiceRecorder {
  /** Ends the recording, and frees the microphone. Nothing when the browser heard nothing. */
  stop(): Promise<Blob | null>;
}
export interface VoicePlayer {
  /** Plays from a moment, in milliseconds. */
  play(from: number): void;
  pause(): void;
  close(): void;
}

/** The kinds of sound that the server takes, from the best to the last. */
const KINDS = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"];
/** A voice is clear at this rate, and five minutes of it stay under 2 MB. */
const BITS_PER_SECOND = 48_000;

export async function recordVoice(): Promise<VoiceRecorder> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const free = () => stream.getTracks().forEach((track) => track.stop());
  try {
    const kind = KINDS.find((each) => MediaRecorder.isTypeSupported(each));
    const recorder = new MediaRecorder(stream, { audioBitsPerSecond: BITS_PER_SECOND, ...(kind ? { mimeType: kind } : {}) });
    const parts: Blob[] = [];
    recorder.ondataavailable = ({ data }) => void (data.size > 0 && parts.push(data));
    const ended = new Promise<void>((resolve) => (recorder.onstop = () => resolve()));
    recorder.start();
    return {
      async stop() {
        if (recorder.state !== "inactive") recorder.stop();
        await ended;
        free();
        return parts.length > 0 ? new Blob(parts, { type: recorder.mimeType }) : null;
      },
    };
  } catch (error) {
    free();
    throw error;
  }
}

/** Reads the whole sound first, so the page can start it at any moment. */
export async function openVoice(bytes: ArrayBuffer): Promise<VoicePlayer> {
  const context = new AudioContext();
  let source: AudioBufferSourceNode | undefined;
  const pause = () => {
    source?.stop();
    source = undefined;
  };
  try {
    const sound = await context.decodeAudioData(bytes);
    return {
      play(from) {
        pause();
        if (from / 1000 >= sound.duration) return;
        source = new AudioBufferSourceNode(context, { buffer: sound });
        source.connect(context.destination);
        source.start(0, from / 1000);
      },
      pause,
      close() {
        pause();
        void context.close();
      },
    };
  } catch (error) {
    void context.close();
    throw error;
  }
}
