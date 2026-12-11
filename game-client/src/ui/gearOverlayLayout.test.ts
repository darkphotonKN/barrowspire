import { describe, expect, it } from "vitest";
import { BAG_CAPACITY } from "./bag";
import {
  BAG_COLUMNS,
  forgePanelLayout,
  INVENTORY_TAB_GAP,
  inventoryTabBoxes,
  gearPanelLayout,
  HINT_H,
  itemTipRow,
  listedMark,
  overlayLayout,
  overPanel,
  PANEL_PAD,
  rowWindow,
  SCROLL_BAR_GAP,
  SCROLL_BAR_W,
  sortBeside,
  STASH_COLUMNS,
  stashPanelLayout,
  statsPanelArea,
} from "./gearOverlayLayout";
import { DRINK_HINT, GEAR_HINT, STASH_HINT } from "./GearOverlay";
import { FORGE_HINT } from "./forge";
import { STASH_CAPACITY } from "./stash";
import { CORNER_ICONS, CORNER_ROW_CLEARANCE, cornerIconFrame } from "./hudCornerLayout";

describe("overlayLayout (FS-HRH2J R2: two mirrored edge panels, a clear middle band)", () => {

  // FS-HRH2J § Change C12 (owner, as relayed 2026-11-12: the inventory shortened so the corner
  // row stays visible and clickable while it is open). I-3EBCA-5.
  it.each([[1080, 720]])(
    "should keep a small gap at the top and stop the corner row's 70 px above the bottom at %ix%i",
    (w, h) => {
      const { left, right } = overlayLayout(w, h);
      expect(left.y).toBeGreaterThan(0);
      expect(left.y / h).toBeLessThanOrEqual(0.06);
      expect(left.y + left.h).toBe(h - CORNER_ROW_CLEARANCE);
      expect(right.y + right.h).toBe(h - CORNER_ROW_CLEARANCE);
    },
  );

  it.each([1080])("should cover none of the corner row's plates at %i wide (§ Change C12; FS-3EBCA R11)", (width) => {
    const view = { width, height: 720 };
    const layout = overlayLayout(width, 720);
    for (const icon of CORNER_ICONS) {
      const f = cornerIconFrame(icon, view);
      for (const [x, y] of [
        [f.x, f.y],
        [f.x + f.width, f.y],
        [f.x + f.width / 2, f.y + f.height / 2],
      ])
        expect(overPanel(layout, x, y)).toBe(false);
    }
  });
});

describe("overPanel (FS-HRH2J R8: a press over a panel is the overlay's)", () => {
  const layout = overlayLayout(1080, 720);
  const { left, band } = layout;

  it.each([
    ["inside the left panel", left.x + 20, left.y + 20, true],
    ["in the clear middle band", band.x + band.w / 2, 360, false],
  ])("should say a point %s is %s", (_, x, y, over) => {
    expect(overPanel(layout, x, y)).toBe(over);
  });
});

describe("gearPanelLayout (FS-HRH2J R13–14, R23; edge state Small window)", () => {
  const right = overlayLayout(1080, 720).right;
  const inside = (r: { x: number; y: number; w: number; h: number }) =>
    r.x >= right.x &&
    r.y >= right.y &&
    r.x + r.w <= right.x + right.w &&
    r.y + r.h <= right.y + right.h;

  it("should lay ten gear slots above a 6×5 grid of bag cells, all inside the panel", () => {
    const layout = gearPanelLayout(right, 0);
    expect(Object.keys(layout.slots)).toHaveLength(10);
    expect(layout.cells).toHaveLength(30);
    for (const r of [
      ...Object.values(layout.slots),
      ...layout.cells.map((c) => c.rect),
    ])
      expect(inside(r)).toBe(true);
    const lowestSlot = Math.max(
      ...Object.values(layout.slots).map((s) => s.y + s.h),
    );
    expect(Math.min(...layout.cells.map((c) => c.rect.y))).toBeGreaterThan(
      lowestSlot,
    );
  });

  it("should grow rows of 6 past 30, the extra cells marked over capacity, and never shrink the 30", () => {
    const base = gearPanelLayout(right, 30);
    const over = gearPanelLayout(right, 34);
    expect(over.rows).toBe(6);
    expect(over.cell).toBe(base.cell);
    const scrolled = gearPanelLayout(right, 34, over.rows);
    expect(scrolled.cells.filter((c) => c.over).map((c) => c.index)).toEqual([
      30, 31, 32, 33, 34, 35,
    ]);
    expect(base.cells.some((c) => c.over)).toBe(false);
  });

  it("should scroll the grid when its rows do not fit, keeping every cell reachable", () => {
    const small = overlayLayout(640, 400).right;
    const first = gearPanelLayout(small, 60);
    expect(first.visibleRows).toBeLessThan(first.rows);
    const last = gearPanelLayout(small, 60, first.rows);
    expect(last.scroll).toBe(first.rows - first.visibleRows);
    expect(last.cells.at(-1)?.index).toBe(first.rows * BAG_COLUMNS - 1);
  });
});

describe("the hint line (FS-NV54P R25: the longer hint stays inside the right panel)", () => {
  // the hint is drawn 4px into its area at 10px, wrapped to the panel's inner width; the stash
  it.each([[1080, 720]])(
    "should sit inside the right panel, below every bag cell shown, at %ix%i",
    (w, h) => {
      const { right } = overlayLayout(w, h);
      const g = gearPanelLayout(right, BAG_CAPACITY);
      expect(g.hintY + HINT_H).toBeLessThanOrEqual(
        right.y + right.h - PANEL_PAD,
      );
      const gridBottom = Math.max(...g.cells.map((c) => c.rect.y + c.rect.h));
      expect(gridBottom).toBeLessThanOrEqual(g.hintY);
      expect(g.visibleRows).toBeGreaterThan(0);
    },
  );
});

describe("the hint line with the link press in it (FS-KBA4Q R8: inside its 40 px band)", () => {
  // Phaser measures the words on a canvas, which a test has none of: each character is counted at
  // half the 10px size, wider than the body face sets its mix of letters and spaces, and wrapped
  // at the spaces as Phaser wraps, a line about 12px tall (~1.2em)
  const CHAR_W = 5;
  const LINE_H = 12;
  const linesAt = (hint: string, width: number) => {
    let lines = 1;
    let used = 0;
    for (const word of hint.split(" ")) {
      const w = word.length * CHAR_W;
      if (used > 0 && used + CHAR_W + w > width) {
        lines++;
        used = w;
      } else used += (used > 0 ? CHAR_W : 0) + w;
    }
    return lines;
  };

  it.each([
    [1080, 720],
  ])("should fit every hint, double-click named (FS-HRH2J § Change: Double-click and drag, G31), in the band under the purse line and the grid at %ix%i", (w, h) => {
    const { right } = overlayLayout(w, h);
    const g = gearPanelLayout(right, BAG_CAPACITY);
    for (const hint of [GEAR_HINT, STASH_HINT, DRINK_HINT, FORGE_HINT]) {
      // drawn 4px into the band, growing downwards: never up into the purse line or the grid
      expect(4 + linesAt(hint, g.innerW) * LINE_H).toBeLessThanOrEqual(HINT_H);
    }
    expect(g.purse.y + g.purse.h).toBeLessThanOrEqual(g.hintY);
    expect(Math.max(...g.cells.map((c) => c.rect.y + c.rect.h))).toBeLessThanOrEqual(g.hintY);
  });
});

describe("the purse line (FS-7TGZ3 §A R1: under the bag grid, above the hint)", () => {
  it.each([[1080, 720, BAG_CAPACITY]])(
    "should sit under every bag cell shown and above the hint, inside the panel, at %ix%i with %i items",
    (w, h, count) => {
      const { right } = overlayLayout(w, h);
      const g = gearPanelLayout(right, count);
      const gridBottom = Math.max(...g.cells.map((c) => c.rect.y + c.rect.h));
      expect(g.purse.y).toBeGreaterThan(gridBottom);
      expect(g.purse.y + g.purse.h).toBeLessThanOrEqual(g.hintY);
      expect(g.purse.x).toBeGreaterThanOrEqual(right.x + PANEL_PAD);
      expect(g.purse.x + g.purse.w).toBeLessThanOrEqual(
        right.x + right.w - PANEL_PAD,
      );
    },
  );

});

describe("the trash (FS-DQ0VV §A R1–R2, as the owner amended it: the grid stays where it was)", () => {
  const overlaps = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
    a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

  it.each([[1080, 720]])("should stay inside the panel, clear of every cell, the purse row and the hint, at %ix%i, at or over capacity", (w, h) => {
    const { right } = overlayLayout(w, h);
    for (const count of [0, BAG_CAPACITY, 60]) {
      const g = gearPanelLayout(right, count);
      expect(g.trash.x).toBeGreaterThan(g.grid.x + g.grid.w);
      expect(g.trash.x + g.trash.w).toBeLessThanOrEqual(right.x + right.w);
      expect(g.trash.w).toBe(g.trash.h);
      expect(g.trash.w).toBeLessThanOrEqual(g.cell);
      expect(g.trash.w).toBeGreaterThan(g.cell / 2);
      expect(overlaps(g.trash, g.purse)).toBe(false);
      expect(g.trash.y + g.trash.h).toBeLessThanOrEqual(g.hintY);
      for (const c of g.cells) expect(overlaps(g.trash, c.rect)).toBe(false);
    }
  });

  it("should stand beside the last shown row, clear of the scroll bar, wherever an over-capacity bag is scrolled", () => {
    const { right } = overlayLayout(1080, 720);
    const first = gearPanelLayout(right, 40);
    const last = gearPanelLayout(right, 40, first.rows);
    expect(first.visibleRows).toBeLessThan(first.rows);
    expect(last.trash).toEqual(first.trash);
    const row = first.cells.at(-1)!.rect;
    expect(first.trash.y + first.trash.h / 2).toBe(row.y + row.h / 2);
    const bar = { x: first.grid.x + first.grid.w + SCROLL_BAR_GAP, y: first.grid.y, w: SCROLL_BAR_W, h: first.grid.h };
    expect(overlaps(first.trash, bar)).toBe(false);
  });
});

describe("stashPanelLayout (FS-VPD8Y R35–36: the stash grid in the left panel)", () => {
  const { left } = overlayLayout(1080, 720);
  it.each([[1080, 720]])(
    "should lay 60 cells and the count line inside the left panel, level with the gear panel, at %ix%i",
    (w, h) => {
      const layout = overlayLayout(w, h);
      const stash = stashPanelLayout(layout.left, 0);
      const fits = (r: { x: number; y: number; w: number; h: number }) =>
        r.x >= layout.left.x &&
        r.y >= layout.left.y &&
        r.x + r.w <= layout.left.x + layout.left.w &&
        r.y + r.h <= layout.left.y + layout.left.h;
      // a short window scrolls the rows it cannot show, but every row shown is inside
      expect(stash.rows).toBe(10);
      for (const c of stash.cells) expect(fits(c.rect)).toBe(true);
      expect(stash.countY).toBe(gearPanelLayout(layout.right, 0).slots.head.y);
      expect(Math.min(...stash.cells.map((c) => c.rect.y))).toBeGreaterThan(
        stash.countY,
      );
    },
  );

  it("should grow rows of 6 past 60, the extra cells marked over capacity, and never shrink the 60 (R36)", () => {
    const base = stashPanelLayout(left, 60);
    const over = stashPanelLayout(left, 64);
    expect(over.rows).toBe(11);
    expect(over.cell).toBe(base.cell);
    const scrolled = stashPanelLayout(left, 64, over.rows);
    expect(scrolled.cells.filter((c) => c.over).map((c) => c.index)).toEqual([
      60, 61, 62, 63, 64, 65,
    ]);
    expect(base.cells.some((c) => c.over)).toBe(false);
  });

  it("should scroll the grid when its rows do not fit, keeping every cell reachable (R36)", () => {
    const first = stashPanelLayout(left, 64);
    expect(first.visibleRows).toBeLessThan(first.rows);
    const last = stashPanelLayout(left, 64, first.rows);
    expect(last.scroll).toBe(first.rows - first.visibleRows);
    expect(last.cells.at(-1)?.index).toBe(first.rows * STASH_COLUMNS - 1);
  });

});

describe("forgePanelLayout (FS-3R0CV R4, R6, R7: the anvil and the Enchant action in the left panel)", () => {
  it.each([[1080, 720]])(
    "should stack the anvil, its line, the button and the line under it, centred inside the left panel, at %ix%i",
    (w, h) => {
      const layout = overlayLayout(w, h);
      const { left } = layout;
      const forge = forgePanelLayout(left);
      const inside = (r: { x: number; y: number; w: number; h: number }) =>
        r.x >= left.x && r.y >= left.y && r.x + r.w <= left.x + left.w && r.y + r.h <= left.y + left.h;
      const centreX = (r: { x: number; w: number }) => r.x + r.w / 2;
      const area = statsPanelArea(left);

      expect(inside(forge.anvil)).toBe(true);
      expect(inside(forge.button)).toBe(true);
      // the anvil stands level with the gear panel's first slot, as the stash's count does
      expect(forge.anvil.y).toBe(gearPanelLayout(layout.right, 0).slots.head.y);
      expect(forge.anvil.w).toBe(forge.anvil.h);
      // top to bottom: the anvil, its line, the button, the cold line, each clear of the one above
      expect(forge.anvilLineY).toBeGreaterThan(forge.anvil.y + forge.anvil.h);
      expect(forge.button.y).toBeGreaterThan(forge.anvilLineY);
      expect(forge.coldLineY).toBeGreaterThan(forge.button.y + forge.button.h);
      expect(forge.coldLineY).toBeLessThan(left.y + left.h);
      for (const r of [forge.anvil, forge.button]) expect(Math.abs(centreX(r) - centreX(area))).toBeLessThanOrEqual(1);
      expect(forge.centreX).toBe(centreX(area));
    },
  );
});

describe("rowWindow (FS-HRH2J edge state Small window: panel contents scroll)", () => {

  it("should show only the rows that fit whole, from the first scrolled to", () => {
    expect(rowWindow([10, 20, 30, 10], 35, 0)).toEqual({
      first: 0,
      count: 2,
      rows: 4,
    });
    expect(rowWindow([10, 20, 30, 10], 35, 2)).toEqual({
      first: 2,
      count: 1,
      rows: 4,
    });
  });

  it("should stop scrolling once the last row is in view", () => {
    // [30, 10] is the tail that fits: scrolling past row 2 stays at row 2
    expect(rowWindow([10, 20, 30, 10], 45, 9).first).toBe(2);
    expect(rowWindow([10, 20, 30, 10], 45, -3).first).toBe(0);
  });

});

describe("itemTipRow (FS-NV54P §D R17–19: the item tip and its worn tips in one row)", () => {
  const tip = (width: number, height = 120) => ({ width, height });
  it.each([[1080, 720]])(
    "should keep a row that fits the screen wholly on it at %ix%i, wherever the pointer is",
    (w, h) => {
      const tips = [tip(280, 150), tip(280, 220)];
      for (const px of [0, w / 4, w / 2, (3 * w) / 4, w])
        for (const py of [0, h / 2, h]) {
          const at = itemTipRow(
            tips,
            { x: px, y: py },
            { width: w, height: h },
          );
          at.forEach((p, i) => {
            expect(p.x).toBeGreaterThanOrEqual(0);
            expect(p.x + tips[i].width).toBeLessThanOrEqual(w);
            expect(p.y).toBeGreaterThanOrEqual(0);
            expect(p.y + tips[i].height).toBeLessThanOrEqual(h);
            expect(p.y).toBe(at[0].y);
          });
        }
    },
  );

  it.each([[1080, 720]])(
    "should keep a ring's three-tip row on screen at %ix%i wherever the pointer is, the left edge winning where it is wider than the screen (R19)",
    (w, h) => {
      const tips = [tip(280, 150), tip(280, 220), tip(280, 180)];
      const rowW = 3 * 280 + 2 * 8;
      for (const px of [0, w / 4, w / 2, (3 * w) / 4, w])
        for (const py of [0, h / 2, h]) {
          const at = itemTipRow(
            tips,
            { x: px, y: py },
            { width: w, height: h },
          );
          expect(at.map((p) => p.x)).toEqual([
            at[0].x,
            at[0].x + 288,
            at[0].x + 576,
          ]);
          at.forEach((p, i) => {
            expect(p.y).toBe(at[0].y);
            expect(p.y).toBeGreaterThanOrEqual(0);
            expect(p.y + tips[i].height).toBeLessThanOrEqual(h);
          });
          if (rowW <= w) {
            expect(at[0].x).toBeGreaterThanOrEqual(0);
            expect(at[2].x + 280).toBeLessThanOrEqual(w);
          } else expect(at[0].x).toBe(4);
        }
    },
  );
});

// FS-KBA4Q review (round 1): the chat's text field is a browser element, drawn above every canvas tip,
// so a tip that would lie over it is placed clear of it.
describe("itemTipRow keeping clear of a place it may not cover (the chat's shown text field)", () => {
  const tip = (width: number, height = 120) => ({ width, height });
  const screen = { width: 1080, height: 720 };
  /** The field about where the chat window puts it: bottom left. */
  const field = { x: 84, y: 669, width: 330, height: 30 };
  const apart = (at: { x: number; y: number }, t: { width: number; height: number }, r = field) =>
    at.x + t.width <= r.x || at.x >= r.x + r.width || at.y + t.height <= r.y || at.y >= r.y + r.height;

  it("should leave a row where it stood when it fits neither above the place nor beside it", () => {
    const tips = [tip(280, 680), tip(280, 680), tip(280, 680)];
    const pointer = { x: 200, y: 400 };

    expect(itemTipRow(tips, pointer, screen, field)).toEqual(itemTipRow(tips, pointer, screen));
  });

  it("should keep every row that can stand above the place clear of it and on the screen, wherever the pointer is", () => {
    const tips = [tip(280, 150), tip(280, 320)];
    for (let px = 0; px <= screen.width; px += 45)
      for (let py = 0; py <= screen.height; py += 30) {
        const at = itemTipRow(tips, { x: px, y: py }, screen, field);
        at.forEach((p, i) => {
          expect(apart(p, tips[i])).toBe(true);
          expect(p.x).toBeGreaterThanOrEqual(0);
          expect(p.x + tips[i].width).toBeLessThanOrEqual(screen.width);
          expect(p.y).toBeGreaterThanOrEqual(0);
          expect(p.y + tips[i].height).toBeLessThanOrEqual(screen.height);
        });
      }
  });
});

describe("listedMark (FS-GTNP8 §C R5–R7: a corner triangle in a listed item's well)", () => {  /** The triangle's corners as points. */
  const corners = (t: readonly number[]) => [
    { x: t[0], y: t[1] },
    { x: t[2], y: t[3] },
    { x: t[4], y: t[5] },
  ];

  it.each([[1080, 720]])(
    "should sit inside every bag cell, stash cell and worn slot at %ix%i, clear of the rarity and unsafe edges, legible at render scale 1 (R6–R7)",
    (width, height) => {
      const { left, right } = overlayLayout(width, height);
      const gear = gearPanelLayout(right, BAG_CAPACITY);
      const stash = stashPanelLayout(left, STASH_CAPACITY, 0);
      const wells = [
        ...gear.cells.map((c) => c.rect),
        ...Object.values(gear.slots),
        ...stash.cells.map((c) => c.rect),
      ];
      for (const r of wells) {
        const pts = corners(listedMark(r));
        for (const p of pts) {
          expect(p.x).toBeGreaterThanOrEqual(r.x);
          // 2 px in, give or take the half pixel it is rounded by
          expect(p.x).toBeLessThanOrEqual(r.x + r.w - 1.5);
          expect(p.y).toBeGreaterThanOrEqual(r.y + 1.5);
          expect(p.y).toBeLessThanOrEqual(r.y + r.h);
        }
        // the rarity edge runs to x + 4, the unsafe inner edge's left run to x + 5
        expect(Math.min(...pts.map((p) => p.x))).toBeGreaterThan(r.x + 5);
        expect(pts[1].x - pts[0].x).toBeGreaterThanOrEqual(8);
      }
    },
  );
});

describe("the sort button's box beside BAG (FS-HRH2J § Change: Sort by type, S1, S2)", () => {
  // "BAG" at 12 px with 3 px letter spacing, and the widest count, about as the body face draws them
  const WORD = { w: 36, h: 15 };
  const COUNT_W = 52;

  it("should move nothing of the panel: the layout is the one it was (S1)", () => {
    const right = overlayLayout(1080, 720).right;
    const before = JSON.stringify(gearPanelLayout(right, 12));
    sortBeside(gearPanelLayout(right, 12), WORD, COUNT_W);
    expect(JSON.stringify(gearPanelLayout(right, 12))).toBe(before);
  });

  it("should keep its 20 px and its gap in a small window, and give way where the count would meet it (edge state: Small window)", () => {
    const small = gearPanelLayout(overlayLayout(640, 400).right, 30);
    // the smallest window still holds the word, the gap, the box and the count on the row
    expect(small.grid.w).toBeGreaterThanOrEqual(WORD.w + 8 + 20 + COUNT_W);
    const box = sortBeside(small, WORD, COUNT_W);
    expect(box).toBeDefined();
    for (const [w, h] of [[1080, 720], [1920, 1080], [800, 500], [640, 400]]) expect(sortBeside(gearPanelLayout(overlayLayout(w, h).right, 30), WORD, COUNT_W)).toBeDefined();
    // a count that reaches the box: the count wins the row
    const reach = small.grid.w - WORD.w - 8 - 20;
    expect(sortBeside(small, WORD, reach)).toBeDefined();
    expect(sortBeside(small, WORD, reach + 1)).toBeUndefined();
  });
});

describe("inventoryTabBoxes (FS-JSMBB R15: Bag | Quest above the grid)", () => {
  const right = overlayLayout(1080, 720).right;
  const g = gearPanelLayout(right, 0);

  it("should stand the tabs' words in the bag's header row from the grid's left, a gap apart, each box the row's height", () => {
    const boxes = inventoryTabBoxes(g, [{ w: 26, h: 14 }, { w: 44, h: 14 }]);
    expect(boxes[0]).toEqual({ x: g.grid.x, y: g.bagHeaderY, w: 26, h: g.grid.y - g.bagHeaderY });
    expect(boxes[1]).toEqual({ x: g.grid.x + 26 + INVENTORY_TAB_GAP, y: g.bagHeaderY, w: 44, h: g.grid.y - g.bagHeaderY });
  });

  it("should keep every box above the grid, clear of its first row", () => {
    for (const box of inventoryTabBoxes(g, [{ w: 26, h: 14 }, { w: 44, h: 14 }])) expect(box.y + box.h).toBeLessThanOrEqual(g.grid.y);
  });

  it("should give the sort button the room after the last tab, so it never stands on a tab", () => {
    const boxes = inventoryTabBoxes(g, [{ w: 26, h: 14 }, { w: 44, h: 14 }]);
    const last = boxes[boxes.length - 1];
    const box = sortBeside(g, { w: last.x + last.w - g.grid.x, h: 14 }, 40);
    expect(box!.x).toBeGreaterThanOrEqual(last.x + last.w);
  });
});
