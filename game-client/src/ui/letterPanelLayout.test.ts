import { describe, expect, it } from "vitest";
import {
  letterPanelFrame,
  listWindow,
  scrolledList,
  BODY_SCROLL_THUMB_MIN,
  bodyScrollTrack,
  bodyScrollThumb,
  bodyScrollAt,
  type Rect,
} from "./letterPanelLayout";
import { PANEL_TITLE_BAND } from "./panelFrame";

// FS-1GZGD R33, R36, R37, R39 (D11, D14). I-1GZGD-6 and -7: where the envelope and the letter panel's parts sit.

const SCREEN = { width: 1080, height: 720 };

const inside = (inner: Rect, outer: Rect) =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height;

const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

describe("letterPanelFrame (R36, R37)", () => {
  it("centres the panel, with the list left and the letter right, apart", () => {
    const f = letterPanelFrame(SCREEN, 0);
    for (const part of [f.close, f.list, f.detail, f.body])
      expect(inside(part, f.panel)).toBe(true);
    expect(f.list.x + f.list.width).toBeLessThan(f.detail.x);
    expect(overlaps(f.close, f.detail)).toBe(false);
  });

  it("keeps the contents under the title band", () => {
    for (const screen of [SCREEN, { width: 1280, height: 720 }]) {
      const f = letterPanelFrame(screen, 2);
      for (const part of [f.list, f.detail]) expect(part.y).toBeGreaterThanOrEqual(f.panel.y + PANEL_TITLE_BAND);
    }
  });

  it("has no Enclosed row without enclosures, and the body runs down to the Delete button's row", () => {
    const f = letterPanelFrame(SCREEN, 0);
    expect(f.enclosed).toBeNull();
    expect(f.body.y + f.body.height).toBeLessThan(f.delete.y);
    expect(f.body.y + f.body.height).toBeGreaterThan(f.delete.y - 20);
  });

  it("puts the Enclosed row under the body, a slot per enclosure, clear of the Take button's place", () => {
    const f = letterPanelFrame(SCREEN, 3);
    const enclosed = f.enclosed!;
    expect(enclosed.slots).toHaveLength(3);
    expect(f.body.y + f.body.height).toBeLessThanOrEqual(enclosed.caption.y);
    for (const slot of enclosed.slots) {
      expect(inside(slot, f.detail)).toBe(true);
      expect(overlaps(slot, enclosed.take)).toBe(false);
    }
    expect(inside(enclosed.take, f.detail)).toBe(true);
  });

  it("wraps ten enclosures onto a second row without overlap, every slot inside the letter", () => {
    const f = letterPanelFrame(SCREEN, 10);
    const slots = f.enclosed!.slots;
    expect(new Set(slots.map((s) => s.y)).size).toBe(2);
    slots.forEach((a, i) =>
      slots.slice(i + 1).forEach((b) => expect(overlaps(a, b)).toBe(false)),
    );
    for (const slot of slots) expect(inside(slot, f.detail)).toBe(true);
    expect(f.body.height).toBeGreaterThan(60);
  });

  // §Change: Delete letters L18, L19, L22. I-1GZGD-16.
  it("stands Delete left of Take at the right end of the Enclosed row, the slots clear of both", () => {
    for (const count of [1, 3, 10]) {
      const f = letterPanelFrame(SCREEN, count);
      const { take, slots } = f.enclosed!;
      expect(inside(f.delete, f.detail)).toBe(true);
      expect(f.delete.x + f.delete.width).toBeLessThan(take.x);
      expect(f.delete.y).toBe(take.y);
      expect(f.delete.height).toBe(take.height);
      for (const slot of slots) expect(overlaps(slot, f.delete)).toBe(false);
    }
  });

  it("stands Delete where Take would stand on a letter without enclosures: the foot's right end", () => {
    const withTake = letterPanelFrame(SCREEN, 1);
    const f = letterPanelFrame(SCREEN, 0);
    expect(inside(f.delete, f.detail)).toBe(true);
    expect(f.delete.x + f.delete.width).toBe(f.detail.x + f.detail.width);
    expect(f.delete.y + f.delete.height).toBeLessThanOrEqual(
      f.detail.y + f.detail.height,
    );
    expect(f.delete.height).toBe(withTake.enclosed!.take.height);
  });

  it("keeps the warning line clear of both buttons and the body, inside the letter", () => {
    for (const count of [0, 1, 10]) {
      const f = letterPanelFrame(SCREEN, count);
      expect(inside(f.warning, f.detail)).toBe(true);
      expect(overlaps(f.warning, f.delete)).toBe(false);
      expect(overlaps(f.warning, f.body)).toBe(false);
      if (f.enclosed) expect(overlaps(f.warning, f.enclosed.take)).toBe(false);
      // room for the longest line: "The letter could not be deleted. Try again." at 12 px
      expect(f.warning.width).toBeGreaterThan(280);
    }
  });

  it("stacks list rows down the list, as many as fit", () => {
    const f = letterPanelFrame(SCREEN, 0);
    const rows = f.rows;
    expect(rows.length).toBeGreaterThan(5);
    for (const row of rows) expect(inside(row, f.list)).toBe(true);
    expect(rows[1].y).toBe(rows[0].y + rows[0].height);
  });
});

describe("the list window", () => {
  it.each([
    [3, 0, 8, { first: 0, count: 3 }],
    [20, 0, 8, { first: 0, count: 8 }],
    [20, 15, 8, { first: 12, count: 8 }],
    [20, -4, 8, { first: 0, count: 8 }],
  ])("%i letters from %i, %i visible", (letters, offset, visible, want) => {
    expect(listWindow(letters, offset, visible)).toEqual(want);
  });

  it("scrolls a row a wheel step, never past either end", () => {
    expect(scrolledList(0, 1, 20, 8)).toBe(1);
    expect(scrolledList(0, -1, 20, 8)).toBe(0);
    expect(scrolledList(12, 1, 20, 8)).toBe(12);
    expect(scrolledList(5, 1, 3, 8)).toBe(0);
  });
});

describe("the body's scrollbar (asked 2026-11-04)", () => {
  const body: Rect = { x: 400, y: 200, width: 380, height: 160 };
  const track = bodyScrollTrack(body);

  it("runs inside the body", () => {
    expect(inside(track, body)).toBe(true);
  });

  it("is absent while the whole body fits", () => {
    expect(bodyScrollThumb(track, 160, 0, body.height)).toBeNull();
    expect(bodyScrollThumb(track, 120, 0, body.height)).toBeNull();
  });

  it("sizes the thumb by the share in view and moves it with the scroll", () => {
    const top = bodyScrollThumb(track, 320, 0, body.height)!;
    expect(top.height).toBe(track.height / 2);
    expect(top.y).toBe(track.y);
    const bottom = bodyScrollThumb(track, 320, 160, body.height)!;
    expect(bottom.y + bottom.height).toBe(track.y + track.height);
  });

  it("never shrinks the thumb below its minimum", () => {
    const thumb = bodyScrollThumb(track, 100_000, 0, body.height)!;
    expect(thumb.height).toBe(BODY_SCROLL_THUMB_MIN);
  });

  it("turns a held thumb's position back into a scroll, clamped to the ends", () => {
    const content = 320;
    const thumb = bodyScrollThumb(track, content, 0, body.height)!;
    expect(
      bodyScrollAt(track, content, body.height, thumb.height, track.y),
    ).toBe(0);
    expect(
      bodyScrollAt(
        track,
        content,
        body.height,
        thumb.height,
        track.y + track.height,
      ),
    ).toBe(content - body.height);
    expect(
      bodyScrollAt(track, content, body.height, thumb.height, track.y - 50),
    ).toBe(0);
    expect(
      bodyScrollAt(
        track,
        content,
        body.height,
        thumb.height,
        track.y + track.height - thumb.height,
      ),
    ).toBe(content - body.height);
  });
});
