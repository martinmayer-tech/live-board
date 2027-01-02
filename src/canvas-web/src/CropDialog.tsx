import { CORNERS, cropOf, type ElementOf } from "board-model";
import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent } from "react";
import type { BoardEditor } from "./board-editor.ts";
import type { BoardPictures } from "./board-pictures.ts";
import { RATIOS, boxOfCrop, cropOfBox, moveInside, pullInside, ratioBox, type Corners } from "./crop-box.ts";
import type { Box, Handle } from "./geometry.ts";
import { Icon } from "./Icon.tsx";
import { cornersOf } from "./media-card.ts";

const HANDLES: readonly Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const CORNER_NAMES: Record<Corners, string> = { square: "Square corners", round: "Round corners", circle: "Circle" };
const SIDES = [["x", "Left"], ["y", "Top"], ["w", "Width"], ["h", "Height"]] as const;
/** How far an arrow key goes, as a share of the picture. */
const STEP = 0.01;

/** Chooses the part of a picture that shows. The picture itself stays whole (ADR-0153). */
export function CropDialog({ editor, pictures }: { editor: BoardEditor; pictures: BoardPictures }) {
  const { dialog, selected } = useSyncExternalStore(editor.state.subscribe, editor.state.get);
  useSyncExternalStore(pictures.state.subscribe, () => pictures.state.get().loaded);
  const [item] = selected;
  if (dialog !== "crop" || item?.kind !== "image") return null;
  const bitmap = pictures.bitmapOf(item.picture);
  const address = pictures.addressOf(item.picture);
  return bitmap && address ? <Cropper key={item.id} item={item} size={{ w: bitmap.width, h: bitmap.height }} address={address} editor={editor} /> : null;
}

function Cropper({ item, size, address, editor }: { item: ElementOf<"image">; size: { w: number; h: number }; address: string; editor: BoardEditor }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box>(() => boxOfCrop(cropOf(item.crop), size));
  const [ratio, setRatio] = useState<number | null>(null);
  const [corners, setCorners] = useState<Corners>(item.corners);
  const drag = useRef<{ x: number; y: number; from: Box; handle: Handle | null } | null>(null);
  useEffect(() => dialog.current?.showModal(), []);
  const close = () => {
    editor.showDialog(null);
    editor.focus();
  };
  const choose = (next: number | null) => {
    setRatio(next);
    if (next) setBox(ratioBox(box, next, size));
  };
  const begin = (e: PointerEvent<HTMLElement>, handle: Handle | null) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, from: box, handle };
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    const width = stage.current?.clientWidth;
    if (!drag.current || !width) return;
    const { x, y, from, handle } = drag.current;
    const scale = size.w / width;
    const [dx, dy] = [(e.clientX - x) * scale, (e.clientY - y) * scale];
    setBox(handle ? pullInside(from, handle, dx, dy, size, ratio) : moveInside(from, dx, dy, size));
  };
  const end = () => (drag.current = null);
  const onKeyDown = (e: KeyboardEvent) => {
    const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key] ?? [];
    if (dx === undefined || dy === undefined) return;
    e.preventDefault();
    const [x, y] = [dx * STEP * size.w, dy * STEP * size.h];
    setBox(e.shiftKey ? pullInside(box, dx ? "e" : "s", x, y, size, ratio) : moveInside(box, x, y, size));
  };
  const crop = cropOfBox(box, size);
  const percent = (share: number) => Math.round(share * 1000) / 10;
  const write = (side: (typeof SIDES)[number][0], value: number) => {
    if (!Number.isFinite(value)) return;
    const wanted = (value / 100) * (side === "x" || side === "w" ? size.w : size.h);
    if (side === "x") setBox(moveInside(box, wanted - box.x, 0, size));
    else if (side === "y") setBox(moveInside(box, 0, wanted - box.y, size));
    else if (side === "w") setBox(pullInside(box, "e", wanted - box.w, 0, size, ratio));
    else setBox(pullInside(box, "s", 0, wanted - box.h, size, ratio));
  };
  const scale = `${100 / size.w}cqw`;
  const radius = cornersOf({ corners, w: box.w, h: box.h });
  const place = { left: `${percent(crop.x)}%`, top: `${percent(crop.y)}%`, width: `${crop.w * 100}%`, height: `${crop.h * 100}%` };
  return (
    <dialog ref={dialog} className="gallery crop" aria-label="Crop the picture" data-testid="crop-dialog" onClose={close}>
      <div className="gallery-body">
        <header>
          <h2>Crop the picture</h2>
          <button type="button" className="icon-button" aria-label="Close" onClick={close}><Icon name="close" /></button>
        </header>
        <div className="panel-row" role="group" aria-label="Shape">
          {RATIOS.map(([name, value]) => <button key={name} type="button" className="text-button" data-testid={`ratio-${name.replaceAll(" ", "")}`} aria-pressed={ratio === value} onClick={() => choose(value)}>{name}</button>)}
          <span className="bar-line" />
          {CORNERS.map((name) => (
            <button
              key={name} type="button" className="text-button" data-testid={`corners-${name}`} aria-pressed={corners === name} onClick={() => {
                setCorners(name);
                if (name === "circle") choose(1);
              }}
            >
              {CORNER_NAMES[name]}
            </button>
          ))}
        </div>
        <div className="crop-room">
          <div ref={stage} className="crop-stage" style={{ aspectRatio: `${size.w} / ${size.h}`, maxWidth: `calc(52vh * ${size.w / size.h})` }}>
            <img src={address} alt={item.alt} draggable={false} />
            <div
              className="crop-part" role="group" tabIndex={0} data-testid="crop-part" aria-label="The part that stays. Arrow keys move it, and with Shift they change its size"
              style={{ ...place, ...(radius ? { borderRadius: `calc(${radius.rx} * ${scale}) / calc(${radius.ry} * ${scale})` } : {}) }}
              onPointerDown={(e) => begin(e, null)} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onKeyDown={onKeyDown}
            />
            <div className="crop-handles" style={place}>
              {HANDLES.map((handle) => <span key={handle} className={`crop-handle ${handle}`} data-testid={`crop-${handle}`} onPointerDown={(e) => begin(e, handle)} onPointerMove={move} onPointerUp={end} onPointerCancel={end} />)}
            </div>
          </div>
        </div>
        <div className="panel-row crop-numbers" role="group" aria-label="Place and size in percent">
          {SIDES.map(([side, name]) => (
            <label key={side}>{name} <input type="number" min={0} max={100} step={1} data-testid={`crop-number-${side}`} value={percent(crop[side])} onChange={(e) => write(side, e.target.valueAsNumber)} /> %</label>
          ))}
        </div>
        <footer>
          <button
            type="button" className="text-button" data-testid="crop-whole" onClick={() => {
              setRatio(null);
              setCorners("square");
              setBox({ x: 0, y: 0, ...size });
            }}
          >
            The whole picture
          </button>
          <button
            type="button" className="text-button strong" data-testid="crop-done" onClick={() => {
              editor.crop(item.id, crop, corners);
              close();
            }}
          >
            Crop
          </button>
        </footer>
      </div>
    </dialog>
  );
}
