import { describe, expect, it } from "vitest";
import { addItem } from "board-model";
import { screenToWorld, type Camera } from "./camera.ts";
import { createHarness } from "./editor-harness.ts";
import { Fingers, WheelReader, pinchCamera } from "./gestures.ts";

const HOME: Camera = { x: 0, y: 0, zoom: 1 };
const AT = { x: 100, y: 50 };
const wheel = (deltaX: number, deltaY: number, more: object = {}) => ({ deltaX, deltaY, deltaMode: 0, ctrlKey: false, metaKey: false, ...more });

describe("req-001-gestures: fingers and wheels move the board", () => {
  it("AC-1: two fingers on a trackpad move the board, and a wheel zooms it", () => {
    const first = (e: ReturnType<typeof wheel>) => new WheelReader().apply(HOME, e, AT, 600, 0);
    expect(first(wheel(12, -30))).toEqual({ x: 12, y: -30, zoom: 1 });
    expect(first(wheel(0, 49))).toEqual({ x: 0, y: 49, zoom: 1 });
    expect(first(wheel(120, 0))).toEqual({ x: 120, y: 0, zoom: 1 });
    expect(first(wheel(0, -100)).zoom).toBeCloseTo(1.1);
    expect(first(wheel(0, 50)).zoom).toBeLessThan(1);
    // Firefox counts a wheel in lines.
    expect(first(wheel(0, -3, { deltaMode: 1 })).zoom).toBeGreaterThan(1);
    expect(new WheelReader().apply({ x: 0, y: 0, zoom: 2 }, wheel(10, 20), AT, 600, 0)).toEqual({ x: 5, y: 10, zoom: 2 });
  });

  it("AC-1: one movement keeps its meaning until it pauses", () => {
    const reader = new WheelReader();
    const zoomAfter = (deltaY: number, now: number) => reader.apply(HOME, wheel(0, deltaY), AT, 600, now).zoom;
    expect([zoomAfter(4, 0), zoomAfter(180, 100), zoomAfter(180, 350)]).toEqual([1, 1, 1]);
    expect(zoomAfter(180, 601)).toBeLessThan(1);
    // The tail of a wheel that runs out stays a zoom.
    expect(zoomAfter(10, 700)).toBeLessThan(1);
    expect(zoomAfter(10, 951)).toBe(1);
  });

  it("AC-1: a pinch on a trackpad zooms around the pointer", () => {
    for (const key of ["ctrlKey", "metaKey"]) {
      const camera = new WheelReader().apply(HOME, wheel(0, -10, { [key]: true }), AT, 600, 0);
      expect(camera.zoom).toBeCloseTo(Math.exp(0.1));
      expect(screenToWorld(camera, AT)).toEqual({ x: expect.closeTo(100) as number, y: expect.closeTo(50) as number });
      expect(new WheelReader().apply(HOME, wheel(0, 900, { [key]: true }), AT, 600, 0).zoom).toBeCloseTo(1.1 ** -3);
    }
  });

  it("AC-2: the board stays under two fingers, within the limits of the zoom", () => {
    const camera = pinchCamera({ x: 10, y: 20, zoom: 1 }, [{ x: 100, y: 100 }, { x: 200, y: 100 }], [{ x: 50, y: 150 }, { x: 250, y: 150 }]);
    expect(camera.zoom).toBe(2);
    expect(screenToWorld(camera, { x: 50, y: 150 })).toEqual({ x: 110, y: 120 });
    expect(screenToWorld(camera, { x: 250, y: 150 })).toEqual({ x: 210, y: 120 });
    const [near, far] = [[{ x: 0, y: 0 }, { x: 0, y: 0 }], [{ x: 0, y: 0 }, { x: 900, y: 0 }]] as const;
    expect([pinchCamera(HOME, near, far).zoom, pinchCamera(HOME, far, near).zoom, pinchCamera(HOME, near, near)]).toEqual([8, 0.1, HOME]);
  });

  it("AC-2: a second finger takes over, and a new press waits until every finger has left", () => {
    const fingers = new Fingers();
    expect([fingers.move(1, AT, HOME), fingers.up(1)]).toEqual([undefined, false]);
    expect(fingers.down(1, { x: 0, y: 0 })).toBe("press");
    expect(fingers.move(1, { x: 10, y: 0 }, HOME)).toBeUndefined();
    expect(fingers.down(2, { x: 110, y: 0 })).toBe("pinch");
    expect(fingers.move(2, { x: 210, y: 0 }, HOME)?.zoom).toBe(2);
    expect(fingers.down(3, { x: 0, y: 500 })).toBe("ignore");
    expect(fingers.move(3, { x: 0, y: 900 }, HOME)).toEqual(HOME);
    expect([fingers.up(3), fingers.up(1)]).toEqual([true, true]);
    expect(fingers.move(2, { x: 0, y: 0 }, HOME)).toEqual(HOME);
    expect(fingers.down(4, AT)).toBe("ignore");
    expect([fingers.up(2), fingers.up(4)]).toEqual([true, true]);
    expect(fingers.down(5, AT)).toBe("press");
    expect(fingers.up(5)).toBe(false);
  });

  it("AC-3: a press that the system ends takes back what it did", () => {
    const h = createHarness();
    const press = (x: number, y: number) => ({ pointerId: 1, button: 0, clientX: x, clientY: y }) as PointerEvent;
    const id = addItem(h.doc, { kind: "shape", shape: "rect", x: 0, y: 0, w: 100, h: 100 });
    h.editor.clearUndo();
    h.editor.pointerDown(press(50, 50), { x: 50, y: 50 });
    h.editor.pointerMove(press(250, 50), { x: 250, y: 50 });
    expect(h.item(id).x).not.toBe(0);
    h.editor.cancelPress();
    expect([h.item(id).x, h.editor.state.get().canUndo, h.editor.state.get().canRedo]).toEqual([0, false, false]);
    // The rest of that press does nothing.
    h.editor.pointerMove(press(300, 50), { x: 300, y: 50 });
    h.editor.pointerUp(press(300, 50));
    expect(h.item(id).x).toBe(0);
    for (const tool of ["pen", "note", "connector"] as const) {
      h.editor.setTool({ name: tool });
      h.editor.pointerDown(press(300, 300), { x: 300, y: 300 });
      h.editor.pointerMove(press(400, 400), { x: 400, y: 400 });
      h.editor.cancelPress();
      expect([tool, h.items().length]).toEqual([tool, 1]);
    }
    h.editor.cancelPress();
    // An earlier step stays.
    h.editor.setTool({ name: "select" });
    h.drag([[50, 50], [150, 50]]);
    const moved = h.item(id).x;
    h.editor.pointerDown(press(moved + 50, 50), { x: moved + 50, y: 50 });
    h.editor.cancelPress();
    expect([h.item(id).x, h.editor.state.get().canUndo]).toEqual([moved, true]);
  });
});
