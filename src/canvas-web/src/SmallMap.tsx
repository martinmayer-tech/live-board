import { useEffect, useRef, useSyncExternalStore, type PointerEvent } from "react";
import type { BoardEditor } from "./board-editor.ts";
import type { Peers } from "./cursors.ts";
import { drawMap, keepMap, MAP_SIZE, mapScale, onBoard, type MapScale } from "./small-map.ts";

/** The whole board in a corner, with the view of this person and the pointers of others (ADR-0132). */
export function SmallMap({ editor, peers }: { editor: BoardEditor; peers: Peers }) {
  const { map } = useSyncExternalStore(editor.state.subscribe, editor.state.get);
  useEffect(() => keepMap(() => localStorage, map), [map]);
  return map ? <MapView editor={editor} peers={peers} /> : null;
}

function MapView({ editor, peers }: { editor: BoardEditor; peers: Peers }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  /** The scale at the start of a drag, so the map keeps still under the pointer. */
  const held = useRef<MapScale | null>(null);
  useEffect(() => {
    const element = canvas.current;
    const pen = element?.getContext("2d");
    if (!element || !pen) return;
    const ratio = window.devicePixelRatio || 1;
    [element.width, element.height] = [MAP_SIZE.w * ratio, MAP_SIZE.h * ratio];
    let frame = 0;
    const draw = () => {
      frame = 0;
      const view = editor.view;
      drawMap(pen, ratio, editor.shown.get().items, view, peers.all.values(), held.current ?? undefined);
    };
    const ask = () => {
      frame ||= requestAnimationFrame(draw);
    };
    ask();
    const stops = [editor.shown.subscribe(ask), peers.subscribe(ask)];
    return () => {
      cancelAnimationFrame(frame);
      stops.forEach((stop) => stop());
    };
  }, [editor, peers]);
  const go = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!held.current) return;
    const { left, top } = e.currentTarget.getBoundingClientRect();
    editor.lookAt(onBoard(held.current, { x: e.clientX - left, y: e.clientY - top }));
  };
  return (
    <canvas
      ref={canvas}
      className="small-map"
      style={{ width: MAP_SIZE.w, height: MAP_SIZE.h }}
      role="img"
      aria-label="Map of the board. Press a place to go there"
      data-testid="small-map"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        held.current = mapScale(editor.shown.get().items, editor.view);
        go(e);
      }}
      onPointerMove={go}
      onLostPointerCapture={() => (held.current = null)}
    />
  );
}
