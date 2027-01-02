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

/** Opens a ZIP file, and returns its names and a reader of its parts. Undefined for another kind of file. It reads a large file piece by piece. */
export async function openZip(file: Blob, most = MAX_UNPACKED): Promise<{ names: string[]; read: (name: string) => Promise<string | undefined> } | undefined> {
  const bytesOf = async (from: number, to: number) => new Uint8Array(await file.slice(from, to).arrayBuffer());
  const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // A note of up to 65,535 bytes may follow the end of the list.
  const tail = await bytesOf(Math.max(0, file.size - 66_000), file.size);
  const foot = viewOf(tail);
  let end = tail.length - 22;
  while (end >= 0 && foot.getUint32(end, true) !== END) end--;
  if (end < 0) return undefined;
  const entries = new Map<string, { packed: boolean; from: number; size: number }>();
  const start = foot.getUint32(end + 16, true);
  const list = await bytesOf(start, start + foot.getUint32(end + 12, true));
  const view = viewOf(list);
  let at = 0;
  for (let left = foot.getUint16(end + 10, true); left > 0 && at + 46 <= list.length && view.getUint32(at, true) === ENTRY; left--) {
    const [name, extra, note] = [view.getUint16(at + 28, true), view.getUint16(at + 30, true), view.getUint16(at + 32, true)];
    entries.set(new TextDecoder().decode(list.subarray(at + 46, at + 46 + name)), { packed: view.getUint16(at + 10, true) === 8, size: view.getUint32(at + 20, true), from: view.getUint32(at + 42, true) });
    at += 46 + name + extra + note;
  }
  let room = most;
  const read = async (name: string) => {
    const entry = entries.get(name);
    const head = entry && viewOf(await bytesOf(entry.from, entry.from + 30));
    if (!entry || head?.byteLength !== 30) return undefined;
    const from = entry.from + 30 + head.getUint16(26, true) + head.getUint16(28, true);
    const data = await bytesOf(from, from + entry.size);
    const bytes = entry.packed ? await inflate(data, room) : data;
    room -= bytes.length;
    return new TextDecoder().decode(bytes);
  };
  return { names: [...entries.keys()], read };
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let bit = 0; bit < 8; bit++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crcOf(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (CRC[(crc ^ byte) & 0xff] as number) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** The numbers of a ZIP file: each with its count of bytes, the lowest byte first. */
const numbers = (...pairs: readonly (readonly [value: number, bytes: number])[]): Uint8Array =>
  Uint8Array.from(pairs.flatMap(([value, bytes]) => Array.from({ length: bytes }, (_, i) => Math.floor(value / 256 ** i) % 256)));

/** Packs texts into one ZIP file, one after the other, so the page never holds them all unpacked (ADR-0152). */
export class ZipWriter {
  private readonly parts: Blob[] = [];
  private readonly list: Uint8Array[] = [];
  private size = 0;

  async add(name: string, text: string, at = new Date()): Promise<void> {
    const data = new TextEncoder().encode(text);
    const packed = await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream("deflate-raw"))).blob();
    const label = new TextEncoder().encode(name);
    const time = (at.getHours() << 11) | (at.getMinutes() << 5) | (at.getSeconds() >> 1);
    const day = ((at.getFullYear() - 1980) << 9) | ((at.getMonth() + 1) << 5) | at.getDate();
    // Version 2.0, names in UTF-8, and packed with deflate.
    const facts = [[20, 2], [0x800, 2], [8, 2], [time, 2], [day, 2], [crcOf(data), 4], [packed.size, 4], [data.length, 4], [label.length, 2], [0, 2]] as const;
    this.list.push(numbers([ENTRY, 4], [20, 2], ...facts, [0, 2], [0, 2], [0, 2], [0, 4], [this.size, 4]), label);
    const part = new Blob([numbers([0x04034b50, 4], ...facts), label, packed] as BlobPart[]);
    this.parts.push(part);
    this.size += part.size;
  }

  finish(): Blob {
    const list = new Blob(this.list as BlobPart[]);
    const count = this.list.length / 2;
    return new Blob([...this.parts, list, numbers([END, 4], [0, 2], [0, 2], [count, 2], [count, 2], [list.size, 4], [this.size, 4], [0, 2]) as Uint8Array<ArrayBuffer>], { type: "application/zip" });
  }
}
