/** One page: a JPEG picture, its size in pixels, and the size of the page on the board. */
export interface PdfPage {
  jpeg: Uint8Array;
  pixels: { w: number; h: number };
  size: { w: number; h: number };
}

/** The longest side that every PDF reader takes, in points. */
const MAX_SIDE = 14_400;
/** Points for each pixel of the board. */
const POINTS = 0.75;

/** Text of a PDF in any script, as UTF-16 in hexadecimal. */
const pdfText = (text: string): string => `<FEFF${[...Array(text.length).keys()].map((i) => text.charCodeAt(i).toString(16).padStart(4, "0")).join("").toUpperCase()}>`;

/** Writes a PDF with one picture on each page. It needs no library, since a PDF holds JPEG as it is (ADR-0139). */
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
  const pageId = (i: number) => 4 + i * 3;
  put("%PDF-1.4\n");
  // Four bytes past ASCII tell a mail program that the file isn't text.
  put(Uint8Array.of(0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a));
  object(1, "<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /DisplayDocTitle true >> >>");
  object(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${pageId(i)} 0 R`).join(" ")}] >>`);
  object(3, `<< /Title ${pdfText(title)} /Producer (Live Board) >>`);
  pages.forEach(({ jpeg, pixels, size }, i) => {
    const id = pageId(i);
    const scale = Math.min(POINTS, MAX_SIDE / Math.max(size.w, size.h));
    const [w, h] = [size.w, size.h].map((side) => Math.max(3, side * scale).toFixed(2)) as [string, string];
    const draw = `q ${w} 0 0 ${h} 0 0 cm /P Do Q`;
    object(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /P ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`);
    object(id + 1, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
    object(id + 2, `<< /Type /XObject /Subtype /Image /Width ${pixels.w} /Height ${pixels.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`, jpeg, "\nendstream");
  });
  const start = length;
  put(`xref\n0 ${offsets.length}\n0000000000 65535 f \n${offsets.slice(1).map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}`);
  put(`trailer\n<< /Size ${offsets.length} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${start}\n%%EOF\n`);
  return new Blob(parts as Uint8Array<ArrayBuffer>[], { type: "application/pdf" });
}

/** Turns a drawing of the board into JPEG, which a PDF takes as it is. */
export async function jpegOf(png: Blob): Promise<Pick<PdfPage, "jpeg" | "pixels"> | null> {
  const bitmap = await createImageBitmap(png);
  const { width: w, height: h } = bitmap;
  const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
  return blob && { jpeg: new Uint8Array(await blob.arrayBuffer()), pixels: { w, h } };
}
