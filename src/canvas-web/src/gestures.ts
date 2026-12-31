import { MAX_WHEEL_STEPS, wheelSteps } from "./board-input.ts";
import { MAX_ZOOM, MIN_ZOOM, ZOOM_STEP, panBy, screenToWorld, zoomAt, type Camera, type Point } from "./camera.ts";

/** A mouse wheel turns in jumps of at least this many pixels, and fingers move in smaller ones. */
const WHEEL_JUMP = 50;
/** Events closer together than this belong to one movement, which keeps its meaning. */
const SAME_MOVE_MS = 250;
/** The browser reports a pinch as a wheel with Ctrl, where 100 pixels scale by e. */
const PINCH_PIXELS = 100;

type Wheel = Pick<WheelEvent, "deltaX" | "deltaY" | "deltaMode" | "ctrlKey" | "metaKey">;

/** Tells two fingers on a trackpad from a mouse wheel: fingers move the board, and a wheel zooms it (ADR-0124). */
export class WheelReader {
  private pans = false;
  private last = Number.NEGATIVE_INFINITY;

  /** The camera after a wheel event at a point of the screen. */
  apply(camera: Camera, e: Wheel, at: Point, pageHeight: number, now: number): Camera {
    if (e.ctrlKey || e.metaKey) {
      const steps = -e.deltaY / PINCH_PIXELS / Math.log(ZOOM_STEP);
      return zoomAt(camera, at, Math.max(-MAX_WHEEL_STEPS, Math.min(MAX_WHEEL_STEPS, steps)));
    }
    if (now - this.last > SAME_MOVE_MS) this.pans = e.deltaMode === 0 && (e.deltaX !== 0 || Math.abs(e.deltaY) < WHEEL_JUMP);
    this.last = now;
    if (this.pans) return panBy(camera, -e.deltaX, -e.deltaY);
    return zoomAt(camera, at, wheelSteps(e.deltaY, e.deltaMode, pageHeight));
  }
}

type Two = readonly [Point, Point];
const middle = ([a, b]: Two): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const gap = ([a, b]: Two): number => Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));

/** The camera that keeps the board under two fingers while they move. */
export function pinchCamera(camera: Camera, before: Two, after: Two): Camera {
  const held = screenToWorld(camera, middle(before));
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, (camera.zoom * gap(after)) / gap(before)));
  const to = middle(after);
  return { x: held.x - to.x / zoom, y: held.y - to.y / zoom, zoom };
}

/** Follows the fingers on a touch screen. Two of them move and zoom the board, whatever the tool. */
export class Fingers {
  private readonly at = new Map<number, Point>();
  private pinching = false;

  /** Returns "pinch" when a second finger takes over, "ignore" for more fingers, and "press" for the first. */
  down(id: number, point: Point): "press" | "pinch" | "ignore" {
    this.at.set(id, point);
    if (this.pinching) return "ignore";
    this.pinching = this.at.size === 2;
    return this.pinching ? "pinch" : "press";
  }

  /** The new camera, or undefined when the finger belongs to a press. */
  move(id: number, point: Point, camera: Camera): Camera | undefined {
    if (!this.at.has(id)) return undefined;
    const two = (): Point[] => [...this.at.values()].slice(0, 2);
    const before = two();
    this.at.set(id, point);
    if (!this.pinching) return undefined;
    return before.length === 2 ? pinchCamera(camera, before as unknown as Two, two() as unknown as Two) : camera;
  }

  /** Returns true when the finger belonged to a pinch. A pinch ends once every finger has left. */
  up(id: number): boolean {
    const pinched = this.pinching && this.at.has(id);
    this.at.delete(id);
    if (this.at.size === 0) this.pinching = false;
    return pinched;
  }
}
