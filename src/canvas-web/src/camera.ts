export interface Point {
  x: number;
  y: number;
}

/** World point at the top-left of the window, plus the scale. screen = (world - {x,y}) * zoom. */
export interface Camera {
  x: number;
  y: number;
  zoom: number;
}

export const ZOOM_STEP = 1.1;
export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 8;

export function worldToScreen(camera: Camera, world: Point): Point {
  return { x: (world.x - camera.x) * camera.zoom, y: (world.y - camera.y) * camera.zoom };
}

export function screenToWorld(camera: Camera, screen: Point): Point {
  return { x: screen.x / camera.zoom + camera.x, y: screen.y / camera.zoom + camera.y };
}

/** Moves the content by a screen delta, so the camera moves the opposite way in world units. */
export function panBy(camera: Camera, dxScreen: number, dyScreen: number): Camera {
  return { ...camera, x: camera.x - dxScreen / camera.zoom, y: camera.y - dyScreen / camera.zoom };
}

/** Zooms by `steps` of 1.1 and keeps the world point under `screenPoint` fixed. */
export function zoomAt(camera: Camera, screenPoint: Point, steps: number): Camera {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, camera.zoom * ZOOM_STEP ** steps));
  const world = screenToWorld(camera, screenPoint);
  return { x: world.x - screenPoint.x / zoom, y: world.y - screenPoint.y / zoom, zoom };
}

/** Zooms to an exact scale around the middle of the view. */
export function zoomTo(camera: Camera, view: { w: number; h: number }, zoom: number): Camera {
  const steps = Math.log(zoom / camera.zoom) / Math.log(ZOOM_STEP);
  return zoomAt(camera, { x: view.w / 2, y: view.h / 2 }, steps);
}

/** The camera that shows a whole box with a margin, and never closer than `closest`. */
export function fitCamera(box: { x: number; y: number; w: number; h: number }, view: { w: number; h: number }, margin = 80, closest = 1): Camera {
  const room = (side: number) => Math.max(1, side - 2 * margin);
  const wanted = Math.min(room(view.w) / Math.max(1, box.w), room(view.h) / Math.max(1, box.h), closest);
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, wanted));
  return { x: box.x + box.w / 2 - view.w / 2 / zoom, y: box.y + box.h / 2 - view.h / 2 / zoom, zoom };
}

/** The camera that shows a whole view of another size, at the largest zoom that fits. */
export function coverCamera(view: { x: number; y: number; w: number; h: number }, screen: { w: number; h: number }): Camera {
  const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, screen.w / view.w, screen.h / view.h));
  return { x: view.x + view.w / 2 - screen.w / 2 / zoom, y: view.y + view.h / 2 - screen.h / 2 / zoom, zoom };
}
