/**
 * A web font the canvas draws with but no DOM text uses (the notice hand, `CANVAS_FONT.notice`): the browser
 * loads a face only when something asks for it, and Phaser rasterises a text once, in whatever face is there as
 * it is made. So a canvas that writes in such a face first asks for it here, draws with what it has, and draws
 * again once the face has come. Without a document (a test, the server) every face counts as there.
 */

/** The document's fonts, as far as they are read here. */
export type FontSet = Pick<FontFaceSet, "load" | "check">;

const asked = new WeakMap<FontSet, Map<string, Promise<boolean>>>();

function fontSet(): FontSet | undefined {
  return typeof document === "undefined" ? undefined : (document.fonts as FontSet | undefined);
}

/** A CSS font shorthand for `family` (a stack, as `CANVAS_FONT` gives it) at a size the browser loads it at. */
const shorthand = (family: string) => `16px ${family}`;

/** Whether the face `family` names first is there to draw with now: true where there is no document to ask. */
export function canvasFontLoaded(family: string, fonts: FontSet | undefined = fontSet()): boolean {
  if (!fonts) return true;
  try {
    return fonts.check(shorthand(family));
  } catch {
    return true;
  }
}

/**
 * Asks for the face `family` names, once per family: settles true once it is there to draw with, false if it
 * could not be had (the fallback in the stack is drawn then). At once where there is no document.
 */
export function canvasFontReady(family: string, fonts: FontSet | undefined = fontSet()): Promise<boolean> {
  if (!fonts) return Promise.resolve(true);
  let mine = asked.get(fonts);
  if (!mine) asked.set(fonts, (mine = new Map()));
  let ready = mine.get(family);
  if (!ready) {
    ready = fonts.load(shorthand(family)).then(
      (faces) => faces.length > 0,
      () => false,
    );
    mine.set(family, ready);
  }
  return ready;
}
