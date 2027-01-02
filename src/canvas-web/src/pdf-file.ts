/** A JPEG picture, and its size in pixels. */
export interface PdfPicture {
  jpeg: Uint8Array;
  pixels: { w: number; h: number };
}

/** One page: its size on the board, and the pictures on it, each with its place from the top left corner. */
export interface PdfPage {
  size: { w: number; h: number };
  pictures: readonly (PdfPicture & { at: { x: number; y: number; w: number; h: number } })[];
}

/** The longest side that every PDF reader takes, in points. */
const MAX_SIDE = 14_400;
/** Points for each pixel of the board. */
const POINTS = 0.75;

/** Text of a PDF in any script, as UTF-16 in hexadecimal. */
const pdfText = (text: string): string => `<FEFF${[...Array(text.length).keys()].map((i) => text.charCodeAt(i).toString(16).padStart(4, "0")).join("").toUpperCase()}>`;

/** Writes a PDF from pictures. It needs no library, since a PDF holds JPEG as it is (ADR-0139). */
export function pdfFile(pages: readonly PdfPage[], title: string): Blob {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const put = (part: string | Uint8Array) => {
    const bytes = typeof part === "string" ? encoder.encode(part) : part;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (id: number, ...body: (string | Uint8Array)[]) => {
    offsets[id] = length;
    put(`${id} 0 obj\n`);
    body.forEach(put);
    put("\nendobj\n");
  };
  const pageIds: number[] = [];
  pages.reduce((id, { pictures }) => {
    pageIds.push(id);
    return id + 2 + pictures.length;
  }, 4);
  put("%PDF-1.4\n");
  // Four bytes past ASCII tell a mail program that the file isn't text.
  put(Uint8Array.of(0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a));
  object(1, "<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /DisplayDocTitle true >> >>");
  object(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] >>`);
  object(3, `<< /Title ${pdfText(title)} /Producer (Live Board) >>`);
  pages.forEach(({ pictures, size }, i) => {
    const id = pageIds[i] as number;
    const scale = Math.min(POINTS, MAX_SIDE / Math.max(size.w, size.h));
    const [w, h] = [size.w, size.h].map((side) => Math.max(3, side * scale)) as [number, number];
    const number = (value: number) => value.toFixed(2);
    // A PDF counts up from the bottom left corner.
    const draw = pictures.map(({ at }, n) => `q ${number((at.w / size.w) * w)} 0 0 ${number((at.h / size.h) * h)} ${number((at.x / size.w) * w)} ${number(h - ((at.y + at.h) / size.h) * h)} cm /P${n} Do Q`).join("\n");
    object(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${number(w)} ${number(h)}] /Resources << /XObject << ${pictures.map((_, n) => `/P${n} ${id + 2 + n} 0 R`).join(" ")} >> >> /Contents ${id + 1} 0 R >>`);
    object(id + 1, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
    pictures.forEach(({ jpeg, pixels }, n) =>
      object(id + 2 + n, `<< /Type /XObject /Subtype /Image /Width ${pixels.w} /Height ${pixels.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`, jpeg, "\nendstream"));
  });
  const start = length;
  put(`xref\n0 ${offsets.length}\n0000000000 65535 f \n${offsets.slice(1).map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}`);
  put(`trailer\n<< /Size ${offsets.length} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${start}\n%%EOF\n`);
  return new Blob(parts as Uint8Array<ArrayBuffer>[], { type: "application/pdf" });
}

/** Turns a drawing of the board into JPEG, which a PDF takes as it is. */
export async function jpegOf(png: Blob): Promise<PdfPicture | null> {
  const bitmap = await createImageBitmap(png);
  const { width: w, height: h } = bitmap;
  const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
  return blob && { jpeg: new Uint8Array(await blob.arrayBuffer()), pixels: { w, h } };
}

/** The longest side of a part, which gives two pixels for each one of the board. */
const PART = 2800;
/** More parts than these make a file that few programs open, so a huge board loses sharpness in place of that. */
const MAX_PARTS = 36;

/** The parts of a large sheet, which the page draws one after the other (ADR-0152). Each lies inside the sheet, in whole pixels of the board. */
export function partsOf({ x, y, w, h }: { x: number; y: number; w: number; h: number }): { x: number; y: number; w: number; h: number }[] {
  let side = PART;
  while (Math.ceil(w / side) * Math.ceil(h / side) > MAX_PARTS) side = Math.ceil(side * 1.1);
  const steps = (length: number) => Array.from({ length: Math.ceil(length / side) }, (_, i) => [i * side, Math.min(side, length - i * side)] as const);
  return steps(h).flatMap(([top, high]) => steps(w).map(([left, wide]) => ({ x: x + left, y: y + top, w: wide, h: high })));
}
