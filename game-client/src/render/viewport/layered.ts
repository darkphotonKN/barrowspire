/**
 * A layered player figure on the backing px (FS-4X983 R19, R20; an opt-out from ADR-0057's rounding,
 * made here with its reason).
 *
 * The body sheet and its head layer share one frame box, but each frame is trimmed to its own pixels,
 * so their quads differ. Phaser rounds every quad corner on its own (`fullAuto`, `rounding.ts`): at a
 * zoom where a trim offset is not a whole number of backing px (the world camera's 1.2, a render
 * scale of 1.37), the body's and the head's texels land up to a backing px apart, and a fringe opens
 * or doubles along the seam their mutual holdouts cut (the I-4X983-1 spike's finding).
 *
 * So the two layers of a shown layered figure are drawn unrounded, with one transform, and the figure
 * as a whole is put on the backing px instead: for the frame, both are moved by the same sub-px
 * nudge that puts the top-left of the shared frame box on a backing px, and moved back once the scene
 * has drawn. Where rounding each corner was exact (a trim offset a whole number of backing px: zoom 1,
 * 1.5, 2), the corners land where rounding put them; elsewhere the layers keep one mapping and meet
 * without a seam.
 *
 * Assumes: the camera's scroll on the 1/zoom grid at prerender (`keepOnPixelGrid`), no flip, parents
 * unscaled and unturned, and Phaser's order prerender → cameras.render → render (ADR amendment).
 */

import { ROUND_MODE } from "./rounding";

/** The rounding mode a shown layered figure's layers draw with: none, one transform for both. */
export const LAYER_ROUND_MODE = "off";

/** A container a layer sits in: only its offset is read (figures are never scaled or turned in one). */
interface Parent {
  x: number;
  y: number;
  parentContainer: Parent | null;
}

/** What of a layer the nudge reads: where it stands and where its frame box starts from there. */
export interface PlacedLayer {
  x: number;
  y: number;
  displayOriginX: number;
  displayOriginY: number;
  scaleX: number;
  scaleY: number;
  parentContainer: Parent | null;
}

/** What of a camera the nudge reads: an origin-0 camera (ADR-0056), its zoom and scroll. */
export interface BackingCamera {
  x: number;
  y: number;
  zoomX: number;
  zoomY: number;
  scrollX: number;
  scrollY: number;
}

/**
 * World px to move a figure's layers by so the top-left of their shared frame box lands on a backing
 * px under `camera`: never more than half a backing px either way.
 */
export function backingNudge(layer: PlacedLayer, camera: BackingCamera): { dx: number; dy: number } {
  let x = layer.x;
  let y = layer.y;
  for (let p = layer.parentContainer; p; p = p.parentContainer) {
    x += p.x;
    y += p.y;
  }
  const onGrid = (world: number, scroll: number, zoom: number, offset: number) => {
    const backing = offset + zoom * (world - scroll);
    return (Math.round(backing) - backing) / zoom;
  };
  return {
    dx: onGrid(x - layer.displayOriginX * layer.scaleX, camera.scrollX, camera.zoomX, camera.x),
    dy: onGrid(y - layer.displayOriginY * layer.scaleY, camera.scrollY, camera.zoomY, camera.y),
  };
}

/** A layer as the scene's draw sees it: placed, shown or not, with its rounding mode. */
export type Layer = PlacedLayer & {
  visible: boolean;
  vertexRoundMode: string;
};

/** A body layer: a layer that says when it is destroyed. A Phaser Sprite or Image is one. */
export type BodyLayer = Layer & { once(event: "destroy", fn: () => void): unknown };

/** What of a scene `drawAsOne` reads: its draw's events and its main camera. A Phaser Scene is one. */
export interface LayeredScene {
  events: {
    on(event: "prerender" | "render", fn: () => void): unknown;
    off(event: "prerender" | "render", fn: () => void): unknown;
  };
  cameras: { main: BackingCamera };
}

/** A layered figure as {@link drawAsOne} draws it: placed for a camera's draw, then put back. */
interface Figure {
  place(camera: BackingCamera): void;
  restore(): void;
}

/** Every figure `drawAsOne` draws, by its body and by its head, while they live. */
const figures = new WeakMap<object, Figure>();

/** `body` and `head` as one figure: both unrounded and nudged together while the head shows. */
function asOne(body: Layer, head: Layer): Figure {
  let nudged: { dx: number; dy: number } | undefined;
  const figure: Figure = {
    place(camera) {
      figure.restore();
      const shown = head.visible && body.visible;
      body.vertexRoundMode = shown ? LAYER_ROUND_MODE : ROUND_MODE;
      head.vertexRoundMode = LAYER_ROUND_MODE;
      if (!shown) return;
      nudged = backingNudge(body, camera);
      for (const layer of [body, head]) {
        layer.x += nudged.dx;
        layer.y += nudged.dy;
      }
    },
    restore() {
      if (!nudged) return;
      for (const layer of [body, head]) {
        layer.x -= nudged.dx;
        layer.y -= nudged.dy;
      }
      nudged = undefined;
    },
  };
  return figure;
}

/**
 * Draws `body` and `head` as one figure on the backing px of `scene`'s main camera from now until the
 * body is destroyed: while the head shows, both unrounded and nudged together for each draw; while
 * it does not (a whole-figure look), the body rounded as every object is. A draw of the figure
 * outside the scene's own goes through {@link drawnAsOne}.
 */
export function drawAsOne(scene: LayeredScene, body: BodyLayer, head: Layer): void {
  const figure = asOne(body, head);
  figures.set(body, figure);
  figures.set(head, figure);
  const before = () => figure.place(scene.cameras.main);
  const after = () => figure.restore();
  scene.events.on("prerender", before);
  scene.events.on("render", after);
  body.once("destroy", () => {
    scene.events.off("prerender", before);
    scene.events.off("render", after);
    figures.delete(body);
    figures.delete(head);
  });
}

/**
 * Runs `draw` with every figure {@link drawAsOne} draws among `objects` (its body or its head, or a
 * container holding either, however deep) placed for `camera` as the scene's draw places it for its
 * main camera, and put back after. For a draw of a figure outside the scene's own, such as a render
 * texture's stamps (the indoor blackout's mask), which holds the px the screen shows only when the
 * figure lands as it does there: `camera`'s scroll on the same 1/zoom grid as the main camera's.
 */
export function drawnAsOne<T>(objects: Iterable<object>, camera: BackingCamera, draw: () => T): T {
  const found = new Set<Figure>();
  const visit = (o: object): void => {
    const figure = figures.get(o);
    if (figure) found.add(figure);
    const list = (o as { list?: unknown }).list;
    if (Array.isArray(list)) for (const child of list) if (typeof child === "object" && child) visit(child);
  };
  for (const o of objects) visit(o);
  for (const figure of found) figure.place(camera);
  try {
    return draw();
  } finally {
    for (const figure of found) figure.restore();
  }
}
