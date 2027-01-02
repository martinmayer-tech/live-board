import { describe, expect, it, vi } from "vitest";
import { jpegOf, pdfFile } from "./pdf-file.ts";

const picture = (x: number, y: number, w: number, h: number) => ({ jpeg: Uint8Array.of(0xff, 0xd8, 0x0a, 0x80, 0xff, 0xd9), pixels: { w: 2 * w, h: 2 * h }, at: { x, y, w, h } });
const page = (w: number, h: number) => ({ size: { w, h }, pictures: [picture(0, 0, w, h)] });
const latin = async (blob: Blob) => Buffer.from(await blob.arrayBuffer()).toString("latin1");

describe("0000155 REQ-002: a PDF with a page for each frame", () => {
  it("AC-1: writes each page in its own size, with the picture as it is", async () => {
    const file = pdfFile([page(400, 200), page(100, 300)], "Plän 🎉");
    const text = await latin(file);
    expect(file.type).toBe("application/pdf");
    expect(text.startsWith("%PDF-1.4\n") && text.endsWith("%%EOF\n")).toBe(true);
    expect(text.match(/\/MediaBox \[[^\]]*\]/g)).toEqual(["/MediaBox [0 0 300.00 150.00]", "/MediaBox [0 0 75.00 225.00]"]);
    expect(text).toContain("/Count 2 /Kids [4 0 R 7 0 R]");
    expect(text).toContain("/Width 800 /Height 400");
    expect(text).toContain("/Title <FEFF0050006C00E4006E0020D83CDF89>");
    expect(text.split("\xff\xd8\n\x80\xff\xd9")).toHaveLength(3);
  });

  it("AC-1: its table points at each object, so a strict reader opens it", async () => {
    const text = await latin(pdfFile([page(400, 200), page(100, 300)], "x"));
    const start = Number(/startxref\n(\d+)/.exec(text)?.[1]);
    expect(text.slice(start, start + 10)).toBe("xref\n0 10\n");
    const offsets = [...text.slice(start).matchAll(/^(\d{10}) 00000 n $/gm)].map(([, offset]) => Number(offset));
    expect(offsets.map((offset, i) => text.slice(offset, offset + 7) === `${i + 1} 0 obj`)).toEqual(Array(9).fill(true));
  });

  it("AC-1: a frame of any size stays within what a reader takes", async () => {
    const text = await latin(pdfFile([page(40_000, 20_000)], "x"));
    expect(text).toContain("/MediaBox [0 0 14400.00 7200.00]");
  });

  it("AC-1: turns a drawing into JPEG", async () => {
    const close = vi.fn();
    vi.stubGlobal("createImageBitmap", () => Promise.resolve({ width: 8, height: 4, close }));
    let made: Blob | null = new Blob([Uint8Array.of(1, 2)]);
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => ({ drawImage: () => {} }), toBlob: (done: (blob: Blob | null) => void) => done(made) }) });
    expect(await jpegOf(new Blob())).toEqual({ jpeg: Uint8Array.of(1, 2), pixels: { w: 8, h: 4 } });
    made = null;
    expect(await jpegOf(new Blob())).toBeNull();
    expect(close).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });
});
