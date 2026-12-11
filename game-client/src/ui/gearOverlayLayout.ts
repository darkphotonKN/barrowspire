/**
 * The gear and stats overlay's geometry (FS-HRH2J §A R2, R8; §B R13–14, R23), the stash grid
 * that stands in for the stats at the hub's stash chest (FS-VPD8Y R35–36), and the forge that stands
 * in for them at the Smith's (FS-3R0CV R4, R6–R7). Phaser-free, so
 * where the panels sit and what a press hits are tested without a canvas; `GearOverlay` draws
 * what this says. The bag's rules (capacity, full, the count) are `./bag`.
 *
 * Every rect is in screen px: the overlay is fixed to the screen, so a pointer's `x, y` is
 * compared with these directly.
 */

import type { EquipmentSlot } from "@/types/gameState";
import { BAG_CAPACITY } from "./bag";
import { CORNER_ROW_CLEARANCE } from "./hudCornerLayout";
import { frameClose } from "./panelFrame";
import { STASH_CAPACITY } from "./stash";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

// ── The bag grid ──────────────────────────────────────────────────────────

/** The bag grid: 6 columns by 5 rows. Its cell count is the bag's capacity (R14, `./bag`). */
export const BAG_COLUMNS = 6;
export const BAG_ROWS = BAG_CAPACITY / BAG_COLUMNS;

/** The stash grid: 6 columns by 10 rows, its cell count the stash's capacity (FS-VPD8Y R35). */
export const STASH_COLUMNS = 6;
export const STASH_ROWS = STASH_CAPACITY / STASH_COLUMNS;

// ── The two panels ────────────────────────────────────────────────────────

/** How far a panel stands off its side edge: it may touch it, a hair off reads as a panel. */
const EDGE_INSET = 8;
/** The gap above each panel, as a fraction of the screen's height. */
const TOP_GAP = 0.04;
/** The clear middle band, as a fraction of the screen's width: inside R2's 20–30%. */
const BAND = 0.26;

export interface OverlayLayout {
  /** The character panel (the stats, or the stash in stash mode), on the left edge. */
  left: Rect;
  /** The inventory (the gear slots, the bag and the purse line), on the right edge. */
  right: Rect;
  /** The clear middle band the world shows through. */
  band: { x: number; w: number };
}

/**
 * Where the two mirrored panels sit on a screen of this size (R2): from a small gap at the top
 * down to the corner row's clearance, so the row stays in view and pressable under them
 * (FS-HRH2J § Change C12).
 */
export function overlayLayout(width: number, height: number): OverlayLayout {
  const w = Math.floor((width - Math.round(width * BAND)) / 2) - EDGE_INSET;
  const y = Math.round(height * TOP_GAP);
  const h = height - CORNER_ROW_CLEARANCE - y;
  const left = { x: EDGE_INSET, y, w, h };
  const right = { x: width - EDGE_INSET - w, y, w, h };
  return { left, right, band: { x: left.x + w, w: right.x - (left.x + w) } };
}

/**
 * Whether a screen point lies over an open panel: a press there is the overlay's, never an attack
 * (R8, and per panel, FS-HRH2J § Change C6).
 */
export function overPanel(
  layout: OverlayLayout,
  x: number,
  y: number,
  open: { left: boolean; right: boolean } = { left: true, right: true },
): boolean {
  return (
    (open.left && inRect(layout.left, x, y)) ||
    (open.right && inRect(layout.right, x, y))
  );
}

export function inRect(r: Rect, x: number, y: number): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

/**
 * The box of a panel's × (FS-HRH2J § Change C4): the party panel's frame's (`frameClose`), in this
 * module's rect shape.
 */
export function panelClose(panel: Rect): Rect {
  const box = frameClose({ x: panel.x, y: panel.y, width: panel.w });
  return { x: box.x, y: box.y, w: box.width, h: box.height };
}

// ── The listed mark ───────────────────────────────────────────────────────

/** The listed mark's legs: this share of the well's shorter side, within these bounds (px). */
const LISTED_MARK_SHARE = 0.3;
const LISTED_MARK_MIN = 8;
const LISTED_MARK_MAX = 14;
/** How far the mark sits inside the well's top and right edges, so it keeps to the rounded corner. */
const LISTED_MARK_INSET = 2;

/** A triangle's three corners, in the order Phaser's `fillTriangle` takes them. */
export type TrianglePoints = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
];

/**
 * The listed mark of a well (FS-GTNP8 R5–R7): a right triangle in its top-right corner, its legs
 * along the top and right edges, 2 px in. The legs are 30% of the well's shorter side, 8 to 14
 * px, so it reads at render scale 1 on the smallest cell and stays a mark on the largest. Corners
 * are whole logical pixels. Its corners run top-left, top-right (the right angle), bottom-right.
 */
export function listedMark(well: Rect): TrianglePoints {
  const legs = Math.min(
    LISTED_MARK_MAX,
    Math.max(
      LISTED_MARK_MIN,
      Math.round(Math.min(well.w, well.h) * LISTED_MARK_SHARE),
    ),
  );
  const right = Math.round(well.x + well.w - LISTED_MARK_INSET);
  const top = Math.round(well.y + LISTED_MARK_INSET);
  return [right - legs, top, right, top, right, top + legs];
}

// ── Scrolling ─────────────────────────────────────────────────────────────

/** Which rows of a scrolled list show: from `first`, the next `count` of its `rows`. */
export interface RowWindow {
  first: number;
  count: number;
  rows: number;
}

/**
 * The rows of a list, `heights` tall each, that show in `space` px when scrolled `scroll` rows
 * down: only whole rows, so nothing draws past the space's edge, and scrolling stops once the
 * last row is in view. The bag grid and the stats panel both scroll by it, a row per wheel step
 * (R23, edge state "Small window").
 */
export function rowWindow(
  heights: readonly number[],
  space: number,
  scroll: number,
): RowWindow {
  const rows = heights.length;
  // the furthest first row: the one from which every row to the end fits
  let last = rows;
  let tail = 0;
  while (last > 0 && tail + heights[last - 1] <= space) {
    tail += heights[last - 1];
    last--;
  }
  const first = Math.min(
    Math.max(0, Math.floor(scroll)),
    Math.min(last, Math.max(0, rows - 1)),
  );
  let count = 0;
  let used = 0;
  while (first + count < rows && used + heights[first + count] <= space) {
    used += heights[first + count];
    count++;
  }
  return { first, count, rows };
}

// ── Inside the gear and bag panel ─────────────────────────────────────────

/** Panel padding, and the heights of its text rows, in px. */
export const PANEL_PAD = 14;
const TITLE_H = 26;
const SECTION_GAP = 12;
const BAG_HEAD_H = 24;
export const HINT_H = 40;
/** The purse line under the bag grid (FS-7TGZ3 R1): its gap below the grid, and its row. */
const PURSE_GAP = 6;
const PURSE_ROW = 18;
const PURSE_H = PURSE_GAP + PURSE_ROW;
/** A bag cell's side: as large as the panel allows, within these. */
const MIN_CELL = 26;
const MAX_CELL = 72;
/** A gear slot is a little larger than a bag cell; gaps scale with the cell. */
const SLOT_SCALE = 1.15;
const SLOT_GAP_SCALE = 0.15;
const CELL_GAP_SCALE = 0.08;

/**
 * The paper doll (R13): ten slots on a 3 × 4 grid, weapon and hands to the left of the body,
 * rings to the right, the three consumables across the bottom.
 */
export const GEAR_SLOTS: {
  slot: EquipmentSlot;
  label: string;
  col: number;
  row: number;
}[] = [
  { slot: "weapon", label: "WEAPON", col: 0, row: 0 },
  { slot: "head", label: "HEAD", col: 1, row: 0 },
  { slot: "hands", label: "HANDS", col: 0, row: 1 },
  { slot: "body", label: "BODY", col: 1, row: 1 },
  { slot: "ring_1", label: "RING 1", col: 2, row: 1 },
  { slot: "feet", label: "FEET", col: 1, row: 2 },
  { slot: "ring_2", label: "RING 2", col: 2, row: 2 },
  { slot: "consumable_1", label: "CONS 1", col: 0, row: 3 },
  { slot: "consumable_2", label: "CONS 2", col: 1, row: 3 },
  { slot: "consumable_3", label: "CONS 3", col: 2, row: 3 },
];
const DOLL_COLS = 3;
const DOLL_ROWS = 4;

export interface BagCell {
  /** The bag (or stash) position this cell shows: items fill cells in their order. */
  index: number;
  /** Past the base cells, the grid's capacity (R23). */
  over: boolean;
  rect: Rect;
}

export interface GearPanelLayout extends ItemGrid {
  /** A bag cell's side and a gear slot's side, in px. */
  cell: number;
  slot: number;
  /** Where the panel title and the bag's header line sit (their top). */
  titleY: number;
  bagHeaderY: number;
  /** Where the hint line sits (its top). */
  hintY: number;
  /** The purse line: under the grid's last shown row, as wide as the grid (FS-7TGZ3 R1). */
  purse: Rect;
  /** The banked gems' counts: the purse row's right half, beside the total (FS-T60CR R29). */
  gems: Rect;
  /**
   * The trash (FS-DQ0VV R1–R2, as the owner amended R2: the grid does not move): one cell, a cell gap
   * right of the last shown row's last cell, on that row, in the panel's padding where it must be.
   */
  trash: Rect;
  /** The panel's inner left edge and width. */
  innerX: number;
  innerW: number;
  slots: Record<EquipmentSlot, Rect>;
}

/** A gear slot's side and the gaps, for a bag cell this size. */
function pitches(cell: number): { slot: number; slotGap: number; gap: number } {
  return {
    slot: Math.round(cell * SLOT_SCALE),
    slotGap: Math.round(cell * SLOT_GAP_SCALE),
    gap: Math.max(3, Math.round(cell * CELL_GAP_SCALE)),
  };
}

/** How tall the paper doll and the bag's base rows stand, for a bag cell this size. */
function dollAndBag(cell: number): number {
  const { slot, slotGap, gap } = pitches(cell);
  return (
    DOLL_ROWS * slot +
    (DOLL_ROWS - 1) * slotGap +
    BAG_ROWS * cell +
    (BAG_ROWS - 1) * gap
  );
}

/**
 * The gear and bag panel's insides, for a bag of `count` items scrolled `scroll` rows down
 * (clamped), the purse line under the grid (FS-7TGZ3 R1). Cells are as large as the panel allows, so the 30 base cells never shrink for an
 * over-capacity bag; rows that do not fit scroll (R23, edge state "Small window").
 */
export function gearPanelLayout(
  panel: Rect,
  count: number,
  scroll = 0,
): GearPanelLayout {
  const innerX = panel.x + PANEL_PAD;
  const innerW = panel.w - 2 * PANEL_PAD;
  const fixed =
    2 * PANEL_PAD + TITLE_H + SECTION_GAP + BAG_HEAD_H + PURSE_H + HINT_H;
  const perCell =
    DOLL_ROWS * SLOT_SCALE +
    (DOLL_ROWS - 1) * SLOT_GAP_SCALE +
    BAG_ROWS +
    (BAG_ROWS - 1) * CELL_GAP_SCALE;
  const byHeight = (panel.h - fixed) / perCell;
  const byWidth = innerW / (BAG_COLUMNS + (BAG_COLUMNS - 1) * CELL_GAP_SCALE);
  let cell = Math.floor(
    Math.min(MAX_CELL, Math.max(MIN_CELL, Math.min(byHeight, byWidth))),
  );
  // the slots and gaps round to whole px, so the estimate can overrun by a few: the cell steps
  // down until the doll and all 30 base cells fit whole (FS-HRH2J § Change C13)
  while (cell > MIN_CELL && dollAndBag(cell) > panel.h - fixed) cell--;
  const { slot, slotGap, gap } = pitches(cell);

  const titleY = panel.y + PANEL_PAD;
  const dollTop = titleY + TITLE_H;
  const dollW = DOLL_COLS * slot + (DOLL_COLS - 1) * slotGap;
  const dollLeft = innerX + Math.round((innerW - dollW) / 2);
  const slots = {} as Record<EquipmentSlot, Rect>;
  for (const g of GEAR_SLOTS) {
    slots[g.slot] = {
      x: dollLeft + g.col * (slot + slotGap),
      y: dollTop + g.row * (slot + slotGap),
      w: slot,
      h: slot,
    };
  }
  const dollBottom = dollTop + DOLL_ROWS * slot + (DOLL_ROWS - 1) * slotGap;

  const bagHeaderY = dollBottom + SECTION_GAP;
  const gridTop = bagHeaderY + BAG_HEAD_H;
  const hintY = panel.y + panel.h - PANEL_PAD - HINT_H;
  const grid = itemGrid({
    innerX,
    innerW,
    top: gridTop,
    // the purse row is reserved above the hint, so it never sits on a cell
    bottom: hintY - PURSE_H,
    cell,
    gap,
    columns: BAG_COLUMNS,
    capacity: BAG_CAPACITY,
    count,
    scroll,
  });

  const purse = {
    x: grid.grid.x,
    y: grid.grid.y + grid.grid.h + PURSE_GAP,
    w: grid.grid.w,
    h: PURSE_ROW,
  };
  const half = Math.round(purse.w / 2);
  const gems = { x: purse.x + half, y: purse.y, w: purse.w - half, h: PURSE_ROW };
  const trash = trashBeside(grid, cell, gap, panel);

  return {
    cell,
    slot,
    titleY,
    bagHeaderY,
    hintY,
    purse,
    gems,
    trash,
    innerX,
    innerW,
    slots,
    ...grid,
  };
}

/** The scroll bar beside a grid whose rows do not all fit: its gap off the grid's right edge, and its width. */
export const SCROLL_BAR_GAP = 4;
export const SCROLL_BAR_W = 3;
/** How far the trash keeps off the panel's outer edge, clear of the frame's line. */
const TRASH_EDGE = 4;

/**
 * The trash beside `grid` (FS-DQ0VV R1): a cell gap right of the last shown row's last cell, past the
 * scroll bar while the rows scroll, centred on that row. The grid stays where it is (the owner,
 * 2026-12-02, in place of R2's moved grid): the trash may stand in the panel's padding, and where
 * even that is too narrow for a whole cell it shrinks, never the grid. Scrolling moves the rows, not
 * the trash (edge state "Over-capacity bag in town").
 */
function trashBeside(grid: ItemGrid, cell: number, gap: number, panel: Rect): Rect {
  const row = grid.cells[grid.cells.length - 1].rect;
  const bar = grid.visibleRows < grid.rows ? SCROLL_BAR_GAP + SCROLL_BAR_W : 0;
  const x = grid.grid.x + grid.grid.w + bar + gap;
  const room = panel.x + panel.w - TRASH_EDGE - x;
  // shrunk by whole pairs of px, so it stays centred on the row
  const side = room >= cell ? cell : cell - 2 * Math.ceil((cell - room) / 2);
  return { x, y: row.y + (cell - side) / 2, w: side, h: side };
}

/** The sort button's box: its side, and its gap off the end of the word "BAG" (FS-HRH2J § Change: Sort by type, S2). */
export const SORT_SIDE = 20;
export const SORT_GAP = 8;

/**
 * The sort button's box in the bag's header row (FS-HRH2J § Change: Sort by type, S1–S2): a
 * `SORT_SIDE` square, `SORT_GAP` right of the end of the word "BAG" as drawn (`word`, its width and
 * height, the word standing at the grid's left on `bagHeaderY`), centred on the word's line and held
 * inside the row, clear of the grid under it. It keeps its size and gap in a small window; where the
 * count at the row's right end, `countW` wide, would meet it, the count wins the row and there is no
 * box (edge state "Small window"). Nothing of the panel moves for it.
 */
export function sortBeside(
  header: Pick<GearPanelLayout, "grid" | "bagHeaderY">,
  word: { w: number; h: number },
  countW: number,
): Rect | undefined {
  const x = header.grid.x + word.w + SORT_GAP;
  if (x + SORT_SIDE > header.grid.x + header.grid.w - countW) return undefined;
  const centred = Math.round(header.bagHeaderY + word.h / 2 - SORT_SIDE / 2);
  const y = Math.min(Math.max(centred, header.bagHeaderY), header.bagHeaderY + BAG_HEAD_H - SORT_SIDE);
  return { x, y, w: SORT_SIDE, h: SORT_SIDE };
}

/** The gap between two tabs' words in the bag's header row (FS-JSMBB R15). */
export const INVENTORY_TAB_GAP = 16;

/**
 * The bag area's tabs (FS-JSMBB R15): each tab's word, `words` as drawn (their widths and heights), in
 * the bag's header row where the word "BAG" stands without tabs, from the grid's left, `INVENTORY_TAB_GAP`
 * apart. Each box is its word's width and the row's height down to the grid, so a press anywhere on the
 * row above a word is on its tab and never on a cell. The sort button goes after the last
 * ({@link sortBeside}, its word the run of tabs).
 */
export function inventoryTabBoxes(
  header: Pick<GearPanelLayout, "grid" | "bagHeaderY">,
  words: readonly { w: number; h: number }[],
): Rect[] {
  const h = header.grid.y - header.bagHeaderY;
  const boxes: Rect[] = [];
  let x = header.grid.x;
  for (const word of words) {
    boxes.push({ x, y: header.bagHeaderY, w: word.w, h });
    x += word.w + INVENTORY_TAB_GAP;
  }
  return boxes;
}

/** A grid of item cells, as the bag and the stash both lay theirs out. */
export interface ItemGrid {
  /** The visible part of the grid: a wheel over it scrolls. */
  grid: Rect;
  /** The cells drawn, in item order, the visible rows only. */
  cells: BagCell[];
  /** Every row the grid has (at least its capacity's), how many show, and the first that shows. */
  rows: number;
  visibleRows: number;
  scroll: number;
}

/**
 * `count` items in rows of `columns` square cells, centred across `innerW` from `top`, the rows
 * past `capacity` marked over (FS-HRH2J R23). Rows that do not fit above `bottom` scroll, a whole
 * row a step; a space too short for one row still shows one, so the grid is never empty.
 */
function itemGrid(g: {
  innerX: number;
  innerW: number;
  top: number;
  bottom: number;
  cell: number;
  gap: number;
  columns: number;
  capacity: number;
  count: number;
  scroll: number;
}): ItemGrid {
  const pitch = g.cell + g.gap;
  const rows = Math.max(g.capacity / g.columns, Math.ceil(g.count / g.columns));
  const win = rowWindow(
    Array.from({ length: rows }, () => pitch),
    g.bottom - g.top + g.gap,
    g.scroll,
  );
  const visibleRows = Math.max(1, win.count);
  const first = win.first;
  const gridW = g.columns * g.cell + (g.columns - 1) * g.gap;
  const gridLeft = g.innerX + Math.round((g.innerW - gridW) / 2);

  const cells: BagCell[] = [];
  for (let r = 0; r < visibleRows; r++) {
    for (let c = 0; c < g.columns; c++) {
      const index = (first + r) * g.columns + c;
      cells.push({
        index,
        over: index >= g.capacity,
        rect: {
          x: gridLeft + c * pitch,
          y: g.top + r * pitch,
          w: g.cell,
          h: g.cell,
        },
      });
    }
  }
  return {
    grid: { x: gridLeft, y: g.top, w: gridW, h: visibleRows * pitch - g.gap },
    cells,
    rows,
    visibleRows,
    scroll: first,
  };
}

// ── Inside the stats panel ────────────────────────────────────────────────

/**
 * Where the stats panel's rows may draw (FS-HRH2J §C): inside its padding, below its title, so
 * its first row stands level with the gear panel's first slot.
 */
export function statsPanelArea(panel: Rect): Rect {
  const top = panel.y + PANEL_PAD + TITLE_H;
  return {
    x: panel.x + PANEL_PAD,
    y: top,
    w: panel.w - 2 * PANEL_PAD,
    h: panel.y + panel.h - PANEL_PAD - top,
  };
}

// ── The stash, in the left panel ──────────────────────────────────────────

export interface StashPanelLayout extends ItemGrid {
  /** A stash cell's side, in px. */
  cell: number;
  /** Where the count line sits (its top), level with the gear panel's first slot. */
  countY: number;
}

/**
 * The left panel in stash mode (FS-VPD8Y R35–36): the count line, then a 6 × 10 grid of cells
 * as large as the panel allows, for a stash of `count` items scrolled `scroll` rows down
 * (clamped). The 60 base cells never shrink for an over-capacity stash; its extra rows scroll.
 */
export function stashPanelLayout(
  panel: Rect,
  count: number,
  scroll = 0,
): StashPanelLayout {
  const area = statsPanelArea(panel);
  const top = area.y + BAG_HEAD_H;
  const bottom = area.y + area.h;
  const byHeight =
    (bottom - top) / (STASH_ROWS + (STASH_ROWS - 1) * CELL_GAP_SCALE);
  const byWidth =
    area.w / (STASH_COLUMNS + (STASH_COLUMNS - 1) * CELL_GAP_SCALE);
  const cell = Math.floor(
    Math.min(MAX_CELL, Math.max(MIN_CELL, Math.min(byHeight, byWidth))),
  );
  const gap = Math.max(3, Math.round(cell * CELL_GAP_SCALE));
  return {
    cell,
    countY: area.y,
    ...itemGrid({
      innerX: area.x,
      innerW: area.w,
      top,
      bottom,
      cell,
      gap,
      columns: STASH_COLUMNS,
      capacity: STASH_CAPACITY,
      count,
      scroll,
    }),
  };
}

// ── The forge, in the left panel ──────────────────────────────────────────

/** The forge panel's rows (FS-3R0CV R6–R7): the gap under the anvil, its line, the button, and the gaps between. */
const ANVIL_LINE_GAP = 8;
const ANVIL_LINE_H = 18;
const ENCHANT_GAP = 14;
const ENCHANT_W = 132;
const ENCHANT_H = 28;
const COLD_LINE_GAP = 8;

export interface ForgePanelLayout {
  /** The anvil: one item well, a bag cell at its largest. */
  anvil: Rect;
  /** Where the anvil's line sits (its top), centred on {@link centreX}. */
  anvilLineY: number;
  /** The Enchant button. */
  button: Rect;
  /** Where the line under the button sits (its top), centred on {@link centreX}. */
  coldLineY: number;
  /** The panel's middle, which every row is centred on. */
  centreX: number;
}

/**
 * The left panel in forge mode (FS-3R0CV R4, R6, R7): from the top, level with the gear panel's
 * first slot, the anvil, its line under it, the Enchant button and the line under that, each centred
 * across the panel. The anvil is a bag cell at its largest, never wider than the panel's inside.
 */
export function forgePanelLayout(panel: Rect): ForgePanelLayout {
  const area = statsPanelArea(panel);
  const centreX = area.x + area.w / 2;
  const side = Math.min(MAX_CELL, area.w);
  const anvil = { x: Math.round(centreX - side / 2), y: area.y, w: side, h: side };
  const anvilLineY = anvil.y + anvil.h + ANVIL_LINE_GAP;
  const buttonW = Math.min(ENCHANT_W, area.w);
  const button = {
    x: Math.round(centreX - buttonW / 2),
    y: anvilLineY + ANVIL_LINE_H + ENCHANT_GAP,
    w: buttonW,
    h: ENCHANT_H,
  };
  return { anvil, anvilLineY, button, coldLineY: button.y + button.h + COLD_LINE_GAP, centreX };
}

// ── The item tip row ──────────────────────────────────────────────────────

/** A place on the logical view a tip row may not cover (see {@link itemTipRow}). */
export interface TipAvoid {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** How far the row stands right of the pointer and above it, and off it when flipped left. */
const TIP_OFFSET_X = 14;
const TIP_OFFSET_Y = 10;
const TIP_FLIP_GAP = 8;
/** The gap between two tips in the row. */
const TIP_GAP = 8;
/** How close the row may come to a screen edge. */
const TIP_EDGE = 4;

/**
 * Where each tip of a row stands (its top-left), for the pointer at `pointer` on a screen this
 * size: the hovered item's tip first, then its worn tips (FS-NV54P R17), side by side `TIP_GAP`
 * apart, tops aligned. The row sits right of the pointer, flipped whole to its left where it
 * would leave the right edge; where neither side has room it is pushed in from the right edge,
 * the left edge winning on a screen narrower than the row (R18–19). Vertically the tallest tip
 * decides: where it would leave the bottom the row rises above the pointer, never above the top.
 *
 * `avoid` is a place the row may not cover: the chat's text field while it is shown, a browser
 * element that draws above every canvas tip (FS-KBA4Q). A row that would lie over any of it is
 * raised until its bottom stands `TIP_EDGE` above the place, its side kept; one too tall to stand
 * there is moved instead to the place's right, or to its left where only the left has room; one
 * that fits nowhere clear stays where it stood.
 */
export function itemTipRow(
  tips: readonly { width: number; height: number }[],
  pointer: { x: number; y: number },
  screen: { width: number; height: number },
  avoid?: TipAvoid | null,
): { x: number; y: number }[] {
  const rowW =
    tips.reduce((sum, t) => sum + t.width, 0) +
    TIP_GAP * Math.max(0, tips.length - 1);
  const rowH = Math.max(0, ...tips.map((t) => t.height));

  let x = pointer.x + TIP_OFFSET_X;
  if (x + rowW > screen.width) x = pointer.x - rowW - TIP_FLIP_GAP;
  if (x < TIP_EDGE) x = screen.width - TIP_EDGE - rowW;
  x = Math.max(TIP_EDGE, x);

  let y = pointer.y - TIP_OFFSET_Y;
  if (y + rowH > screen.height) y = pointer.y - rowH - TIP_FLIP_GAP;
  y = Math.round(Math.max(TIP_EDGE, y));

  const covers =
    !!avoid &&
    x < avoid.x + avoid.width &&
    x + rowW > avoid.x &&
    y < avoid.y + avoid.height &&
    y + rowH > avoid.y;
  if (avoid && covers) {
    const above = Math.floor(avoid.y - TIP_EDGE - rowH);
    const right = avoid.x + avoid.width + TIP_EDGE;
    const left = avoid.x - TIP_EDGE - rowW;
    if (above >= TIP_EDGE) y = above;
    else if (right + rowW <= screen.width - TIP_EDGE) x = right;
    else if (left >= TIP_EDGE) x = left;
  }

  const at: { x: number; y: number }[] = [];
  for (const t of tips) {
    at.push({ x: Math.round(x), y });
    x += t.width + TIP_GAP;
  }
  return at;
}
