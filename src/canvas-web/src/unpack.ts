/** Unfolds packed files in the page, up to a limit, since a small file can unfold to a huge one (ADR-0151). */
export const MAX_UNPACKED = 50_000_000;

/** The bytes of deflated data. It throws for broken data, and for more than `room` bytes. */
export async function inflate(data: Uint8Array, room = MAX_UNPACKED): Promise<Uint8Array> {
  const reader = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    size += part.value.length;
    if (size > room) {
      await reader.cancel();
      throw new Error("the file is too large");
    }
    parts.push(part.value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

const END = 0x06054b50;
const ENTRY = 0x02014b50;

/** Opens a ZIP file, and returns a reader of its parts by name. Undefined for another kind of file. */
export function openZip(file: Uint8Array): ((name: string) => Promise<string | undefined>) | undefined {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  let end = file.length - 22;
  while (end >= 0 && end > file.length - 66_000 && view.getUint32(end, true) !== END) end--;
  if (end < 0 || view.getUint32(end, true) !== END) return undefined;
  const entries = new Map<string, { packed: boolean; from: number; size: number }>();
  let at = view.getUint32(end + 16, true);
  for (let left = view.getUint16(end + 10, true); left > 0 && at + 46 <= file.length && view.getUint32(at, true) === ENTRY; left--) {
    const [name, extra, note] = [view.getUint16(at + 28, true), view.getUint16(at + 30, true), view.getUint16(at + 32, true)];
    entries.set(new TextDecoder().decode(file.subarray(at + 46, at + 46 + name)), { packed: view.getUint16(at + 10, true) === 8, size: view.getUint32(at + 20, true), from: view.getUint32(at + 42, true) });
    at += 46 + name + extra + note;
  }
  let room = MAX_UNPACKED;
  return async (name) => {
    const entry = entries.get(name);
    if (!entry || entry.from + 30 > file.length) return undefined;
    const from = entry.from + 30 + view.getUint16(entry.from + 26, true) + view.getUint16(entry.from + 28, true);
    const data = file.subarray(from, from + entry.size);
    const bytes = entry.packed ? await inflate(data, room) : data;
    room -= bytes.length;
    return new TextDecoder().decode(bytes);
  };
}
