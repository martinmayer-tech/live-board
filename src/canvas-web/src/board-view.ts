import { Application, Container, Graphics, Rectangle, Texture } from "pixi.js";
import { ItemReader, listLayers, onLayers, type BoardItem } from "board-model";
import type * as Y from "yjs";
import { BoardEditor, type Surface } from "./board-editor.ts";
import { diffItems, gridLayout, sameLook, textResolution } from "./board-input.ts";
import { Fingers, WheelReader } from "./gestures.ts";
import { inSight, readable } from "./board-sight.ts";
import { coverCamera, screenToWorld, worldToScreen } from "./camera.ts";
import type { Camera, Point } from "./camera.ts";
import type { View } from "board-model";
import type { Box, GuideLine } from "./geometry.ts";
import { measureText } from "./item-text.ts";
import { codeLayout } from "./code-layout.ts";
import { gridChoice } from "./grid-choice.ts";
import { tableLayout } from "./table-layout.ts";
import { drawItem, labelHeight, strokeInk } from "./item-draw.ts";
import { isText } from "./rich-draw.ts";
import { scaleFor, type Drawing } from "./board-export.ts";
import { watchPixelRatio } from "./pixel-ratio.ts";
import { SelectionOutline } from "./selection-outline.ts";

/** How many texts one frame draws anew. The rest follow in the next frames, so a zoom never stops for them. */
const TEXTS_PER_FRAME = 60;
/** Text keeps its last drawing until a zoom has rested this long. */
const ZOOM_REST_MS = 120;
const HELPER_COLOUR = 0x2f5bd3;

/** True over a list, a dialog, or a text field, where the wheel scrolls and doesn't zoom the board. */
const scrolls = (target: Element): boolean => target.closest("textarea, dialog, .thread, .thread-list, .parts-panel, .link-list, .scroll-panel") !== null;

/** PixiJS board view. Draws the items of the Y.Doc, and hands presses and keys to the editor. */
export class BoardView {
  private camera: Camera = { x: 0, y: 0, zoom: 1 };
  private items: BoardItem[] = [];
  private readonly outline: SelectionOutline;
  private readonly grid = new Graphics();
  private readonly helpers = new Graphics();
  /** A render group moves as one on the graphics card, so a pan packs no object again. PixiJS looks for no pointer in it. */
  private readonly world = new Container({ sortableChildren: true, isRenderGroup: true, eventMode: "none" });
  private readonly reader: ItemReader;
  /** One container for each item that came into sight, so an update redraws only what it changed (ADR-0014, ADR-0123). */
  private readonly views = new Map<string, Container>();
  /** The item whose text a textarea covers. */
  private covered: string | null = null;
  private readonly fingers = new Fingers();
  private readonly wheel = new WheelReader();
  readonly editor: BoardEditor;
  /** Receives the pointer's world point on each move, and `null` when it leaves the canvas. */
  onPointerWorld: ((world: Point | null) => void) | undefined;
  /** Runs when the person moves the camera, and not when the page follows someone. */
  onOwnMove: (() => void) | undefined;
  private following = false;
  /** Finds a picture that the page has, or starts to load it. */
  private bitmapOf: (picture: string) => ImageBitmap | undefined = () => undefined;
  /** One texture for each picture, however many objects show it. */
  private readonly textures = new Map<string, Texture>();
  /** Changes how an item shows on this page alone, such as a note from private writing. */
  private mask: (item: BoardItem) => BoardItem = (item) => item;
  /** Runs after each camera change. */
  onCameraChange: (() => void) | undefined;
  /** Runs with true when the browser takes the WebGL context back, and false when it returns it. */
  onSurfaceLost: ((lost: boolean) => void) | undefined;
  private readonly stopGrid: () => void;
  private readonly onDocUpdate = () => this.refreshItems();
  /** True when the camera has changed since the grid was last drawn (ADR-0092). */
  private gridStale = false;
  /** True when the next frame has something new to show, so a board at rest costs nothing (ADR-0123). */
  private stale = true;
  /** True while some text waits for a later frame. */
  private behind = false;
  private zoomedAt = Number.NEGATIVE_INFINITY;
  private lastZoom = 1;
  /** The resolution at which each object last drew its text. */
  private readonly sharpness = new WeakMap<Container, number>();
  /** Runs once a frame, and draws the grid before the render, so it never lags the notes (ADR-0092). */
  private readonly onFrame = () => {
    if (!this.stale && (!this.behind || this.zooming)) return;
    if (this.gridStale) this.drawGrid();
    this.showItems();
    this.stale = false;
    this.app.render();
  };
  private readonly onResize = () => {
    // PixiJS renders straight after a resize, so the grid cannot wait for the next frame (ADR-0092).
    this.drawGrid();
    this.showItems();
    this.editor.refresh();
  };

  private constructor(
    private readonly app: Application,
    private readonly doc: Y.Doc,
    private readonly overlay: HTMLElement,
    private readonly onItems: (items: readonly BoardItem[]) => void,
  ) {
    this.reader = new ItemReader(doc);
    this.editor = new BoardEditor(doc, this.surface());
    this.outline = new SelectionOutline({
      resize: (e, handle) => this.onGrip(e, () => this.editor.resize(e, handle, this.worldPoint(e))),
      link: (e, side) => this.onGrip(e, () => this.editor.linkFrom(e, side)),
      moveEnd: (e, end) => this.onGrip(e, () => this.editor.moveEnd(e, end)),
      moveBend: (e, at, isNew) => this.onGrip(e, () => this.editor.moveBend(e, at, isNew)),
    });
    this.stopGrid = gridChoice().state.subscribe(() => {
      this.gridStale = true;
      this.stale = true;
    });
    this.editor.state.subscribe(() => this.outline.show(this.editor.state.get()));
  }

  /** The part of this view that the editor may use. */
  private surface(): Surface {
    const read = <T>(get: () => T) => ({ get, enumerable: true });
    const methods = {
      viewSize: () => ({ w: this.app.screen.width, h: this.app.screen.height }),
      drawHelpers: (lines: readonly GuideLine[], box: Box | null) => this.drawHelpers(lines, box),
      drawStroke: (line: readonly Point[], look: Parameters<typeof strokeInk>[2]) => this.drawStroke(line, look),
      coverText: (id: string | null) => this.coverText(id),
      textHeight: (item: BoardItem) => (item.kind === "text" ? labelHeight(item) : item.kind === "table" ? tableLayout(item, measureText).least : item.kind === "code" ? codeLayout(item).height : item.h),
    };
    return Object.defineProperties(methods, {
      canvas: read(() => this.app.canvas),
      overlay: read(() => this.overlay),
      items: read(() => this.items),
      camera: {
        ...read(() => this.camera),
        set: (camera: Camera) => {
          this.camera = camera;
          this.applyCamera();
        },
      },
    }) as unknown as Surface;
  }

  static async create(
    host: HTMLElement,
    overlay: HTMLElement,
    doc: Y.Doc,
    onItems: (items: readonly BoardItem[]) => void,
  ): Promise<BoardView> {
    const app = new Application();
    await app.init({
      resizeTo: host,
      background: 0xf7f7f4,
      antialias: true,
      autoDensity: true,
      resolution: window.devicePixelRatio || 1,
      preference: "webgl",
    });
    const view = new BoardView(app, doc, overlay, onItems);
    view.mount(host);
    return view;
  }

  get currentCamera(): Camera {
    return this.camera;
  }

  /** The part of the board on the screen, in world units. */
  get visible(): View {
    const { x, y, zoom } = this.camera;
    return { x, y, w: Math.max(1, this.app.screen.width) / zoom, h: Math.max(1, this.app.screen.height) / zoom };
  }

  /** Shows what another person sees, as large as it fits here. */
  follow(view: View): void {
    this.following = true;
    this.camera = coverCamera(view, { w: this.app.screen.width, h: this.app.screen.height });
    this.applyCamera();
    this.following = false;
  }

  setMask(mask: (item: BoardItem) => BoardItem): void {
    this.mask = mask;
    this.refreshItems();
  }

  private readonly textureOf = (picture: string): Texture | undefined => {
    const known = this.textures.get(picture);
    if (known) return known;
    const bitmap = this.bitmapOf(picture);
    if (!bitmap) return undefined;
    const texture = Texture.from({ resource: bitmap, autoGenerateMipmaps: true }, true);
    this.textures.set(picture, texture);
    return texture;
  };

  /** Takes the source of pictures, and draws each object that waits for one. */
  setPictures(bitmapOf: (picture: string) => ImageBitmap | undefined): void {
    this.bitmapOf = bitmapOf;
    for (const item of this.items) {
      if (item.kind !== "image" || this.textures.has(item.picture) || !this.textureOf(item.picture)) continue;
      this.pictureCame.add(item.picture);
    }
    if (this.pictureCame.size) this.refreshItems();
    this.pictureCame.clear();
  }

  /** The pictures that came since the last draw. */
  private readonly pictureCame = new Set<string>();

  /** Draws items into a PNG file, as the board shows them. */
  async snapshot({ items, box }: Drawing): Promise<Blob | null> {
    const resolution = scaleFor(box);
    const target = new Container();
    for (const item of items) target.addChild(drawItem(item, resolution, this.textureOf));
    try {
      const canvas = this.app.renderer.extract.canvas({ target, frame: new Rectangle(box.x, box.y, box.w, box.h), resolution, clearColor: 0xf7f7f4, antialias: true });
      return await new Promise((resolve) => (canvas.toBlob ? canvas.toBlob(resolve, "image/png") : resolve(null)));
    } finally {
      target.destroy({ children: true });
    }
  }

  /** Commits the open editor's text while the document is still open (ADR-0055). */
  flush(): void {
    this.editor.closeText(true);
  }

  destroy(): void {
    this.hostListeners.abort();
    this.stopRatio();
    this.stopGrid();
    this.editor.destroy();
    this.outline.element.remove();
    this.doc.off("update", this.onDocUpdate);
    this.reader.stop();
    this.app.renderer.off("resize", this.onResize);
    this.app.ticker.remove(this.onFrame);
    this.app.destroy(true, { children: true });
    for (const texture of this.textures.values()) texture.destroy(true);
  }

  /** Stops the pixel ratio watcher (ADR-0060). */
  private stopRatio = () => {};
  /** The resolution that note text draws at, which grows with zoom (ADR-0060). */
  private textRes = 1;

  /** Removes the host listeners, since the host outlives the view. */
  private readonly hostListeners = new AbortController();

  private mount(host: HTMLElement): void {
    const canvas = this.app.canvas;
    canvas.dataset["testid"] = "board-canvas";
    // The canvas takes focus on a press, so it receives the delete keys.
    canvas.tabIndex = 0;
    canvas.ariaLabel = "Board. Press Enter to select an object, and question mark for the keys";
    // A screen reader then leaves the keys to the board, and SelectionStatus says what they do.
    canvas.role = "application";
    host.prepend(canvas);
    this.overlay.append(this.outline.element);
    // The canvas hands its events to the editor, so PixiJS needs none.
    this.app.stage.eventMode = "none";
    this.app.stage.addChild(this.grid, this.world, this.helpers);

    canvas.addEventListener("pointerdown", (e) => {
      const role = e.pointerType === "touch" ? this.fingers.down(e.pointerId, this.screenPoint(e)) : "press";
      if (role === "pinch") this.editor.cancelPress();
      if (role === "press") this.editor.pointerDown(e, this.worldPoint(e));
    });
    canvas.addEventListener("pointermove", (e) => {
      const camera = this.fingers.move(e.pointerId, this.screenPoint(e), this.camera);
      if (!camera) return this.editor.pointerMove(e, this.worldPoint(e));
      this.camera = camera;
      this.applyCamera();
    });
    canvas.addEventListener("pointerup", (e) => !this.fingers.up(e.pointerId) && this.editor.pointerUp(e));
    // The system took the pointer away, so nobody finished the press.
    canvas.addEventListener("pointercancel", (e) => !this.fingers.up(e.pointerId) && this.editor.cancelPress());
    // The right button pans, so its menu stays away.
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    // The host holds the overlays, so the cursor stays while the pointer is over the editor (ADR-0057).
    const signal = this.hostListeners.signal;
    host.addEventListener("pointermove", (e) => this.onPointerWorld?.(this.worldPoint(e)), { signal });
    host.addEventListener("pointerleave", () => this.onPointerWorld?.(null), { signal });
    canvas.addEventListener("dblclick", (e) => this.editor.doubleClick(this.worldPoint(e)));
    // A handle or a bar under the pointer must not stop the zoom. The textarea scrolls its own text.
    host.addEventListener("wheel", (e) => (e.target === canvas || !scrolls(e.target as Element)) && this.onWheel(e), { passive: false, signal });
    canvas.addEventListener("keydown", (e) => {
      if (this.editor.keyDown(e)) e.preventDefault();
    });
    canvas.addEventListener("keyup", (e) => this.editor.keyUp(e));
    canvas.addEventListener("blur", () => this.editor.releaseKeys());
    // The 2D canvas fallback never fires these.
    canvas.addEventListener("webglcontextlost", () => this.onSurfaceLost?.(true));
    canvas.addEventListener("webglcontextrestored", () => {
      this.stale = true;
      this.onSurfaceLost?.(false);
    });
    // The renderer fires resize after it applies the new size, so the grid reads the new screen.
    this.app.renderer.on("resize", this.onResize);
    // The view renders by itself, and only when something changed (ADR-0123).
    // eslint-disable-next-line @typescript-eslint/unbound-method -- PixiJS finds the callback by the function and its context.
    this.app.ticker.remove(this.app.render, this.app);
    this.app.ticker.add(this.onFrame);
    this.doc.on("update", this.onDocUpdate);
    // A browser zoom or a move to another monitor changes the ratio, so the renderer follows it (ADR-0060).
    this.stopRatio = watchPixelRatio(window, (ratio) => {
      this.app.renderer.resize(this.app.screen.width, this.app.screen.height, ratio);
      this.applyCamera();
    });

    this.applyCamera();
    this.refreshItems();
  }

  private screenPoint(e: MouseEvent): Point {
    const rect = this.app.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  private worldPoint(e: MouseEvent): Point {
    return screenToWorld(this.camera, this.screenPoint(e));
  }

  /** The place on the board under the pointer, such as for a file that lands there. */
  worldAt(e: MouseEvent): Point {
    return this.worldPoint(e);
  }

  private onGrip(e: PointerEvent, start: () => void): void {
    if (e.button !== 0) return;
    e.preventDefault();
    this.app.canvas.focus({ preventScroll: true });
    start();
  }

  private onWheel(e: WheelEvent): void {
    e.preventDefault();
    this.camera = this.wheel.apply(this.camera, e, this.screenPoint(e), this.app.canvas.clientHeight, performance.now());
    this.applyCamera();
  }

  private get zooming(): boolean {
    return performance.now() - this.zoomedAt < ZOOM_REST_MS;
  }

  private applyCamera(): void {
    if (this.camera.zoom !== this.lastZoom) this.zoomedAt = performance.now();
    this.lastZoom = this.camera.zoom;
    this.world.scale.set(this.camera.zoom);
    this.world.position.set(-this.camera.x * this.camera.zoom, -this.camera.y * this.camera.zoom);
    this.textRes = textResolution(this.app.renderer.resolution, this.camera.zoom);
    this.gridStale = true;
    this.stale = true;
    this.editor.refresh();
    if (!this.following) this.onOwnMove?.();
    this.onCameraChange?.();
  }

  /** What the drawn dots depend on, apart from their place. */
  private gridKey = "";

  /** Draws the grid in screen space for the visible part only, so it has no edge. A pan only shifts it. */
  private drawGrid(): void {
    this.gridStale = false;
    const { width, height } = this.app.screen;
    const { first, step, radius } = gridLayout(this.camera);
    this.grid.position.set(first.x, first.y);
    const { look } = gridChoice().state.get();
    const key = [step, radius, width, height, look].join();
    if (key === this.gridKey) return;
    this.gridKey = key;
    this.grid.clear();
    if (look === "none") return;
    if (look === "lines") {
      for (let x = 0; x < width + step; x += step) this.grid.moveTo(x, -step).lineTo(x, height + step);
      for (let y = 0; y < height + step; y += step) this.grid.moveTo(-step, y).lineTo(width + step, y);
      this.grid.stroke({ width: 1, color: 0xe2e2db });
      return;
    }
    for (let x = 0; x < width + step; x += step) {
      for (let y = 0; y < height + step; y += step) {
        this.grid.circle(x, y, radius);
      }
    }
    this.grid.fill(0xc4c4bc);
  }

  /** Draws the guide lines and the drag box in screen space, so they stay thin at any zoom. */
  private drawHelpers(lines: readonly GuideLine[], box: Box | null): void {
    this.stale = true;
    this.helpers.clear();
    for (const { axis, at, from, to } of lines) {
      const a = worldToScreen(this.camera, axis === "x" ? { x: at, y: from } : { x: from, y: at });
      const b = worldToScreen(this.camera, axis === "x" ? { x: at, y: to } : { x: to, y: at });
      this.helpers.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ width: 1, color: 0xd6336c });
    }
    if (!box) return;
    const corner = worldToScreen(this.camera, box);
    this.helpers
      .rect(corner.x, corner.y, box.w * this.camera.zoom, box.h * this.camera.zoom)
      .fill({ color: HELPER_COLOUR, alpha: 0.08 })
      .stroke({ width: 1, color: HELPER_COLOUR });
  }

  /** Draws the stroke that a hand is still making, in place of the other helpers. */
  private drawStroke(line: readonly Point[], look: Parameters<typeof strokeInk>[2]): void {
    this.stale = true;
    this.helpers.clear();
    strokeInk(this.helpers, line.map((point) => worldToScreen(this.camera, point)), { ...look, strokeWidth: look.strokeWidth * this.camera.zoom });
  }

  private coverText(id: string | null): void {
    this.covered = id;
    this.showItems();
  }

  /** Draws what came into sight, and hides what left it or is too small to read (ADR-0123). */
  private showItems(): void {
    this.stale = true;
    const { visible, camera } = this;
    let left = this.zooming ? 0 : TEXTS_PER_FRAME;
    this.behind = false;
    for (const [index, item] of this.items.entries()) {
      let view = this.views.get(item.id);
      const seen = inSight(item, visible);
      if (!view) {
        if (!seen) continue;
        view = drawItem(item, this.textRes, this.textureOf);
        this.views.set(item.id, view);
        this.world.addChild(view);
      }
      view.visible = seen;
      // The reader sorts from back to front, and that order is the draw order.
      view.zIndex = index;
      const text = view.children[1];
      if (!isText(text)) continue;
      text.visible = item.id !== this.covered && readable(item, camera.zoom);
      if (!seen || !text.visible || !text.text || this.sharpness.get(view) === this.textRes) continue;
      if (left-- > 0) {
        text.resolution = this.textRes;
        this.sharpness.set(view, this.textRes);
      } else {
        // Text of another size stays until its turn, and new text waits out of sight.
        text.visible = this.sharpness.has(view);
        this.behind = true;
      }
    }
  }

  private refreshItems(): void {
    const layers = listLayers(this.doc);
    const next = onLayers(this.reader.read(), layers).map(this.mask);
    const { added, changed, removed } = diffItems(this.items, next);
    const before = new Map(this.items.map((item) => [item.id, item]));
    const after = new Map(next.map((item) => [item.id, item]));
    // A move only shifts the container, so its text does not redraw (ADR-0092).
    const waiting = next.filter((item) => item.kind === "image" && this.pictureCame.has(item.picture) && !added.includes(item.id) && !changed.includes(item.id)).map((item) => item.id);
    const redrawn = [...waiting, ...changed.filter((id) => {
      const [old, item] = [before.get(id), after.get(id)];
      if (!old || !item || !sameLook(old, item)) return true;
      this.views.get(id)?.position.set(item.x, item.y);
      return false;
    })];
    // An unchanged item keeps its object, so the bars know that nothing happened to it.
    const touched = new Set([...added, ...changed]);
    this.editor.setLayers(layers);
    this.items = next.map((item) => (touched.has(item.id) ? item : (before.get(item.id) ?? item)));
    for (const id of [...removed, ...redrawn]) {
      this.views.get(id)?.destroy({ children: true });
      this.views.delete(id);
    }
    this.showItems();
    this.editor.refresh();
    this.onItems(this.items);
  }
}
