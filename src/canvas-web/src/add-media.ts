import type { BoardEditor } from "./board-editor.ts";
import { MAX_MEDIA_BYTES, MEDIA_ERRORS, type BoardMedia } from "./board-media.ts";
import type { BoardPictures } from "./board-pictures.ts";
import type { Point } from "./camera.ts";
import { readMedia, type MediaFacts } from "./read-media.ts";

/** The types of the files that a person may pick. */
export const MEDIA_TYPES = "video/mp4,video/webm,video/quicktime,audio/*,.mp4,.m4v,.mov,.webm,.mp3,.m4a,.wav,.ogg,.oga,.opus,.flac";

/** The videos and sounds among some files. */
export const mediaFiles = (files: Iterable<File>): File[] => [...files].filter(({ name, type }) => /^(?:video|audio)\//.test(type) || /\.(mp4|m4v|mov|webm|mp3|m4a|wav|ogg|oga|opus|flac)$/i.test(name));

type Files = Pick<BoardPictures, "add" | "tell"> & { media: Pick<BoardMedia, "send"> };

/** Sends a video or a sound to the server, and then puts it on the board. */
export async function addMedia(file: File, pictures: Files, editor: Pick<BoardEditor, "insertMedia">, shift = 0, at?: Point, read: (file: File) => Promise<MediaFacts | undefined> = readMedia): Promise<boolean> {
  const fail = (why: string) => {
    pictures.tell(`${file.name}: ${why}`);
    return false;
  };
  if (file.size > MAX_MEDIA_BYTES) return fail(MEDIA_ERRORS.large);
  const facts = await read(file);
  if (!facts) return fail("This browser can't play the file.");
  const sent = await pictures.media.send(file, file.name);
  if ("problem" in sent) return sent.problem === "stopped" ? false : fail(MEDIA_ERRORS[sent.problem]);
  // A video without its picture still plays.
  const cover = facts.cover && (await pictures.add(facts.cover));
  editor.insertMedia({ ...facts, file: sent.id, name: file.name, ...(cover ? { coverId: cover.id } : {}) }, shift, at);
  return true;
}
