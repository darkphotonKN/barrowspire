/**
 * The gear, bag and stats overlay (FS-HRH2J §A, §B): two mirrored panels on the screen's side
 * edges, drawn over the live world with a clear band between them. The right panel, the
 * inventory, holds the ten gear slots above the 6 × 5 bag; the left, the character panel, is the
 * stats (§C), drawn from the player's own world state, the worn gear and the class card
 * (`characterSheet`), live while open. Each opens and closes on its own, `I` / `B` the inventory
 * and `C` the character panel, and each has an × at its top right (FS-HRH2J § Change: Character
 * and inventory apart). Opened at the hub's stash chest (`openStash`), the left panel shows the
 * account's stash beside the inventory until the inventory closes (FS-VPD8Y §F R35–37; the
 * character panel closes as it opens), and the same gestures move a bag item to the stash and a
 * stash item to the bag (R38). Opened from the Smith's card (`openForge`), the left panel is the
 * forge, the enchanting panel, in the same way: the anvil, one empty item well with its line, and
 * an Enchant action drawn disabled with the line under it, until the inventory closes (FS-3R0CV §B
 * R4–R9, R16). There the bag's gesture wears nothing: it lays a bag item on the anvil, asked first
 * (`mayLay`), the item keeping its bag cell drawn faint, and takes it back from the anvil or that
 * cell; a load that no longer holds it free empties the anvil (§C R10–R15, §D R19). Nothing of the
 * anvil is handed on: laying sends nothing (R13).
 *
 * It is the {@link HudPanel} `EquipmentHud` drives in a run and a field world, and `HubGear`
 * drives from REST in the hub (§E), so the sends, the pending pickups and the full-bag
 * pre-check (and the stash's pre-checks and moves, `mayMove` / `onMove`) live there, not here.
 * What it owns: where
 * everything is drawn (`gearOverlayLayout`), hover and the item tip, and equip / unequip by
 * hover + right-click or hover + E (R16–17), applied to its own copy at once. A single left-click
 * does nothing (R18); a second one on the same item within `DOUBLE_CLICK_MS` does what the right-click
 * does (FS-HRH2J § Change: Double-click and drag, §A). A left press on a bag item that moves past
 * `DRAG_THRESHOLD` drags a ghost of it, and a drop on the trash beside the bag's last cell, a bronze
 * knockout, hands it to `onDestroyAsk`, asked first (`mayDestroy`) (FS-DQ0VV §A, §B). A drop also
 * wears, takes off and moves, through the gestures' own `equip`, `unequip` and `move` (§ Change:
 * Double-click and drag, §B, §C): a bag item on a worn slot it fits is worn (not in forge mode,
 * `wearsByDrag`), a worn item dragged from its slot onto the bag's grid is taken off, and in stash mode
 * a bag item on the stash's grid is stored and a stash item on the bag's taken out; a drop anywhere
 * else snaps back. An item whose
 * destroy is pending (`markDestroying`) is drawn faint and takes no gesture. Pointer input is hit-tested by hand in screen space, as the
 * equip panel and the satchel do, on the UI scene's scene-wide events: it stands an interactive
 * ground under each open panel, so Phaser stops a press there at the UI scene, and acts on a move, a
 * press or the wheel only when no other UI piece is the top object under the pointer (FS-TQZ5J
 * § Change: Phase 3, R59, R60).
 *
 * It is told the world it is drawn in, for the item's standing (FS-18Z5F §H): in a run an unsafe
 * find wears an oxblood inner edge and its tip a warning; in the hub an item still in a delve is
 * dimmed, its tip says so, and an equip or unequip of it is asked about (`mayEquip`,
 * `mayUnequip`) before anything is drawn, as a move is. An item on the Bazaar, listed or its sale
 * settling, is dimmed and asked about too; its tip says so in red and its well carries the
 * listed mark, a red corner triangle over its icon (FS-GTNP8).
 *
 * Right of the word "BAG" stands the sort button, a bronze knockout (FS-HRH2J § Change: Sort by type): a
 * left press turns sorting by type on or off for the bag and the stash alike, kept in this browser
 * (`bagSort`). Sorting is a view: `inventory` and `stash` keep the order their source gave, and the
 * cells are drawn from, and the pointer reads, one shown list (`shown`), so every gesture lands on the
 * item its cell shows and nothing outside the overlay learns the order. That list is worked out once per
 * redraw (`drawn`), and a state that changes what sorts where with the same ids draws the cells again.
 *
 * In the plain inventory the bag area wears two tabs where the word "BAG" stands, **Bag** and **Quest**
 * (FS-JSMBB §C R15), the sort button after them; it opens on Bag every time, and in stash and forge mode
 * shows the bag alone, as before (R16, R17; `InventoryTabs`). The Quest tab draws the quest items carried
 * in the bag's grid, read from `questItems` and drawn again as it changes while open (R18, R22): a plain
 * icon each, a collected item's count "×N", a tip in the item tip's style (R19), the words of an empty tab
 * (R21). A quest item is no item: every gesture on it does nothing and hands nothing on (R20), and the
 * bag's count, the sort button and the trash are the bag's, not shown there.
 *
 * Under the bag sits the purse line (FS-7TGZ3): the coins icon and the account's total gold, its
 * split in a tip on hover. It is a {@link PurseShelf}: the world's `PurseReader` hands it what the
 * wallet says, and it shows "—" until then. It takes no press and no `E`. Beside the total, in the
 * row's right half, sit the banked diamonds and fulgurite, each after its code-built icon
 * (FS-T60CR §F R29–30), from the same read and "—" until then; the split's tip is the total's alone.
 *
 * Game palette world panels (design-guideline "UI Chrome") in the party panel's frame, the one
 * drawing every world panel wears (`drawPanelFrame`, FS-HRH2J § Change C16), vellum text; rarity colour is the rarity edge and, on Runed and Fabled, the still
 * glow and the well's outline (FS-QE2QW §B). Icons are the baked item icons with their generic
 * fallback.
 */

import type Phaser from "phaser";
import type { WorldType } from "@/assets/types/client";
import {
  equipSlotFor,
  getItemType,
  getValidSlotsForItem,
  type EquipmentSlot,
  type EquippedItems,
  type ItemState,
} from "@/types/gameState";
import { itemView, type ItemView } from "@/items/itemView";
import { artSprite } from "@/render/art/phaser";
import { iconSheet } from "@/render/art/itemIcons";
import { iconLook, wearLook } from "@/render/art/potionLooks";
import { drawCurrencyIcon, type CurrencyKind } from "@/render/art/currencyIcons";
import { drawKeyIcon } from "@/render/art/keyIcons";
import type { ArtLibrary } from "@/render/art/library";
import { PASS_THROUGH, type UiActWrapper } from "@/audio/uiSounds";
import { CANVAS_FONT, palette, toCss } from "@/utils/canvasPalette";
import { nothingWorn, type HudPanel } from "./EquipmentHud";
import { satchelIcon } from "./ContainerView";
import { itemShine, strokeWellOutline } from "./itemShine";
import {
  buildItemTip,
  buildKeyTip,
  buildQuestItemTip,
  rarityEdge,
  topTier,
  type ItemTip,
} from "./itemTip";
import {
  characterSheet,
  type CharacterSheet,
  type CharacterSource,
} from "./characterSheet";
import { drawXpBar } from "./ProgressHud";
import { HUD_BAR_FILL } from "./ResourceHud";
import { BAG_CAPACITY, bagCountLabel } from "./bag";
import type { KeyCell } from "./keyCells";
import {
  STASH_CAPACITY,
  freeToMove,
  stashCountLabel,
  type ItemLocation,
} from "./stash";
import {
  forgePanelLayout,
  GEAR_SLOTS,
  gearPanelLayout,
  inRect,
  inventoryTabBoxes,
  itemTipRow,
  listedMark,
  overlayLayout,
  overPanel,
  panelClose,
  rowWindow,
  SCROLL_BAR_GAP,
  SCROLL_BAR_W,
  sortBeside,
  stashPanelLayout,
  statsPanelArea,
  type GearPanelLayout,
  type ItemGrid,
  type OverlayLayout,
  type Rect,
  type RowWindow,
  type ForgePanelLayout,
  type StashPanelLayout,
  type TipAvoid,
} from "./gearOverlayLayout";
import { viewport } from "@/render/viewport";
import { isLinkPress, linkModifiersHeld } from "./linkPress";
import {
  PURSE_UNKNOWN,
  type GemsView,
  type PurseShelf,
  type PurseView,
} from "./purse";
import { buildPurseTip, type PurseTip } from "./purseTip";
import { drinksFromBag } from "./potions";
import { drawPanelFrame, drawPanelTitle, lightClose } from "./panelFrame";
import { uiGround } from "./uiGround";
import { drawHudButton } from "./PartyPanel";
import { BRONZE, Knockout } from "./knockout";
import { drawTrashLines, trashFitted } from "./knockoutTrash";
import { drawSortLines, SORT_BARS } from "./knockoutSort";
import { browserBagSortStore, readBagSort, rememberBagSort, shownItems, type BagSortStore } from "./bagSort";
import {
  ANVIL_EMPTY_LINE,
  ENCHANT_LABEL,
  FORGE_COLD_LINE,
  FORGE_HINT,
  FORGE_TITLE,
  anvilAfterPress,
  keepLaid,
} from "./forge";
import {
  InventoryTabs,
  QUEST_TAB_EMPTY,
  QUEST_TAB_HINT,
  questTabCells,
  sameQuestCells,
  type InventoryTab,
  type QuestItemsSource,
  type QuestTabCell,
} from "./questItemsTab";

/**
 * Above the HUD (1000), the party frames (999) and the container view (1100, made before it), below
 * the party panel (1110), the item tip and passing notices (2000+): FS-TQZ5J § Change: Phase 3, R62.
 */
export const GEAR_OVERLAY_DEPTH = 1100;
const TIP_DEPTH = 2200;
const FLASH_DEPTH = 2300;
/** The dragged item's ghost: over the panels and the trash, under the tips (hidden while it drags). */
const GHOST_DEPTH = TIP_DEPTH - 10;
/** The trash's picture and its lit edge: over the wells, beside the hover ring. */
const TRASH_DEPTH = GEAR_OVERLAY_DEPTH + 2;

/**
 * How far, in logical px, a left press on a bag item must move with the button still down before it
 * drags (FS-DQ0VV R7): past this, a drag; within it, a plain left click.
 */
export const DRAG_THRESHOLD = 6;
/** The dragged item's ghost is its icon this faint (R9). */
const GHOST_ALPHA = 0.6;
/** The trash's label, on a rest over it with no drag (R5, R39). */
export const TRASH_LABEL = "Drag an item here to destroy it.";

/** The sort button's label, on a rest over it, on or off (FS-HRH2J § Change: Sort by type, S5). */
export const SORT_LABEL = "Sort by type";

const WELL_RADIUS = 4;
/** A quest item's stack count's inset from its well's bottom-right corner (FS-JSMBB R18). */
const STACK_INSET_X = 3;
const STACK_INSET_Y = 2;
/** The active tab's underline: its gap under the word (FS-JSMBB R15). */
const TAB_UNDERLINE_GAP = 2;
/** The rarity accent edge down a worn slot's or a bag cell's left side. */
const EDGE_W = 3;
/** An unsafe find's inner edge (FS-18Z5F R36): its line width, and its inset inside the well. */
const UNSAFE_EDGE_W = 2;
const UNSAFE_INSET = 2;
/** How much of a well an icon fills. */
const ICON_FILL = 0.78;
/** An item above the character's level is drawn this faint (FS-BDA7X R45). */
const TOO_HIGH_ALPHA = 0.4;
/**
 * An item that is not `AVAILABLE` (listed, settling, or still in a delve) is drawn this faint
 * (FS-VPD8Y R40, FS-18Z5F R38).
 */
export const UNAVAILABLE_ALPHA = 0.3;
/** The stats panel's row pitch, and its bars' heights, in px. */
const STAT_ROW_H = 17;
const XP_BAR_H = 6;
const RESOURCE_BAR_H = 4;

/**
 * The longest two left presses on one item may stand apart, press to press, and be a double-click
 * (FS-HRH2J § Change: Double-click and drag, G2).
 */
export const DOUBLE_CLICK_MS = 350;

/** The link press named by one combination only (FS-KBA4Q R8), before the close part. */
export const GEAR_HINT =
  "Double-click, right-click or E: wear or take off  //  Shift: compare  //  Ctrl+Alt+click: link in chat  //  I, B or Esc: close";
/**
 * In stash mode items move between bag and stash and nothing is worn; worn gear still comes off
 * (FS-VPD8Y R38). A bag item still compares (FS-NV54P R11, R24).
 */
export const STASH_HINT =
  "Double-click, right-click or E: store, take out or take off  //  Shift: compare  //  Ctrl+Alt+click: link in chat  //  I, B or Esc: close";
/** Over a bag antidote or Restoring Draught the overlay drinks, the gesture drinks it (FS-9JV5K §F R24; §Change D6). */
export const DRINK_HINT =
  "Double-click, right-click or E: drink  //  Shift: compare  //  Ctrl+Alt+click: link in chat  //  I, B or Esc: close";

/** A worn tip's caption (FS-NV54P R14): "Worn" for a weapon or armour, and which ring for a ring. */
function wornCaption(slot: EquipmentSlot): string {
  switch (slot) {
    case "ring_1":
      return "Worn · Ring 1";
    case "ring_2":
      return "Worn · Ring 2";
    default:
      return "Worn";
  }
}

/** One stats panel row: its height, and how it draws itself with its top at `y`. */
interface StatsRow {
  h: number;
  draw: (
    y: number,
    out: Phaser.GameObjects.GameObject[],
    ink: Phaser.GameObjects.Graphics,
  ) => void;
}

/**
 * What the pointer is over: a gear slot, a bag position, a stash position, the forge's anvil, or a cell
 * of the Quest tab (FS-JSMBB R18), which holds no item and takes no gesture (R20).
 */
type Hovered =
  | { kind: "slot"; slot: EquipmentSlot }
  | { kind: "bag" | "stash" | "quest"; index: number }
  | { kind: "anvil" };

function hoverKey(at: Hovered | undefined): string {
  if (!at) return "";
  if (at.kind === "anvil") return "anvil";
  return at.kind === "slot" ? `slot:${at.slot}` : `${at.kind}:${at.index}`;
}

/**
 * The slots a bag item compares with (FS-NV54P R8–9), in slot order: a weapon's or an armour
 * piece's own slot, a ring's `ring_1` then `ring_2`. A consumable, and an item with no valid
 * slot, compares with nothing.
 */
function compareSlots(item: ItemState): EquipmentSlot[] {
  return getItemType(item) === "consumable" ? [] : getValidSlotsForItem(item);
}

/**
 * Where a dragged item came from (FS-HRH2J § Change: Double-click and drag, G11): the bag, the stash
 * in stash mode, or a worn slot.
 */
type DragSource = { kind: ItemLocation } | { kind: "slot"; slot: EquipmentSlot };

/**
 * Where a drop would count for the item dragged (G16): the trash, a worn slot it fits, or a grid's
 * whole area, no cell aimed at (G24).
 */
type DropTarget =
  | { kind: "trash" }
  | { kind: "slot"; slot: EquipmentSlot }
  | { kind: "area"; grid: ItemLocation };

/** A drop target's name, to tell one from the next as the pointer moves; none, the empty string. */
function dropKey(at: DropTarget | undefined): string {
  if (!at) return "";
  if (at.kind === "trash") return "trash";
  return at.kind === "slot" ? `slot:${at.slot}` : `area:${at.grid}`;
}

/** The gap between the coins icon and the amount. */
const PURSE_ICON_GAP = 6;
/** The gap between a gem's icon and its count, and between the diamond's count and fulgurite. */
const GEM_ICON_GAP = 4;
const GEM_GAP = 10;

/** Which panel: the inventory on the right, the character panel (or the stash) on the left. */
type Side = "left" | "right";

/** A panel's ×: its drawn glyph, its interactive zone (no cursor of its own), and its box. */
interface CloseMark {
  side: Side;
  box: Rect;
  glyph: Phaser.GameObjects.Text;
  zone: Phaser.GameObjects.Zone;
  lit: boolean;
}

export class GearOverlay implements HudPanel, PurseShelf {
  onEquip?: (item: ItemState, slot: EquipmentSlot) => void;
  onUnequip?: (item: ItemState, slot: EquipmentSlot) => void;
  mayEquip?: (item: ItemState, slot: EquipmentSlot) => boolean;
  mayUnequip?: (item: ItemState) => boolean;
  /**
   * A bag item drunk where it lies, in place of an equip (FS-9JV5K §F R24): the antidote. Nothing
   * moves on the panel; the next state takes the item away. Unset, the antidote is worn as any
   * consumable.
   */
  onDrink?: (item: ItemState) => void;
  /** Asked before a stash-mode move is drawn; false leaves the item where it is (FS-VPD8Y R39). */
  mayMove?: (item: ItemState, to: ItemLocation) => boolean;
  /** A stash-mode move, drawn at once to the end of `to` (R38, R41). */
  onMove?: (item: ItemState, to: ItemLocation) => void;
  /**
   * Asked before a bag item is laid on the anvil in forge mode; false leaves the anvil as it was
   * (FS-3R0CV R12). A lay itself is handed to nobody: it sends nothing (R13).
   */
  mayLay?: (item: ItemState) => boolean;
  /** A link press on an item in the bag, a worn slot or the stash (FS-KBA4Q R1, R2): it changes nothing here. */
  onLink?: (item: ItemState) => void;
  /**
   * Asked as a bag item is dropped on the trash, before {@link onDestroyAsk}; false hands nothing on,
   * its source having said why (FS-DQ0VV R11: listed or settling, still in a delve).
   */
  mayDestroy?: (item: ItemState) => boolean;
  /**
   * A bag item dropped on the trash, past `mayDestroy` (FS-DQ0VV R10): the destroy confirm asks
   * (I-DQ0VV-4). Nothing is drawn or sent here; the item stays where it is.
   */
  onDestroyAsk?: (item: ItemState) => void;
  /**
   * Told as a press on the sort button turns sorting on or off, after the cells are drawn again: the
   * turn's toggle sound is its hearer's to play (FS-HRH2J § Change: Sort by type, S6). It is handed the
   * choice alone, never the order (S23).
   */
  onSortPress?: (on: boolean) => void;
  /**
   * A place the tips may not cover, in logical units, or null for none: the chat's text field while
   * it is shown, a browser element drawn above the canvas (FS-KBA4Q). Asked as a tip is placed.
   */
  tipsAvoid?: () => TipAvoid | null;
  /**
   * Where the Quest tab reads the quest items carried (FS-JSMBB R18, R22), heard only while the overlay is
   * open; none, and the Quest tab shows none.
   */
  questItems?: QuestItemsSource;

  /** The inventory (the right panel) is open. */
  private inventoryOpen = false;
  /** The character panel (the left panel's stats) is open; never in stash mode (§ Change C9). */
  private characterOpen = false;
  private equipped: EquippedItems = nothingWorn();
  private inventory: ItemState[] = [];
  /**
   * The party's carried keys (FS-310T5 §B): a key cell each, in the wells right after the last item,
   * counted toward the 30 (R11). A key cell takes no action (R13); hovering it shows its tip (R14).
   */
  private keys: readonly KeyCell[] = [];
  private characterLevel?: number;
  /** The player's own latest state, for the stats panel (R24). */
  private character?: CharacterSource;
  /** What the stats panel last drew (its scroll and sheet), so a state that changes none of it draws nothing (R30). */
  private shownSheet = "";
  /** The bag grid's first shown row, when its rows do not all fit (R23, edge state "Small window"). */
  private scroll = 0;
  /** The stats panel's first shown row, likewise, and where its rows last stood. */
  private statsScroll = 0;
  private statsView?: { area: Rect; win: RowWindow };
  /** A line over the bag (the hub's loading, busy or failed load, R42–43); set, no change is taken. */
  private status?: string;
  /**
   * The stash, while the overlay is open in stash mode (FS-VPD8Y R35); undefined otherwise, when
   * the left panel is the stats. Closing ends the mode (R37).
   */
  private stash?: ItemState[];
  /** The stash grid's first shown row, when its rows do not all fit (R36). */
  private stashScroll = 0;
  /**
   * The overlay is open in forge mode, the left panel the Smith's forge (FS-3R0CV R4); closing ends
   * the mode (R16).
   */
  private forge = false;
  /**
   * The id of the bag item laid on the anvil in forge mode, the item itself staying in the bag
   * (FS-3R0CV R13); emptied on closing (R16).
   */
  private laid?: string;

  private layout?: OverlayLayout;
  private gear?: GearPanelLayout;
  private stashGrid?: StashPanelLayout;
  private forgeGrid?: ForgePanelLayout;
  /** The panels' frames and fixed words, rebuilt only on open and resize. */
  private frame?: Phaser.GameObjects.Container;
  /** Each open panel's ×, rebuilt with the frame. */
  private closes: CloseMark[] = [];
  /** Each open panel's ground, rebuilt with the frame (FS-TQZ5J § Change: Phase 3, R59). */
  private grounds: { destroy(): void }[] = [];
  /** The slots, cells, icons and count, rebuilt as what is carried or worn changes. */
  private content?: Phaser.GameObjects.Container;
  /** The stats panel's rows, rebuilt as the sheet they show changes. */
  private stats?: Phaser.GameObjects.Container;
  /** The hover ring, redrawn as the pointer moves. */
  private hoverRing?: Phaser.GameObjects.Graphics;
  private hovered?: Hovered;
  /** The hint under the bag, naming what the gesture does to what is hovered. */
  private hint?: Phaser.GameObjects.Text;
  /** The hovered item's tip, then its worn tips while comparing (FS-NV54P R17). */
  private tips: ItemTip[] = [];
  private pointer = { x: -1, y: -1 };
  /**
   * Shift on the scene keyboard, only while open (FS-NV54P R4), never captured (R5). The
   * keyboard is off while the chat input is open, and lets its keys go as the input opens and on
   * blur, so the key reads up then (R6).
   */
  private shift?: Phaser.Input.Keyboard.Key;
  /** Whether Shift was held at the last frame: the worn tips show beside a bag item's tip (R1). */
  private comparing = false;
  /** What the purse line shows: the dash until the wallet has answered (FS-7TGZ3 R10). */
  private purse: PurseView = { amount: PURSE_UNKNOWN };
  /** The banked gems beside it: the dashes until the wallet has answered (FS-T60CR R29). */
  private gems: GemsView = { diamonds: PURSE_UNKNOWN, fulgurite: PURSE_UNKNOWN };
  /** The purse's tip, while the pointer is over the line (FS-7TGZ3 R5–6). */
  private purseTip?: PurseTip;
  /**
   * A left press on an item that may drag, the place it is in and where the press landed (logical px):
   * a drag once the pointer moves past {@link DRAG_THRESHOLD} with the button down (FS-DQ0VV R7),
   * nothing on its release.
   */
  private pressed?: { id: string; from: DragSource; x: number; y: number };
  /**
   * The last left press on an item that may be the first of a double-click (FS-HRH2J § Change:
   * Double-click and drag, G2): the item in its kind of place, and when. Forgotten by all G6 lists.
   */
  private firstPress?: { key: string; at: number };
  /**
   * The item being dragged, where it came from, its ghost, and the target under the pointer that would
   * take it, if any (FS-DQ0VV R7–R10; FS-HRH2J § Change: Double-click and drag, G11, G16).
   */
  private drag?: { item: ItemState; from: DragSource; ghost: Phaser.GameObjects.Sprite; over?: DropTarget };
  /**
   * What a drag lights beside the trash: the slots a dragged bag item fits, and the outline of the
   * area under the pointer that would take the drop (G18, G25). Made with a drag, gone with it.
   */
  private dragInk?: Phaser.GameObjects.Graphics;
  /** The bag items whose destroy is pending: drawn faint and inert until cleared (R12, R22). */
  private readonly destroying = new Set<string>();
  /** The trash's knockout, made for a well this wide (R3); rebuilt with the frame. */
  private trashArt?: { knockout: Knockout; side: number };
  /** The trash's lit edge, and its picture in lines where the knockout cannot be drawn (R4). */
  private trashInk?: Phaser.GameObjects.Graphics;
  /** The trash's label, while the pointer rests on it with no drag (R5). */
  private trashLabel?: PurseTip;
  /** The destroy confirm stands over the overlay: drawn, answering nothing (FS-DQ0VV R20). */
  private inert = false;
  /**
   * Whether the bag's and the stash's cells show their lists sorted by type (FS-HRH2J § Change: Sort by
   * type, S10): read from this browser as the overlay is built, kept there at each turn (S12).
   */
  private sortByType: boolean;
  /**
   * What the bag's and the stash's cells drew at the last redraw, by position (S21): worked out once
   * per redraw ({@link shown}) and read by the cells as they are drawn and by the pointer alike, so a
   * gesture can never land on an item other than the one its cell shows, whatever a state has done
   * to the lists since.
   */
  private drawn: Record<"bag" | "stash", readonly ItemState[]> = { bag: [], stash: [] };
  /**
   * The sort button's box, right of the word "BAG" (S1–S2), laid out as the inventory is drawn: none
   * with the inventory closed, or where the count would meet it (edge state "Small window").
   */
  private sortBox?: Rect;
  /** The sort button's knockout (S3); rebuilt with the frame. */
  private sortArt?: Knockout;
  /** Its outline while sorting is on, and its picture in lines where the knockout cannot be drawn (S3, S4). */
  private sortInk?: Phaser.GameObjects.Graphics;
  /** Whether it was last drawn lit: on, or under the pointer (S4). */
  private sortLit = false;
  /** Its label, while the pointer rests on it (S5). */
  private sortLabel?: PurseTip;
  /** Which of the bag area's tabs shows, Bag or Quest (FS-JSMBB R15–R17). */
  private readonly tabs = new InventoryTabs();
  /** Each tab's box as last drawn, for a press: none outside the plain inventory (R17). */
  private tabBoxes: { tab: InventoryTab; rect: Rect }[] = [];
  /** The Quest tab's cells as last drawn, by position (R18): what a hover over a cell reads. */
  private questCells: readonly QuestTabCell[] = [];
  /** The Quest tab's first shown row, when its rows do not all fit. */
  private questScroll = 0;
  /** Lets go of the quest items' source: heard while open (R22). */
  private stopQuestItems?: () => void;

  /**
   * `world` is the world the overlay is drawn in; only a run marks unsafe finds (FS-18Z5F R36–37).
   * `wrapper` runs the overlay's own player input, the panels' ×, as the scene runs its own (the
   * interface sounds' wrapper, FS-WDM0X S9); none, and the input runs as it is. `sortStore` is where
   * the sort choice is kept: this browser's, unless another is handed in. `now` is the clock a press is
   * timed by, for the double-click (FS-HRH2J § Change: Double-click and drag, G9): the browser's, likewise.
   */
  constructor(
    private readonly scene: Phaser.Scene,
    private readonly art: ArtLibrary,
    private readonly world?: WorldType,
    private readonly wrapper: UiActWrapper = PASS_THROUGH,
    private readonly sortStore: BagSortStore = browserBagSortStore,
    private readonly now: () => number = Date.now,
  ) {
    this.sortByType = readBagSort(sortStore);
  }

  // ── HudPanel ─────────────────────────────────────────────────────────────

  /** Whether either panel is open: the overlay is over the world (§ Change C11). */
  private get visible(): boolean {
    return this.inventoryOpen || this.characterOpen;
  }

  /** `I` / `B`: the inventory opens or closes; the character panel is left as it is (§ Change C2). */
  toggle(): void {
    if (this.inventoryOpen) this.close("right");
    else this.show();
  }

  /** The inventory opens, beside the character panel if that is open. */
  show(): void {
    if (this.inventoryOpen) return;
    const was = this.visible;
    // on Bag every time it opens (FS-JSMBB R16)
    this.tabs.open("plain");
    this.questScroll = 0;
    this.inventoryOpen = true;
    this.present(was);
  }

  /** `C`: the character panel opens or closes; refused while the stash or the forge holds the left side (C9). */
  toggleCharacter(): void {
    if (this.characterOpen) {
      this.close("left");
      return;
    }
    if (this.fixtureOpen()) return;
    const was = this.visible;
    this.characterOpen = true;
    this.present(was);
  }

  /**
   * Opens the overlay in stash mode, the left panel showing the stash beside the inventory
   * (FS-VPD8Y R35), empty until {@link updateStash} fills it. Only with the inventory closed: an
   * open inventory keeps its mode. An open character panel closes, the stash taking its side
   * (FS-HRH2J § Change C9).
   */
  openStash(): void {
    if (this.inventoryOpen) return;
    const was = this.visible;
    this.characterOpen = false;
    // the bag alone, no tabs (FS-JSMBB R17)
    this.tabs.open("stash");
    this.stash = [];
    this.stashScroll = 0;
    this.inventoryOpen = true;
    this.present(was);
  }

  /**
   * Opens the overlay in forge mode, the left panel the Smith's forge beside the inventory (FS-3R0CV
   * R4), as {@link openStash} opens stash mode: only with the inventory closed, an open character
   * panel closing, the forge taking its side.
   */
  openForge(): void {
    if (this.inventoryOpen) return;
    const was = this.visible;
    this.characterOpen = false;
    this.tabs.open("forge");
    this.forge = true;
    this.inventoryOpen = true;
    this.present(was);
  }

  /** Whether the overlay is open in forge mode. */
  isForgeOpen(): boolean {
    return this.visible && this.forge;
  }

  /** Whether the overlay is open in stash mode. */
  isStashOpen(): boolean {
    return this.visible && this.stash !== undefined;
  }

  /** What the stash holds, in stash order; drawn only in stash mode. */
  updateStash(items: ItemState[]): void {
    if (!this.stash) return;
    this.stash = [...items];
    // a load that no longer holds the dragged stash item ends its drag (G15)
    this.loseDrag();
    if (this.visible) this.redraw();
  }

  /** Both panels close: Esc, Q, a world switch (§ Change C3). */
  hide(): void {
    if (!this.visible) return;
    this.inventoryOpen = false;
    this.characterOpen = false;
    // closing ends stash mode and forge mode: the next open shows the inventory alone (FS-VPD8Y
    // R37, C9; FS-3R0CV R16)
    this.stash = undefined;
    this.forge = false;
    this.laid = undefined;
    this.scene.input?.off("pointermove", this.onPointerMove, this);
    this.scene.input?.off("pointerdown", this.onPointerDown, this);
    this.scene.input?.off("pointerup", this.onPointerUp, this);
    this.scene.input?.off("pointerupoutside", this.cancelDrag, this);
    this.scene.game?.events?.off("blur", this.cancelDrag, this);
    this.scene.input?.off("wheel", this.onWheel, this);
    this.scene.scale?.off("resize", this.relayout, this);
    this.scene.events?.off("shutdown", this.hide, this);
    this.scene.events?.off("update", this.readShift, this);
    this.stopQuestItems?.();
    this.stopQuestItems = undefined;
    // closing lets go of Shift (R23). The key is never removed: `addKey` handed back the scene's
    // own Shift (its cursor keys' shift), and removing it would stop that key hearing presses
    this.shift = undefined;
    this.comparing = false;
    this.teardown();
  }

  isVisible(): boolean {
    return this.visible;
  }

  isInventoryOpen(): boolean {
    return this.inventoryOpen;
  }

  isCharacterOpen(): boolean {
    return this.characterOpen;
  }

  /**
   * The bag area shows this tab (FS-JSMBB R15), as a press on its word does: only in the plain inventory,
   * open (R17). The hover is read again from the pointer.
   */
  showTab(tab: InventoryTab): void {
    if (!this.inventoryOpen || !this.tabs.press(tab)) return;
    this.questScroll = 0;
    this.redraw();
  }

  /** Whether the open inventory's bag area shows the Quest tab (FS-JSMBB R15, R17). */
  private questShown(): boolean {
    return this.inventoryOpen && this.tabs.shown === "quest";
  }

  /** The quest items may have changed: the Quest tab, while shown, is drawn again if its cells did (R22). */
  private questItemsChanged(): void {
    if (!this.questShown() || sameQuestCells(this.readQuestCells(), this.questCells)) return;
    this.redraw();
  }

  /** The Quest tab's cells from the quest items carried now (R18). */
  private readQuestCells(): QuestTabCell[] {
    return questTabCells(this.questItems?.read() ?? []);
  }

  /**
   * One panel closes, by its key or its × (§ Change C4); the other stays as it was. The last one
   * open closes the overlay, and so does either panel in stash or forge mode, the fixture going
   * with it (FS-VPD8Y R37, FS-3R0CV R16).
   */
  private close(side: Side): void {
    const other = side === "right" ? this.characterOpen : this.inventoryOpen;
    if (!other || this.fixtureOpen()) {
      this.hide();
      return;
    }
    if (side === "right") this.inventoryOpen = false;
    else this.characterOpen = false;
    this.present(true);
  }

  /**
   * Draws what is open now: the first panel to open hangs the overlay's handlers on the scene,
   * a second one (or one closing beside another) only draws again.
   */
  private present(wasOpen: boolean): void {
    if (wasOpen) {
      this.teardown();
      this.build();
      return;
    }
    this.shift = this.scene.input.keyboard?.addKey("SHIFT", false);
    this.comparing = this.shift?.isDown ?? false;
    this.build();
    // Phaser lets a key go on blur and as the chat input opens without an event, so Shift is
    // read each frame rather than heard (R2, R6)
    this.scene.events?.on("update", this.readShift, this);
    this.scene.input.on("pointermove", this.onPointerMove, this);
    this.scene.input.on("pointerdown", this.onPointerDown, this);
    // a drag ends on the release, over the panels or the world, and silently off the canvas or as the
    // window loses focus (FS-DQ0VV R10, R13): the UI scene, over every world, hears each release
    this.scene.input.on("pointerup", this.onPointerUp, this);
    this.scene.input.on("pointerupoutside", this.cancelDrag, this);
    this.scene.game?.events?.on("blur", this.cancelDrag, this);
    this.scene.input.on("wheel", this.onWheel, this);
    this.scene.scale?.on("resize", this.relayout, this);
    // the Quest tab redraws as the quest items change, while open (FS-JSMBB R22)
    this.stopQuestItems = this.questItems?.subscribe(() => this.questItemsChanged());
    // a world switch while open takes the overlay with it (edge state "World switch while open")
    this.scene.events?.once("shutdown", this.hide, this);
  }

  covers(x: number, y: number): boolean {
    return (
      this.visible &&
      this.layout !== undefined &&
      overPanel(this.layout, x, y, {
        left: this.leftShown(),
        right: this.inventoryOpen,
      })
    );
  }

  /**
   * E while the inventory is open: wear or take off whatever the pointer is over; nothing hovered,
   * nothing happens (R10). The character panel holds nothing to wear (§ Change C7).
   */
  handleEquipKey(): void {
    // E is neither press of a double-click, and comes between two (G6)
    this.firstPress = undefined;
    if (!this.inventoryOpen) return;
    this.act();
  }

  /** Whether the left panel is drawn: the character panel, or the stash or the forge in their modes. */
  private leftShown(): boolean {
    return this.characterOpen || this.fixtureOpen();
  }

  /** Whether a town fixture holds the left panel: the stash chest's stash, or the Smith's forge. */
  private fixtureOpen(): boolean {
    return this.stash !== undefined || this.forge;
  }

  /** The left panel's title: the stash's, the forge's, or the character panel's. */
  private leftTitle(): string {
    if (this.stash) return "STASH";
    return this.forge ? FORGE_TITLE : "CHARACTER";
  }

  updateInventory(items: ItemState[]): void {
    // a state lands many times a second; rebuild only when what is shown changes
    const same =
      items.length === this.inventory.length &&
      items.every((item, i) => item.entity_id === this.inventory[i].entity_id);
    this.inventory = [...items];
    // a state or load without the dragged item ends its drag, silently (FS-DQ0VV R13)
    const lost = this.loseDrag();
    // a load keeps the laid item only while it is still in the bag and free (FS-3R0CV R19); its
    // standing can change with the ids the same, so an emptied anvil redraws on its own
    const laid = keepLaid(this.laid, this.inventory);
    const emptied = laid !== this.laid;
    this.laid = laid;
    // the same ids in the same places can still sort another way (a rarity, a name): the cells are
    // drawn again when the order they show is no longer the list's (FS-HRH2J § Change: Sort by type, S24)
    const moved = same && this.sortByType && this.visible && !this.drawnInOrder("bag");
    if ((!same || emptied || lost || moved) && this.visible) this.redraw();
  }

  /** The party's carried keys, from each state: a cell comes and goes with its flag (FS-310T5 §B R15). */
  updateKeys(keys: readonly KeyCell[]): void {
    const same = keys.length === this.keys.length && keys.every((k, i) => k.kind === this.keys[i].kind);
    this.keys = [...keys];
    if (!same && this.visible) this.redraw();
  }

  /**
   * Marks a bag item whose destroy is pending (FS-DQ0VV R22, R31): drawn faint and inert, no drag and
   * no gesture, until {@link clearDestroying}.
   */
  markDestroying(id: string): void {
    if (this.destroying.has(id)) return;
    this.destroying.add(id);
    if (this.visible) this.redraw();
  }

  /** Clears an item's pending destroy, or every one with no id named (a run's end). */
  clearDestroying(id?: string): void {
    const had = id === undefined ? this.destroying.size > 0 : this.destroying.has(id);
    if (!had) return;
    if (id === undefined) this.destroying.clear();
    else this.destroying.delete(id);
    if (this.visible) this.redraw();
  }

  /**
   * The destroy confirm opened over the overlay, or closed (FS-DQ0VV R20): while it stands the overlay
   * stays drawn with no hover, tip, ring, wheel scroll, press or E, a drag in progress ended; once it
   * closes the overlay answers again from the pointer's next move.
   */
  setInert(on: boolean): void {
    if (this.inert === on) return;
    this.inert = on;
    this.firstPress = undefined;
    this.cancelDrag();
    this.pointer = { x: -1, y: -1 };
    this.updateHover();
  }

  /**
   * Ends a drag or a press that may become one, silently, nothing handed on (FS-DQ0VV R13): a release
   * off the canvas, the window losing focus, or a screen-owning piece opening over the overlay.
   */
  cancelDrag(): void {
    this.pressed = undefined;
    if (!this.drag) return;
    this.dropDrag();
    if (this.visible) this.redraw();
  }

  /**
   * Ends a drag whose item is no longer where it came from, silently, and forgets a press that may
   * become one likewise (FS-DQ0VV R13; FS-HRH2J § Change: Double-click and drag, G15). Whether a drag
   * ended: its caller draws the cells again.
   */
  private loseDrag(): boolean {
    const pressed = this.pressed;
    if (pressed && !this.heldAt(pressed.from, pressed.id)) this.pressed = undefined;
    const drag = this.drag;
    if (!drag || this.heldAt(drag.from, drag.item.entity_id)) return false;
    this.dropDrag();
    return true;
  }

  updateEquipment(equipped: EquippedItems): void {
    const same = GEAR_SLOTS.every(
      ({ slot }) =>
        (equipped[slot]?.entity_id ?? null) ===
        (this.equipped[slot]?.entity_id ?? null),
    );
    this.equipped = { ...equipped };
    // a state or load that no longer holds the dragged worn item in its slot ends its drag (G15)
    this.loseDrag();
    if (!same && this.visible) this.redraw();
  }

  setCharacterLevel(level: number | undefined): void {
    if (level === this.characterLevel) return;
    this.characterLevel = level;
    if (this.visible) this.redraw();
  }

  /**
   * A line in the bag area, kept across closing; while one is set, equip, unequip and move input
   * is ignored (the hub's REST source, FS-HRH2J R42–43, FS-VPD8Y R41). Hover and the tip still read.
   */
  setStatus(line: string | undefined): void {
    if (line === this.status) return;
    this.status = line;
    if (this.visible) this.redraw();
  }

  /** What the wallet said, kept across closing; drawn at once while open (FS-7TGZ3 R8–13). */
  setPurse(view: PurseView): void {
    if (view.amount === this.purse.amount && view.tip === this.purse.tip)
      return;
    this.purse = { ...view };
    if (this.visible) this.redraw();
  }

  /** The banked gems the same read carried, kept across closing; drawn at once while open (FS-T60CR R29). */
  setGems(view: GemsView): void {
    if (
      view.diamonds === this.gems.diamonds &&
      view.fulgurite === this.gems.fulgurite
    )
      return;
    this.gems = { ...view };
    if (this.visible) this.redraw();
  }

  /** Whether the cells show their lists sorted by type (FS-HRH2J § Change: Sort by type, S10). */
  isSortedByType(): boolean {
    return this.sortByType;
  }

  /**
   * Turns sorting by type on or off (S10), kept in this browser (S12): both grids are drawn again in
   * the order the choice says, and the hover is read again from the pointer (S24, S25). The lists
   * themselves are never reordered (S11).
   */
  setSortByType(on: boolean): void {
    if (on === this.sortByType) return;
    this.sortByType = on;
    rememberBagSort(this.sortStore, on);
    if (this.visible) this.redraw();
  }

  /** The player's own state, every state; drawn while open (R30). */
  updateCharacter(player: CharacterSource): void {
    this.character = player;
    if (this.visible) this.redrawStats();
  }

  // ── Building ─────────────────────────────────────────────────────────────

  private build(): void {
    const layout = overlayLayout(viewport.width, viewport.height);
    this.layout = layout;
    const parts: Phaser.GameObjects.GameObject[] = [];
    const open = (side: Side, title: string) => {
      const r = layout[side];
      // the party panel's frame, the one every world panel wears (§ Change C16)
      const g = this.scene.add.graphics();
      const frame = { x: r.x, y: r.y, width: r.w, height: r.h };
      const { glyph } = drawPanelFrame(this.scene, g, frame);
      // the windows' one title (FS-3EBCA R20)
      parts.push(g, drawPanelTitle(this.scene, frame, title));
      this.closes.push(this.closeMark(side, panelClose(r), glyph));
    };
    if (this.leftShown()) open("left", this.leftTitle());
    // the panel, its key and its corner icon name one thing (§ Change C14)
    if (this.inventoryOpen) open("right", "INVENTORY");
    // each open panel's ground, under its ×: a press, a wheel or a move there is the UI scene's, so
    // nothing of the world's or of the UI scene's under it answers (FS-TQZ5J § Change: Phase 3, R59)
    const ground = uiGround(this.scene, GEAR_OVERLAY_DEPTH);
    const opened: Side[] = [...(this.leftShown() ? (["left"] as const) : []), ...(this.inventoryOpen ? (["right"] as const) : [])];
    this.grounds = opened.map((side) => {
      const r = layout[side];
      return ground({ x: r.x, y: r.y, width: r.w, height: r.h });
    });
    parts.push(...this.closes.map((c) => c.glyph));
    this.frame = this.scene.add.container(0, 0, parts);
    this.frame.setDepth(GEAR_OVERLAY_DEPTH).setScrollFactor(0);
    this.redraw();
  }

  /**
   * A panel's × (§ Change C4), drawn by the frame. Its press is hit-tested by hand with the
   * overlay's other presses (`onPointerDown`), so a scene that asks `covers` first still sees the
   * panel there. The zone, which once gave it the hand cursor, stays interactive as it was, with
   * no cursor of its own: the bone hand stays over it (FS-KYPQ9 § Change: Every hover keeps the bone hand).
   */
  private closeMark(
    side: Side,
    box: Rect,
    glyph: Phaser.GameObjects.Text,
  ): CloseMark {
    const zone = this.scene.add
      .zone(box.x, box.y, box.w, box.h)
      .setOrigin(0)
      .setScrollFactor(0)
      .setDepth(GEAR_OVERLAY_DEPTH + 3)
      .setInteractive();
    return { side, box, glyph, zone, lit: false };
  }

  /** The × under the pointer, if any. */
  private closeAt(x: number, y: number): CloseMark | undefined {
    return this.closes.find((c) => inRect(c.box, x, y));
  }

  /** Each × brighter while the pointer is over it. */
  private lightCloses(): void {
    const over = this.closeAt(this.pointer.x, this.pointer.y);
    for (const c of this.closes) {
      const lit = c === over;
      if (lit === c.lit) continue;
      c.lit = lit;
      lightClose(c.glyph, lit);
    }
  }

  /**
   * The canvas changed size while open: everything is laid out again (R2). Phaser's resize comes
   * on every change of the logical view too, so this is the overlay's re-layout (FS-ZAJMH R13).
   */
  private relayout(): void {
    if (!this.visible) return;
    this.teardown();
    this.build();
  }

  /** The slots, the bag and the count, from what is carried and worn now. */
  private redraw(): void {
    if (!this.layout) return;
    this.content?.destroy();
    this.hoverRing?.destroy();
    this.hideTip();
    this.hidePurseTip();
    this.hideTrashLabel();
    this.hideSortLabel();
    this.sortBox = undefined;
    this.drawn = { bag: this.shown("bag"), stash: this.shown("stash") };
    this.questCells = this.questShown() ? this.readQuestCells() : [];
    // every well in one Graphics, under all else: one draw, where a Graphics a well between the
    // icons broke their batch and halved the frame rate with a full bag at render scale 2
    const wells = this.scene.add.graphics();
    const children: Phaser.GameObjects.GameObject[] = [wells];
    if (this.inventoryOpen)
      children.push(...this.inventoryParts(this.layout.right, wells));
    if (this.stash) children.push(...this.stashPanel(this.stash, wells));
    if (this.forge) children.push(...this.forgePanel(wells));

    this.content = this.scene.add.container(0, 0, children);
    this.content.setDepth(GEAR_OVERLAY_DEPTH + 1).setScrollFactor(0);
    this.hoverRing = this.scene.add.graphics();
    this.hoverRing.setDepth(GEAR_OVERLAY_DEPTH + 2).setScrollFactor(0);
    this.hovered = undefined;
    this.drawTrash();
    this.drawSort();
    this.drawDragLights();
    this.updateHover();
    // what is worn feeds "From gear" (R29)
    this.redrawStats();
  }

  /**
   * The inventory's insides: the slots, the bag and its count, the hint and the purse line. The
   * wells go into `wells`; the rest is returned.
   */
  private inventoryParts(
    right: Rect,
    wells: Phaser.GameObjects.Graphics,
  ): Phaser.GameObjects.GameObject[] {
    // the Quest tab shows the quest items in the same grid (FS-JSMBB R15, R18); the bag otherwise, where a
    // carried key takes a well after the items and counts toward the 30 (FS-310T5 §B R11, R12)
    const quest = this.questShown();
    const held = quest ? this.questCells.length : this.inventory.length + this.keys.length;
    this.gear = gearPanelLayout(right, held, quest ? this.questScroll : this.scroll);
    if (quest) this.questScroll = this.gear.scroll;
    else this.scroll = this.gear.scroll;
    const g = this.gear;
    const children: Phaser.GameObjects.GameObject[] = [];

    for (const { slot, label } of GEAR_SLOTS) {
      const item = this.equipped[slot];
      const rect = g.slots[slot];
      this.well(wells, rect, item);
      // a worn item being dragged keeps its slot, drawn faint as a cell's is (G13)
      if (item) children.push(...this.held(rect, item, this.faintInCell(item)));
      else children.push(this.slotLabel(rect, label));
    }

    const divider = this.scene.add.graphics();
    divider.lineStyle(1, palette.frame, 0.3);
    divider.lineBetween(
      g.innerX + 8,
      g.bagHeaderY - 6,
      g.innerX + g.innerW - 8,
      g.bagHeaderY - 6,
    );
    children.push(divider);
    const head = this.bagHeader(g, divider);
    children.push(...head.words);

    if (quest) {
      children.push(...this.questGrid(g, wells));
    } else {
      const over = held > BAG_CAPACITY;
      const count = this.label(
        g.grid.x + g.grid.w,
        g.bagHeaderY,
        bagCountLabel(held),
        over ? palette.damageBright : palette.hudText,
        12,
        1,
      );
      count.setOrigin(1, 0);
      children.push(count);
      // the sort button's box, by the word (or the tabs) as drawn and clear of the count (S1, S2)
      this.sortBox = sortBeside(g, head.span, count.width);

      children.push(...this.itemGrid(g, this.drawn.bag, wells, this.keys));
      // the trash's well, drawn as an empty bag cell's; its picture stands over it (FS-DQ0VV R3)
      this.well(wells, g.trash, undefined);
    }

    const hint = this.scene.add.text(
      g.innerX + g.innerW / 2,
      g.hintY + 4,
      this.hintFor(this.hovered),
      {
        fontFamily: CANVAS_FONT.body,
        fontSize: "10px",
        color: toCss(palette.hudFaint),
        align: "center",
        wordWrap: { width: g.innerW },
      },
    );
    hint.setOrigin(0.5, 0);
    this.hint = hint;
    children.push(hint);
    children.push(...this.purseLine(g.purse));
    children.push(...this.gemCounts(g.gems, wells));
    return children;
  }

  private teardown(): void {
    this.pressed = undefined;
    this.firstPress = undefined;
    this.dropDrag();
    this.dropTrash();
    this.dropSort();
    this.hideTip();
    this.hidePurseTip();
    this.hovered = undefined;
    this.hint = undefined;
    this.stats?.destroy();
    this.stats = undefined;
    this.statsView = undefined;
    this.shownSheet = "";
    this.content?.destroy();
    this.hoverRing?.destroy();
    this.frame?.destroy();
    for (const c of this.closes) c.zone.destroy();
    this.closes = [];
    for (const g of this.grounds) g.destroy();
    this.grounds = [];
    this.content = undefined;
    this.hoverRing = undefined;
    this.frame = undefined;
    this.layout = undefined;
    this.gear = undefined;
    this.stashGrid = undefined;
    this.forgeGrid = undefined;
    this.drawn = { bag: [], stash: [] };
    this.tabBoxes = [];
    this.questCells = [];
  }

  private label(
    x: number,
    y: number,
    words: string,
    color: number,
    size: number,
    spacing: number,
  ): Phaser.GameObjects.Text {
    return this.scene.add.text(x, y, words, {
      fontFamily: CANVAS_FONT.body,
      fontSize: `${size}px`,
      color: toCss(color),
      letterSpacing: spacing,
    });
  }

  /** An empty slot shows its name (R13). */
  private slotLabel(r: Rect, words: string): Phaser.GameObjects.Text {
    const text = this.label(
      r.x + r.w / 2,
      r.y + r.h / 2,
      words,
      palette.hudFaint,
      9,
      1,
    );
    text.setOrigin(0.5);
    return text;
  }

  /**
   * A slot's or cell's well; a held item adds its rarity edge, and an unsafe find in a run an
   * oxblood inner edge clear of it (FS-18Z5F R36); a cell past 30 is tinted over (R23). A Runed
   * or Fabled item's outline stands in for the hairline, under the rarity edge (FS-QE2QW R9).
   * Drawn into `g`, the one Graphics every well of a redraw shares.
   */
  private well(
    g: Phaser.GameObjects.Graphics,
    r: Rect,
    item: ItemState | null | undefined,
    over = false,
  ): void {
    g.fillStyle(over ? palette.damage : palette.inkDeep, over ? 0.35 : 0.6);
    g.fillRoundedRect(r.x, r.y, r.w, r.h, WELL_RADIUS);
    const view = item ? this.view(item) : undefined;
    const top = view && topTier(view);
    if (top) strokeWellOutline(g, r, WELL_RADIUS, top);
    else {
      g.lineStyle(
        1,
        over ? palette.damageBright : palette.frame,
        over ? 0.4 : 0.22,
      );
      g.strokeRoundedRect(r.x, r.y, r.w, r.h, WELL_RADIUS);
    }
    if (view?.standing?.kind === "unsafeFind") {
      const left = r.x + EDGE_W + UNSAFE_INSET;
      g.lineStyle(UNSAFE_EDGE_W, palette.unsafeFind, 0.9);
      g.strokeRoundedRect(
        left,
        r.y + UNSAFE_INSET,
        r.x + r.w - UNSAFE_INSET - left,
        r.h - UNSAFE_INSET * 2,
        WELL_RADIUS - 1,
      );
    }
    const edge = view ? rarityEdge(view) : undefined;
    if (edge !== undefined) {
      g.fillStyle(edge, 0.9);
      g.fillRect(r.x + 1, r.y + 5, EDGE_W, r.h - 10);
    }
  }

  /**
   * What a held item draws over its well, in order: a Runed or Fabled item's glow (FS-QE2QW R11),
   * its icon, a Fabled icon's glints and, for an item on the Bazaar, the listed mark over them, so
   * the faint icon never hides the mark (FS-GTNP8 R5). The glow and glints go with their icon, so
   * with `content`.
   */
  private held(
    r: Rect,
    item: ItemState,
    faint = false,
  ): Phaser.GameObjects.GameObject[] {
    const view = this.view(item);
    const shine = itemShine(this.scene, this.art, view, {
      x: r.x + r.w / 2,
      y: r.y + r.h / 2,
      side: Math.min(r.w, r.h) * ICON_FILL,
    });
    const icon = this.icon(r, item, faint);
    const glints = shine?.bind(icon);
    const out: Phaser.GameObjects.GameObject[] = [
      ...(shine ? [shine.glow] : []),
      icon,
      ...(glints ? [glints] : []),
    ];
    const kind = view.standing?.kind;
    if (kind === "listed" || kind === "settling") out.push(this.listedMark(r));
    return out;
  }

  /** The listed mark: a red triangle in the well's top-right corner (FS-GTNP8 R5–R7). */
  private listedMark(r: Rect): Phaser.GameObjects.Graphics {
    const g = this.scene.add.graphics();
    g.fillStyle(palette.listed, 1);
    g.fillTriangle(...listedMark(r));
    return g;
  }

  /**
   * The item's baked icon, centred in its well, faint while above the character's level, not free
   * to move (FS-VPD8Y R40), or `faint`: the laid item's bag cell (FS-3R0CV R13).
   */
  private icon(
    r: Rect,
    item: ItemState,
    faint = false,
  ): Phaser.GameObjects.Sprite {
    const sprite = artSprite(
      this.scene,
      this.art,
      r.x + r.w / 2,
      r.y + r.h / 2,
      satchelIcon(item),
    );
    sprite.setOrigin(0.5);
    const size =
      Math.max(sprite.frame?.width ?? 0, sprite.frame?.height ?? 0) || 1;
    // a sized potion in its tint and scale (FS-P9G8R S18); anything else as baked
    wearLook(sprite, iconLook(item), (Math.min(r.w, r.h) * ICON_FILL) / size);
    const tooHigh = this.view(item).lines.requirement.tooHigh;
    const alpha = Math.min(
      tooHigh ? TOO_HIGH_ALPHA : 1,
      freeToMove(item) && !faint ? 1 : UNAVAILABLE_ALPHA,
    );
    if (alpha < 1) sprite.setAlpha(alpha);
    return sprite;
  }

  /** Where a scrolled list (the bag grid, the stats) stands among its rows: a track `h` tall at `x, y`. */
  private scrollBar(
    x: number,
    y: number,
    h: number,
    win: RowWindow,
  ): Phaser.GameObjects.Graphics {
    const bar = this.scene.add.graphics();
    bar.fillStyle(palette.hudPanelDeep, 0.9);
    bar.fillRect(x, y, SCROLL_BAR_W, h);
    const thumb = (win.count / win.rows) * h;
    const top = y + (win.first / win.rows) * h;
    bar.fillStyle(palette.frame, 0.8);
    bar.fillRect(x, top, SCROLL_BAR_W, thumb);
    return bar;
  }

  /** The status, centred over the bag grid on an ink band. */
  private statusLine(
    grid: Rect,
    words: string,
  ): Phaser.GameObjects.GameObject[] {
    const text = this.scene.add.text(
      grid.x + grid.w / 2,
      grid.y + grid.h / 2,
      words,
      {
        fontFamily: CANVAS_FONT.body,
        fontSize: "12px",
        color: toCss(palette.hudText),
        align: "center",
        wordWrap: { width: grid.w - 24 },
      },
    );
    text.setOrigin(0.5);
    const h = Math.max(text.height, 14) + 16;
    const band = this.scene.add.graphics();
    band.fillStyle(palette.inkDeep, 0.92);
    band.fillRoundedRect(
      grid.x + 4,
      grid.y + grid.h / 2 - h / 2,
      grid.w - 8,
      h,
      WELL_RADIUS,
    );
    band.lineStyle(1, palette.frame, 0.4);
    band.strokeRoundedRect(
      grid.x + 4,
      grid.y + grid.h / 2 - h / 2,
      grid.w - 8,
      h,
      WELL_RADIUS,
    );
    return [band, text];
  }

  // ── The purse line ───────────────────────────────────────────────────────

  /** The coins icon, then the total in the bag count's tone, left-aligned with the grid (FS-7TGZ3 R1–3). */
  private purseLine(r: Rect): Phaser.GameObjects.GameObject[] {
    const coin = artSprite(
      this.scene,
      this.art,
      r.x + r.h / 2,
      r.y + r.h / 2,
      iconSheet("coins"),
    );
    coin.setOrigin(0.5);
    const size = Math.max(coin.frame?.width ?? 0, coin.frame?.height ?? 0) || 1;
    coin.setScale(r.h / size);
    const amount = this.label(
      r.x + r.h + PURSE_ICON_GAP,
      r.y + r.h / 2,
      this.purse.amount,
      palette.hudText,
      12,
      1,
    );
    amount.setOrigin(0, 0.5);
    return [coin, amount];
  }

  /**
   * Diamonds then fulgurite, each its icon (drawn into the wells' Graphics, so no draw of its own)
   * and its count in the total's tone, left to right from the row's right half (FS-T60CR R29–30).
   */
  private gemCounts(
    r: Rect,
    wells: Phaser.GameObjects.Graphics,
  ): Phaser.GameObjects.GameObject[] {
    const counts: Phaser.GameObjects.Text[] = [];
    let x = r.x;
    const gems: [CurrencyKind, string][] = [
      ["diamond", this.gems.diamonds],
      ["fulgurite", this.gems.fulgurite],
    ];
    for (const [kind, count] of gems) {
      drawCurrencyIcon(wells, kind, { x, y: r.y, size: r.h });
      const at = x + r.h + GEM_ICON_GAP;
      const text = this.label(
        at,
        r.y + r.h / 2,
        count,
        palette.hudText,
        12,
        1,
      );
      text.setOrigin(0, 0.5);
      counts.push(text);
      x = at + text.width + GEM_GAP;
    }
    return counts;
  }

  /** The split beside the pointer while it is over the total and the total is known (R5–7). */
  private updatePurseTip(): void {
    const g = this.gear;
    const over =
      g !== undefined &&
      this.purse.tip !== undefined &&
      inRect(g.purse, this.pointer.x, this.pointer.y) &&
      !inRect(g.gems, this.pointer.x, this.pointer.y);
    if (!over) {
      this.hidePurseTip();
      return;
    }
    if (!this.purseTip) this.purseTip = this.buildPurseTip(this.purse.tip!);
    const [at] = itemTipRow([this.purseTip], this.pointer, viewport, this.tipsAvoid?.());
    this.purseTip.container.setPosition(at.x, at.y);
  }

  /** One line on the item tip's own ground (design-guideline "UI Chrome"). */
  private buildPurseTip(words: string): PurseTip {
    const tip = buildPurseTip(this.scene, words);
    tip.container.setDepth(TIP_DEPTH).setScrollFactor(0);
    return tip;
  }

  private hidePurseTip(): void {
    this.purseTip?.container.destroy();
    this.purseTip = undefined;
  }

  // ── The stash panel ──────────────────────────────────────────────────────

  /**
   * The left panel in stash mode (FS-VPD8Y R35–36): the count, then the stash in cells drawn as
   * the bag's are, rows past 60 tinted over and the count in the over tone, scrolled by the
   * wheel. A status line shows over it as over the bag (edge state "REST load fails").
   */
  private stashPanel(
    stash: ItemState[],
    wells: Phaser.GameObjects.Graphics,
  ): Phaser.GameObjects.GameObject[] {
    if (!this.layout) return [];
    const s = stashPanelLayout(
      this.layout.left,
      stash.length,
      this.stashScroll,
    );
    this.stashGrid = s;
    this.stashScroll = s.scroll;
    const out: Phaser.GameObjects.GameObject[] = [];
    const over = stash.length > STASH_CAPACITY;
    const count = this.label(
      s.grid.x + s.grid.w,
      s.countY,
      stashCountLabel(stash.length),
      over ? palette.damageBright : palette.hudText,
      12,
      1,
    );
    count.setOrigin(1, 0);
    out.push(count);
    out.push(...this.itemGrid(s, this.drawn.stash, wells));
    return out;
  }

  // ── The forge panel ──────────────────────────────────────────────────────

  /**
   * The left panel in forge mode (FS-3R0CV R6–R8): the anvil, a well drawn as a bag cell's, holding
   * the laid item as its cell would, and its line under it, the laid item's name in its rarity
   * colour or the empty anvil's words; then the Enchant button in the world panels' button chrome,
   * greyed and taking no press, and the line under it. No diamond count and no price.
   */
  private forgePanel(
    wells: Phaser.GameObjects.Graphics,
  ): Phaser.GameObjects.GameObject[] {
    if (!this.layout) return [];
    const f = forgePanelLayout(this.layout.left);
    this.forgeGrid = f;
    const laid = this.laidItem();
    this.well(wells, f.anvil, laid);
    const held = laid ? this.held(f.anvil, laid) : [];
    const line = (y: number, words: string, color: number) => {
      const text = this.label(f.centreX, y, words, color, 12, 1);
      text.setOrigin(0.5, 0);
      return text;
    };
    // greyed and with no `refused`, the button is never interactive: a press there lands on the
    // panel's ground and does nothing (R7)
    const enchant = drawHudButton(this.scene, wells, {
      rect: { x: f.button.x, y: f.button.y, width: f.button.w, height: f.button.h },
      label: ENCHANT_LABEL,
      enabled: false,
      press: () => {},
      depth: GEAR_OVERLAY_DEPTH + 1,
    });
    const anvilLine = laid
      ? line(f.anvilLineY, laid.name, rarityEdge(this.view(laid)) ?? palette.hudText)
      : line(f.anvilLineY, ANVIL_EMPTY_LINE, palette.hudFaint);
    return [
      ...held,
      anvilLine,
      enchant,
      line(f.coldLineY, FORGE_COLD_LINE, palette.hudFaint),
    ];
  }

  /** The bag item laid on the anvil, if any (FS-3R0CV R13). */
  private laidItem(): ItemState | undefined {
    return this.laid === undefined
      ? undefined
      : this.inventory.find((i) => i.entity_id === this.laid);
  }

  /** The bag's or the stash's own list, in the order its source gave. */
  private listOf(grid: "bag" | "stash"): readonly ItemState[] {
    return grid === "bag" ? this.inventory : (this.stash ?? []);
  }

  /**
   * The list a grid's cells are to show, by position (FS-HRH2J § Change: Sort by type, S11): the bag's
   * or the stash's own list, in S13's order while sorting is on. Worked out as the cells are drawn and
   * kept as {@link drawn}, the one list read by position. `inventory` and `stash` keep their own order.
   */
  private shown(grid: "bag" | "stash"): readonly ItemState[] {
    return shownItems(this.listOf(grid), this.sortByType);
  }

  /** Whether a grid's cells, as last drawn, still show its list in the order {@link shown} gives now. */
  private drawnInOrder(grid: "bag" | "stash"): boolean {
    const now = this.shown(grid);
    const drawn = this.drawn[grid];
    return now.length === drawn.length && now.every((item, i) => item.entity_id === drawn[i].entity_id);
  }

  /**
   * A bag's or the stash's cells with what they hold, the rows past capacity tinted over, a
   * scroll bar when its rows do not all fit, and the status line over it while one is set. The
   * wells, and the bag's key cells after its items (FS-310T5 §B R9–R11), go into `wells`.
   */
  private itemGrid(
    g: ItemGrid,
    items: readonly ItemState[],
    wells: Phaser.GameObjects.Graphics,
    keys: readonly KeyCell[] = [],
  ): Phaser.GameObjects.GameObject[] {
    const out: Phaser.GameObjects.GameObject[] = [];
    for (const cell of g.cells) {
      const item = items[cell.index];
      this.well(wells, cell.rect, item, cell.over);
      // the laid item keeps its bag cell, drawn faint (FS-3R0CV R13), as do the dragged item and one
      // whose destroy is pending (FS-DQ0VV R9, R22)
      if (item) out.push(...this.held(cell.rect, item, this.faintInCell(item)));
      const key = item ? undefined : keys[cell.index - items.length];
      if (key) this.keyIcon(wells, cell.rect, key);
    }
    out.push(...this.gridScrollBar(g));
    if (this.status) out.push(...this.statusLine(g.grid, this.status));
    return out;
  }

  /** A grid's scroll bar beside it, when its rows do not all fit; none otherwise. */
  private gridScrollBar(g: ItemGrid): Phaser.GameObjects.Graphics[] {
    if (g.visibleRows >= g.rows) return [];
    return [
      this.scrollBar(g.grid.x + g.grid.w + SCROLL_BAR_GAP, g.grid.y, g.grid.h, {
        first: g.scroll,
        count: g.visibleRows,
        rows: g.rows,
      }),
    ];
  }

  /**
   * The bag's header row: the word "BAG", or in the plain inventory the tabs' words, Bag and Quest, in the
   * panel's header type (FS-JSMBB R15): the one shown in the bright frame ink and underlined in it, the
   * other faint. The tabs' boxes are kept for a press. The words, and the run they span from the grid's
   * left, which the sort button stands after; the underline goes into `ink`.
   */
  private bagHeader(
    g: GearPanelLayout,
    ink: Phaser.GameObjects.Graphics,
  ): { words: Phaser.GameObjects.Text[]; span: { w: number; h: number } } {
    const tabs = this.tabs.tabs;
    this.tabBoxes = [];
    if (!tabs.length) {
      const word = this.label(g.grid.x, g.bagHeaderY, "BAG", palette.frameBright, 12, 3);
      return { words: [word], span: { w: word.width, h: word.height } };
    }
    const words = tabs.map((t) =>
      this.label(g.grid.x, g.bagHeaderY, t.label, t.active ? palette.frameBright : palette.hudFaint, 12, 3),
    );
    const boxes = inventoryTabBoxes(g, words.map((w) => ({ w: w.width, h: w.height })));
    words.forEach((word, i) => {
      word.setX(boxes[i].x);
      if (!tabs[i].active) return;
      const under = Math.round(g.bagHeaderY + word.height + TAB_UNDERLINE_GAP);
      ink.lineStyle(1, palette.frameBright, 0.9);
      ink.lineBetween(boxes[i].x, under, boxes[i].x + boxes[i].w, under);
    });
    this.tabBoxes = tabs.map((t, i) => ({ tab: t.tab, rect: boxes[i] }));
    const last = boxes[boxes.length - 1];
    return { words, span: { w: last.x + last.w - g.grid.x, h: words[0].height } };
  }

  /** The tab whose word is under (x, y), if the tabs are drawn. */
  private tabAt(x: number, y: number): InventoryTab | undefined {
    return this.tabBoxes.find((t) => inRect(t.rect, x, y))?.tab;
  }

  /**
   * The Quest tab's grid (FS-JSMBB R18, R21): the bag's cells, each quest item carried in one, its icon as a
   * plain item's and a collected item's count "×N" in its corner; no rarity, no standing, no row over
   * capacity. With none carried, the grid says so; a status line, while one is set, stands over it as over
   * the bag. The wells go into `wells`.
   */
  private questGrid(g: ItemGrid, wells: Phaser.GameObjects.Graphics): Phaser.GameObjects.GameObject[] {
    const out: Phaser.GameObjects.GameObject[] = [];
    for (const cell of g.cells) {
      this.well(wells, cell.rect, undefined);
      const quest = this.questCells[cell.index];
      if (quest) out.push(...this.questItem(cell.rect, quest));
    }
    out.push(...this.gridScrollBar(g));
    // a status line stands over the grid as on Bag (a refused gear action's reason), in place of the empty words
    const line = this.status ?? (this.questCells.length ? undefined : QUEST_TAB_EMPTY);
    if (line) out.push(...this.statusLine(g.grid, line));
    return out;
  }

  /** A quest item in its well: its baked plain icon, centred as an item's is, and its stack in the corner (R18). */
  private questItem(r: Rect, cell: QuestTabCell): Phaser.GameObjects.GameObject[] {
    const icon = artSprite(this.scene, this.art, r.x + r.w / 2, r.y + r.h / 2, iconSheet(cell.icon));
    icon.setOrigin(0.5);
    const size = Math.max(icon.frame?.width ?? 0, icon.frame?.height ?? 0) || 1;
    icon.setScale((Math.min(r.w, r.h) * ICON_FILL) / size);
    if (!cell.stack) return [icon];
    // a stack's count in the well's bottom-right corner, as a letter's enclosure shows one (FS-1GZGD)
    const count = this.scene.add.text(r.x + r.w - STACK_INSET_X, r.y + r.h - STACK_INSET_Y, cell.stack, {
      fontFamily: CANVAS_FONT.body,
      fontSize: "12px",
      color: toCss(palette.hudText),
      stroke: toCss(palette.inkDeep),
      strokeThickness: 3,
    });
    count.setOrigin(1, 1);
    return [icon, count];
  }

  /** A key cell's code-built icon, centred in its well at an item icon's share of it (FS-310T5 §B R10). */
  private keyIcon(wells: Phaser.GameObjects.Graphics, r: Rect, key: KeyCell): void {
    const size = Math.round(Math.min(r.w, r.h) * ICON_FILL);
    drawKeyIcon(wells, key.kind, {
      x: Math.round(r.x + (r.w - size) / 2),
      y: Math.round(r.y + (r.h - size) / 2),
      size,
    });
  }

  /** Whether a held item's cell or slot draws it faint: laid on the anvil, dragged, or pending its destroy. */
  private faintInCell(item: ItemState): boolean {
    const id = item.entity_id;
    return id === this.laid || id === this.drag?.item.entity_id || this.destroying.has(id);
  }

  // ── The trash ────────────────────────────────────────────────────────────

  /**
   * The trash's picture over its well (FS-DQ0VV R3–R4), in every world the inventory shows the bag (the
   * owner, 2026-12-02, in place of R6): the bronze knockout at rest, lit while a dragged item is over it,
   * the well's edge then in the interactable amber. Where the knockout cannot be drawn, its lines in the
   * same inks.
   */
  private drawTrash(): void {
    const r = this.trashShown();
    if (!r) {
      this.dropTrash();
      return;
    }
    const lit = this.drag?.over?.kind === "trash";
    this.trashInk ??= this.scene.add.graphics().setDepth(TRASH_DEPTH).setScrollFactor(0);
    const ink = this.trashInk;
    ink.clear();
    if (lit) {
      ink.lineStyle(1, palette.interactable, 1);
      ink.strokeRoundedRect(r.x, r.y, r.w, r.h, WELL_RADIUS);
    }
    if (this.trashArt?.side !== r.w) {
      this.trashArt?.knockout.destroy();
      this.trashArt = {
        side: r.w,
        knockout: new Knockout({
          scene: this.scene,
          depth: TRASH_DEPTH,
          picture: trashFitted(r.w),
          ink: BRONZE,
          name: "the trash",
          lost: () => this.drawTrash(),
        }),
      };
    }
    const box = { x: r.x, y: r.y, width: r.w, height: r.h };
    if (this.trashArt.knockout.show(box, lit)) return;
    const look = lit ? BRONZE.hover : BRONZE.idle;
    drawTrashLines(ink, r.x + r.w / 2, r.y + r.h / 2, r.w, look.tint, look.alpha);
  }

  /** The trash's box, wherever the inventory shows the bag: not on the Quest tab, which holds nothing to destroy (FS-JSMBB R20). */
  private trashShown(): Rect | undefined {
    return this.inventoryOpen && !this.questShown() ? this.gear?.trash : undefined;
  }

  private dropTrash(): void {
    this.trashArt?.knockout.destroy();
    this.trashArt = undefined;
    this.trashInk?.destroy();
    this.trashInk = undefined;
    this.hideTrashLabel();
  }

  /** "Drag an item here to destroy it." beside the pointer while it rests on the trash with no drag (R5). */
  private updateTrashLabel(): void {
    const r = this.trashShown();
    const over = r !== undefined && !this.drag && inRect(r, this.pointer.x, this.pointer.y);
    this.trashLabel = this.restLabel(this.trashLabel, over, TRASH_LABEL);
  }

  private hideTrashLabel(): void {
    this.trashLabel = this.restLabel(this.trashLabel, false, TRASH_LABEL);
  }

  /**
   * A one-line label beside the pointer in the item tip's chrome, as the trash's and the sort button's
   * are: `held` moved to the pointer, or made, while `show`; taken down otherwise. What now stands.
   */
  private restLabel(held: PurseTip | undefined, show: boolean, words: string): PurseTip | undefined {
    if (!show) {
      held?.container.destroy();
      return undefined;
    }
    const label = held ?? this.buildPurseTip(words);
    const [at] = itemTipRow([label], this.pointer, viewport, this.tipsAvoid?.());
    label.container.setPosition(at.x, at.y);
    return label;
  }

  // ── The sort button ──────────────────────────────────────────────────────

  /**
   * Whether the pointer is on the sort button and it answers (FS-HRH2J § Change: Sort by type, S8): not
   * while the destroy confirm stands over the overlay, and not during a drag.
   */
  private overSort(): boolean {
    const r = this.sortBox;
    return r !== undefined && !this.inert && !this.drag && inRect(r, this.pointer.x, this.pointer.y);
  }

  /**
   * The sort button in its box (S3–S4), wherever the inventory shows the bag: the bronze knockout at
   * rest while sorting is off, lit under the pointer, and while sorting is on lit with its box outlined
   * in the interactable amber. Where the knockout cannot be drawn, its lines in the same inks.
   */
  private drawSort(): void {
    const r = this.sortBox;
    if (!r) {
      this.dropSort();
      return;
    }
    const lit = this.sortByType || this.overSort();
    this.sortLit = lit;
    this.sortInk ??= this.scene.add.graphics().setDepth(TRASH_DEPTH).setScrollFactor(0);
    const ink = this.sortInk;
    ink.clear();
    if (this.sortByType) {
      ink.lineStyle(1, palette.interactable, 1);
      ink.strokeRoundedRect(r.x, r.y, r.w, r.h, WELL_RADIUS);
    }
    this.sortArt ??= new Knockout({
      scene: this.scene,
      depth: TRASH_DEPTH,
      picture: SORT_BARS,
      ink: BRONZE,
      name: "the sort button",
      lost: () => this.drawSort(),
    });
    if (this.sortArt.show({ x: r.x, y: r.y, width: r.w, height: r.h }, lit)) return;
    const look = lit ? BRONZE.hover : BRONZE.idle;
    drawSortLines(ink, r.x + r.w / 2, r.y + r.h / 2, look.tint, look.alpha);
  }

  /** The button lit or at rest as the pointer comes onto it or leaves (S4), drawn only on a change. */
  private lightSort(): void {
    if (this.sortBox && (this.sortByType || this.overSort()) !== this.sortLit) this.drawSort();
  }

  private dropSort(): void {
    this.sortArt?.destroy();
    this.sortArt = undefined;
    this.sortInk?.destroy();
    this.sortInk = undefined;
    this.sortBox = undefined;
    this.sortLit = false;
    this.hideSortLabel();
  }

  /** "Sort by type" beside the pointer while it rests on the button and the button answers (S5, S8). */
  private updateSortLabel(): void {
    this.sortLabel = this.restLabel(this.sortLabel, this.overSort(), SORT_LABEL);
  }

  private hideSortLabel(): void {
    this.sortLabel = this.restLabel(this.sortLabel, false, SORT_LABEL);
  }

  /**
   * A left press on the button (S6): sorting turns on or off, both grids are drawn again and the hover
   * is read again from the pointer (S25), then the turn is told for its sound. Under a status line too:
   * it changes what is shown and sends nothing (S9).
   */
  private pressSort(): void {
    const on = !this.sortByType;
    this.setSortByType(on);
    this.onSortPress?.(on);
  }

  // ── The drag ─────────────────────────────────────────────────────────────

  /**
   * Where a left press may start a drag (FS-DQ0VV R7, R12; FS-HRH2J § Change: Double-click and drag,
   * G11, G12): on a bag item, a worn one or, in stash mode, a stash item, with no status line over the
   * bag, the item not pending its destroy. The anvil, an empty cell, an empty slot and a quest item never
   * drag (FS-JSMBB R20).
   */
  private dragFrom(at: Hovered | undefined): { item: ItemState; from: DragSource } | undefined {
    if (!at || at.kind === "anvil" || at.kind === "quest" || this.status) return undefined;
    const item = this.itemOf(at);
    if (!item || this.destroying.has(item.entity_id)) return undefined;
    return { item, from: at.kind === "slot" ? { kind: "slot", slot: at.slot } : { kind: at.kind } };
  }

  /** The item with this id where a drag found it, as it is held there now; none once it has left. */
  private heldAt(from: DragSource, id: string): ItemState | undefined {
    if (from.kind !== "slot") return this.listOf(from.kind).find((i) => i.entity_id === id);
    const worn = this.equipped[from.slot];
    return worn?.entity_id === id ? worn : undefined;
  }

  /**
   * The pressed item starts its drag: a ghost of its icon at the pointer, a bag cell's side whatever
   * its source, its own cell or slot faint (FS-DQ0VV R9; G13).
   */
  private startDrag(pressed: { id: string; from: DragSource }, own: boolean): void {
    this.pressed = undefined;
    // a press whose move became a drag is no first press (G6)
    this.firstPress = undefined;
    const item = this.heldAt(pressed.from, pressed.id);
    const side = this.gear?.cell;
    if (!item || side === undefined) return;
    const { x, y } = this.pointer;
    const ghost = this.icon({ x: x - side / 2, y: y - side / 2, w: side, h: side }, item);
    ghost.setAlpha(GHOST_ALPHA).setDepth(GHOST_DEPTH).setScrollFactor(0);
    this.drag = { item, from: pressed.from, ghost };
    this.redraw();
    this.moveDrag(own);
  }

  /**
   * The ghost to the pointer, and what would take the drop there lit (FS-DQ0VV R4, R9; G18, G25, G27):
   * the trash for a bag item alone, the slot under the pointer, the area's outline.
   */
  private moveDrag(own: boolean): void {
    const drag = this.drag;
    if (!drag) return;
    drag.ghost.setPosition(this.pointer.x, this.pointer.y);
    const was = drag.over;
    const over = this.dropAt(drag, this.pointer.x, this.pointer.y, own);
    if (dropKey(over) === dropKey(was)) return;
    drag.over = over;
    const trash = (at: DropTarget | undefined) => at?.kind === "trash";
    if (trash(over) !== trash(was)) this.drawTrash();
    // on or off the trash alone changes no other light
    if ((trash(over) ? "" : dropKey(over)) !== (trash(was) ? "" : dropKey(was))) this.drawDragLights();
  }

  /**
   * Whether a bag item dropped on a worn slot wears it: in the plain inventory and in stash mode,
   * never in forge mode (G19). The one place that rule is kept, for the lit slots and the drop alike.
   */
  private wearsByDrag(): boolean {
    return !this.forge;
  }

  /** The worn slots that would take a dragged bag item (G17, G19): the ones it fits, where a drop wears. */
  private wearSlots(item: ItemState): EquipmentSlot[] {
    return this.wearsByDrag() ? getValidSlotsForItem(item) : [];
  }

  /**
   * What a drop at (x, y) would land on that takes the dragged item (G16): for a bag item the trash
   * (FS-DQ0VV R10), a slot it fits, or in stash mode anywhere on the stash grid's rectangle (G23); for
   * a worn item or a stash item anywhere on the bag grid's (G22–G24). Anywhere else, nothing: the drop
   * snaps back (G16a, G26, G27). `own` is whether the overlay's own is the top object there
   * ({@link onTop}): under another piece drawn over the overlay no slot and no area takes the drop,
   * that piece being what it lands on (G16a). The trash asks nothing of it, as before (G30).
   */
  private dropAt(drag: { item: ItemState; from: DragSource }, x: number, y: number, own: boolean): DropTarget | undefined {
    const g = this.gear;
    if (!g) return undefined;
    if (drag.from.kind === "bag" && inRect(g.trash, x, y)) return { kind: "trash" };
    if (!own) return undefined;
    const area = (grid: ItemLocation): DropTarget | undefined => {
      const r = this.areaOf(grid);
      return r && inRect(r, x, y) ? { kind: "area", grid } : undefined;
    };
    if (drag.from.kind !== "bag") return area("bag");
    const slot = this.wearSlots(drag.item).find((fits) => inRect(g.slots[fits], x, y));
    return slot ? { kind: "slot", slot } : area("stash");
  }

  /**
   * A grid's area for a drop (G24): its visible rectangle, cells and gaps; none where it is not drawn.
   * The Quest tab's grid is not the bag's: it takes no drop and is never lit as one (FS-JSMBB R20).
   */
  private areaOf(grid: ItemLocation): Rect | undefined {
    if (grid === "bag") return this.questShown() ? undefined : this.gear?.grid;
    return this.stashGrid?.grid;
  }

  /**
   * The drag's lights, the trash's apart: every slot a dragged bag item fits edged in the interactable
   * amber for the whole drag, as the trash's well is when lit, the one under the pointer with the hover
   * ring's fill (G18); and a 1 px outline round the area under the pointer that would take the drop
   * (G25). No drag, nothing.
   */
  private drawDragLights(): void {
    const drag = this.drag;
    const g = this.gear;
    if (!drag || !g) {
      this.dragInk?.destroy();
      this.dragInk = undefined;
      return;
    }
    this.dragInk ??= this.scene.add.graphics().setDepth(TRASH_DEPTH).setScrollFactor(0);
    const ink = this.dragInk;
    ink.clear();
    const edge = (r: Rect) => {
      ink.lineStyle(1, palette.interactable, 1);
      ink.strokeRoundedRect(r.x, r.y, r.w, r.h, WELL_RADIUS);
    };
    const over = drag.over;
    if (drag.from.kind === "bag")
      for (const slot of this.wearSlots(drag.item)) {
        if (over?.kind === "slot" && over.slot === slot) this.hoverFill(ink, g.slots[slot]);
        edge(g.slots[slot]);
      }
    const area = over?.kind === "area" ? this.areaOf(over.grid) : undefined;
    if (area) edge(area);
  }

  /** The drag gone, its ghost with it; the caller redraws the cell if the overlay stays. */
  private dropDrag(): void {
    this.drag?.ghost.destroy();
    this.drag = undefined;
    this.drawDragLights();
  }

  // ── The stats panel ──────────────────────────────────────────────────────

  /** The left panel from the latest state and what is worn, only when what it shows changed. */
  private redrawStats(): void {
    // only while the character panel is open; in stash mode the left panel is the stash's
    // (FS-VPD8Y R35, § Change C9)
    if (!this.layout || !this.character || !this.characterOpen) return;
    const sheet = characterSheet(this.character, this.equipped);
    const shows = JSON.stringify(sheet);
    if (`${this.statsScroll}:${shows}` === this.shownSheet) return;
    this.stats?.destroy();
    const area = statsPanelArea(this.layout.left);
    const rows = this.statsRows(sheet, area);
    const win = rowWindow(
      rows.map((r) => r.h),
      area.h,
      this.statsScroll,
    );
    this.statsScroll = win.first;
    this.statsView = { area, win };
    this.shownSheet = `${this.statsScroll}:${shows}`;

    // only whole rows inside the area are drawn, so nothing passes the panel's foot
    const out: Phaser.GameObjects.GameObject[] = [];
    const ink = this.scene.add.graphics();
    out.push(ink);
    let y = area.y;
    for (const row of rows.slice(win.first, win.first + win.count)) {
      row.draw(y, out, ink);
      y += row.h;
    }
    if (win.count < win.rows)
      out.push(this.scrollBar(area.x + area.w + SCROLL_BAR_GAP, area.y, area.h, win));
    this.stats = this.scene.add.container(0, 0, out);
    this.stats.setDepth(GEAR_OVERLAY_DEPTH + 1).setScrollFactor(0);
  }

  /**
   * Top to bottom: class, name, level and the experience bar (R25–26); health and the class
   * resource, each with a thin bar in its HUD colour (R27); the class card (R28); what worn gear
   * adds (R29); what the passive tree adds and the kickers held (FS-8RZ51 R44). Each row knows
   * its height, so the panel shows the rows that fit and scrolls the rest (edge state "Small
   * window").
   */
  private statsRows(sheet: CharacterSheet, area: Rect): StatsRow[] {
    const { x, w } = area;
    const right = (text: Phaser.GameObjects.Text) => text.setOrigin(1, 0);
    const rows: StatsRow[] = [];
    const row = (h: number, draw: StatsRow["draw"]) => rows.push({ h, draw });

    row(18, (y, out) =>
      out.push(this.label(x, y, sheet.className, palette.frameBright, 12, 3)),
    );
    row(26, (y, out) =>
      out.push(this.label(x, y, sheet.name, palette.hudText, 18, 1)),
    );
    row(18, (y, out) => {
      out.push(
        this.label(x, y, `Level ${sheet.level}`, palette.hudLabel, 12, 1),
      );
      if (sheet.xp.text)
        out.push(
          right(
            this.label(x + w, y + 1, sheet.xp.text, palette.hudFaint, 11, 1),
          ),
        );
    });
    row(XP_BAR_H + 14, (y, _out, ink) =>
      drawXpBar(ink, x, y, w, XP_BAR_H, sheet.xp.fraction),
    );

    for (const r of sheet.resources)
      row(STAT_ROW_H + RESOURCE_BAR_H + 10, (y, out, ink) => {
        out.push(this.label(x, y, r.label, palette.hudLabel, 12, 1));
        out.push(right(this.label(x + w, y, r.text, palette.hudText, 12, 1)));
        const bar = y + STAT_ROW_H;
        ink.fillStyle(palette.hudTrack, 0.9);
        ink.fillRect(x, bar, w, RESOURCE_BAR_H);
        if (r.fill > 0) {
          ink.fillStyle(HUD_BAR_FILL[r.channel], 1);
          ink.fillRect(x, bar, Math.round(w * r.fill), RESOURCE_BAR_H);
        }
      });

    /** A heading under a rule, `lead` px below the row above. */
    const section = (words: string, lead = 0) =>
      row(lead + 30, (y, out, ink) => {
        ink.lineStyle(1, palette.frame, 0.3);
        ink.lineBetween(x, y + lead, x + w, y + lead);
        out.push(
          this.label(x, y + lead + 8, words, palette.frameBright, 12, 3),
        );
      });
    const stat = (label: string, value: string) =>
      row(STAT_ROW_H, (y, out) => {
        out.push(this.label(x, y, label, palette.hudLabel, 12, 1));
        out.push(right(this.label(x + w, y, value, palette.hudText, 12, 1)));
      });
    const line = (words: string, color: number) =>
      row(STAT_ROW_H, (y, out) =>
        out.push(this.label(x, y, words, color, 12, 1)),
      );

    if (sheet.classStats.length) {
      section("CLASS");
      for (const s of sheet.classStats) stat(s.label, s.value);
    }
    section("FROM GEAR", sheet.classStats.length ? 8 : 0);
    for (const s of sheet.gear.stats) stat(s.label, s.value);
    for (const a of sheet.gear.affixes) line(a, palette.hudText);
    if (sheet.gear.note) line(sheet.gear.note, palette.hudFaint);
    // what the passive tree's held ranks add, then each kicker held (FS-8RZ51 R44)
    section("PASSIVES", 8);
    for (const s of sheet.passives.stats) line(s, palette.hudText);
    for (const k of sheet.passives.kickers) line(k, palette.frameBright);
    if (sheet.passives.note) line(sheet.passives.note, palette.hudFaint);
    return rows;
  }

  // ── Input ────────────────────────────────────────────────────────────────

  /** Whether `object`, as Phaser lists one under the pointer, is the overlay's own: a ground or a ×. */
  private owns(object: unknown): boolean {
    return this.grounds.includes(object as never) || this.closes.some((c) => c.zone === object);
  }

  /**
   * Whether another UI piece is the top object under the pointer (Phaser's `over`, top only): the party
   * panel or the controls panel drawn over the overlay, the dialogue card's rows, the menu's blocker,
   * which take the move (FS-TQZ5J § Change: Phase 3, R60). With nothing of the UI scene's there (a press
   * the world began, A1 R25) the move is the overlay's, by its coordinates, as before.
   */
  private underOther(over: readonly unknown[] | undefined): boolean {
    return !!over?.length && !this.owns(over[0]);
  }

  /** Whether the top object under the pointer is the overlay's own: a press or the wheel there is its (R60). */
  private onTop(over: readonly unknown[] | undefined): boolean {
    return !!over?.length && this.owns(over[0]);
  }

  /**
   * The pointer in logical units (Phaser's `pointer.x/y` are backing px, FS-ZAJMH R15): off every
   * panel while another UI piece is over it, so nothing there hovers, lights or answers E.
   */
  private onPointerMove(pointer: Phaser.Input.Pointer, over?: readonly unknown[]): void {
    if (this.inert) return;
    const at = viewport.toLogical(pointer);
    // a press that may drag becomes one past the threshold, the button still down (FS-DQ0VV R7)
    const pressed = this.pressed;
    if (pressed && pointer.isDown === false) this.pressed = undefined;
    else if (pressed && Math.hypot(at.x - pressed.x, at.y - pressed.y) > DRAG_THRESHOLD) {
      this.pointer = at;
      this.startDrag(pressed, this.onTop(over));
    }
    // the drag owns the pointer to its end, over another piece or the world too (R15)
    if (this.drag) {
      this.pointer = at;
      this.moveDrag(this.onTop(over));
      this.updateHover();
      return;
    }
    this.pointer = this.underOther(over) ? { x: -1, y: -1 } : at;
    this.updateHover();
  }

  /**
   * A left-press on a panel's × closes that panel (§ Change C4). A right-press over an item wears
   * or takes it off (R16–17), or in stash mode moves it (FS-VPD8Y R38); a single left-press on an
   * item does nothing (R18), and a second one on the same item within {@link DOUBLE_CLICK_MS} does
   * what the right-press does, on that press (§ Change: Double-click and drag, G1–G3). Only a press
   * on the overlay's own: one under another piece is that piece's.
   *
   * With the link modifiers held, the press is none of those (FS-KBA4Q R1, R5, R6): the left button
   * links the item under it and closes nothing, and any other button does nothing at all, since a
   * browser that reports Control+click as the right button meant a link, not a wear.
   */
  private onPointerDown(pointer: Phaser.Input.Pointer, over?: readonly unknown[]): void {
    // only a plain left press on an item is half of a double-click: any other press here, or under
    // another piece or the confirm, forgets a waiting first one (G6)
    const first = this.firstPress;
    this.firstPress = undefined;
    if (this.inert || !this.onTop(over)) return;
    this.pointer = viewport.toLogical(pointer);
    this.updateHover();
    if (linkModifiersHeld(pointer)) {
      if (isLinkPress(pointer)) this.link();
      return;
    }
    if (pointer.button === 0) {
      const mark = this.closeAt(this.pointer.x, this.pointer.y);
      if (mark) {
        this.wrapper.act(() => this.close(mark.side));
        return;
      }
      // a press on a tab's word shows that tab (FS-JSMBB R15): never an item's press
      const tab = this.tabAt(this.pointer.x, this.pointer.y);
      if (tab) {
        this.showTab(tab);
        return;
      }
      // the sort button's press is its own: never a drag's start (FS-HRH2J § Change: Sort by type, S6)
      if (this.overSort()) {
        this.pressSort();
        return;
      }
      // the second press of a double-click acts as a right press does, at once, and arms no drag; the
      // pair is spent (G3, G5)
      const key = this.pressKey(this.hovered);
      const at = this.now();
      if (key !== undefined && first?.key === key && at - first.at <= DOUBLE_CLICK_MS) {
        this.act();
        return;
      }
      if (key !== undefined) this.firstPress = { key, at };
      // a single left press on an item does nothing, unless it moves on into a drag (FS-DQ0VV R7; G11)
      const source = this.dragFrom(this.hovered);
      if (source) this.pressed = { id: source.item.entity_id, from: source.from, ...this.pointer };
      return;
    }
    if (pointer.button === 2) this.act();
  }

  /**
   * The left button let go: a drag ends, and where it ends decides (FS-DQ0VV R10; FS-HRH2J § Change:
   * Double-click and drag, G16, G28). A bag item over the trash is handed on, asked first (`mayDestroy`,
   * R11); over a slot it fits it is worn, in the slot the equip rule gives, never the one dropped on
   * (G20), a drunk-from-the-bag item too (G21); a worn item over the bag's area is taken off (G22); in
   * stash mode a bag item over the stash's area is stored and a stash item over the bag's taken out
   * (G23). Each is the gesture's own change, on the item as it is held now, and only where the
   * overlay's own is the top object under the release, as Phaser lists it (`over`): a slot or an area
   * another piece covers takes nothing. Anywhere else, on the panels or the
   * world, the drag ends and nothing happens (G16a). A press that never became a drag was a plain left
   * click. Another button's release, a drag or a press on, is not this one's end and does nothing (R15).
   */
  private onPointerUp(pointer: Phaser.Input.Pointer, over?: readonly unknown[]): void {
    if (pointer.button !== 0) return;
    this.pressed = undefined;
    const drag = this.drag;
    if (!drag) return;
    const at = viewport.toLogical(pointer);
    const target = this.dropAt(drag, at.x, at.y, this.onTop(over));
    this.dropDrag();
    this.pointer = at;
    this.redraw();
    const item = target && this.heldAt(drag.from, drag.item.entity_id);
    if (!item) return;
    if (target.kind === "trash") {
      if (!this.mayDestroy || this.mayDestroy(item)) this.onDestroyAsk?.(item);
      return;
    }
    // a wear, a take off or a move by drop is refused where the gesture is (G28)
    if (this.takesNoChange(item)) return;
    if (target.kind === "slot") this.equip(item);
    else if (drag.from.kind === "slot") this.unequip(item, drag.from.slot);
    else this.move(item, target.grid);
  }

  /**
   * The wheel over the bag scrolls its rows (R23), and over the stats panel its rows, a row a
   * step, when they do not all fit (edge state "Small window").
   */
  private onWheel(
    pointer: Phaser.Input.Pointer,
    over: readonly unknown[] | undefined,
    _dx: number,
    dy: number,
  ): void {
    // the wheel over another piece drawn over the overlay is that piece's (R60); none under the confirm
    if (this.inert || !this.onTop(over)) return;
    const step = Math.sign(dy);
    const at = viewport.toLogical(pointer);
    const scrolls = (g: ItemGrid | undefined): g is ItemGrid =>
      g !== undefined && g.visibleRows < g.rows && inRect(g.grid, at.x, at.y);
    /** A grid's first row a step on, kept so its last row stays in view. */
    const stepped = (g: ItemGrid, from: number) =>
      Math.min(Math.max(0, from + step), g.rows - g.visibleRows);
    if (scrolls(this.gear)) {
      // the Quest tab's rows scroll apart from the bag's (FS-JSMBB R18)
      const quest = this.questShown();
      const from = quest ? this.questScroll : this.scroll;
      const next = stepped(this.gear, from);
      if (next === from) return;
      if (quest) this.questScroll = next;
      else this.scroll = next;
      this.redraw();
      return;
    }
    if (scrolls(this.stashGrid)) {
      const next = stepped(this.stashGrid, this.stashScroll);
      if (next === this.stashScroll) return;
      this.stashScroll = next;
      this.redraw();
      return;
    }
    const stats = this.statsView;
    if (
      stats &&
      stats.win.count < stats.win.rows &&
      inRect(stats.area, at.x, at.y)
    ) {
      const { first, count, rows } = stats.win;
      // the last row in view: a step further down stays put
      if (step > 0 && first + count >= rows) return;
      const next = Math.max(0, this.statsScroll + step);
      if (next === this.statsScroll) return;
      this.statsScroll = next;
      this.redrawStats();
    }
  }

  private hitAt(x: number, y: number): Hovered | undefined {
    const g = this.gear;
    if (!g) return undefined;
    for (const { slot } of GEAR_SLOTS)
      if (inRect(g.slots[slot], x, y)) return { kind: "slot", slot };
    const cell = g.cells.find((c) => inRect(c.rect, x, y));
    if (cell) return { kind: this.questShown() ? "quest" : "bag", index: cell.index };
    const stashed = this.stashGrid?.cells.find((c) => inRect(c.rect, x, y));
    if (stashed) return { kind: "stash", index: stashed.index };
    return this.forgeGrid && inRect(this.forgeGrid.anvil, x, y)
      ? { kind: "anvil" }
      : undefined;
  }

  private itemOf(at: Hovered): ItemState | undefined {
    if (at.kind === "slot") return this.equipped[at.slot] ?? undefined;
    if (at.kind === "anvil") return this.laidItem();
    // a quest item is no item: nothing to wear, move, lay, link, drag or destroy (FS-JSMBB R20, ADR-0126)
    if (at.kind === "quest") return undefined;
    // the item the cell drew (S21), as its list holds it now: a state can change an item's standing
    // with no redraw, and what is handed on is the item as it stands
    const id = this.drawn[at.kind][at.index]?.entity_id;
    return id === undefined ? undefined : this.listOf(at.kind).find((i) => i.entity_id === id);
  }

  /**
   * What a left press on `at` is a press on, for the double-click (G2): the item, by id, in its kind of
   * place (a bag cell, a stash cell, a worn slot, the anvil); none on an empty place or on nothing.
   */
  private pressKey(at: Hovered | undefined): string | undefined {
    const item = at && this.itemOf(at);
    return item ? `${at.kind}:${item.entity_id}` : undefined;
  }

  /** The carried key a bag position past the items holds (FS-310T5 §B R11): a key cell takes no action. */
  private keyOf(at: Hovered): KeyCell | undefined {
    return at.kind === "bag" ? this.keys[at.index - this.inventory.length] : undefined;
  }

  private rectOf(at: Hovered): Rect | undefined {
    const g = this.gear;
    if (!g) return undefined;
    if (at.kind === "slot") return g.slots[at.slot];
    if (at.kind === "anvil") return this.forgeGrid?.anvil;
    const cells = at.kind === "stash" ? this.stashGrid?.cells : g.cells;
    return cells?.find((c) => c.index === at.index)?.rect;
  }

  private updateHover(): void {
    if (!this.visible) return;
    this.lightCloses();
    this.lightSort();
    // while a drag is on, nothing hovers: no tip, no ring, no label (FS-DQ0VV R9)
    if (this.drag) {
      this.hidePurseTip();
      this.hideTrashLabel();
      this.hideSortLabel();
      this.hideTip();
      this.hoverRing?.clear();
      this.hovered = undefined;
      return;
    }
    this.updatePurseTip();
    this.updateTrashLabel();
    this.updateSortLabel();
    const now = this.hitAt(this.pointer.x, this.pointer.y);
    if (hoverKey(now) === hoverKey(this.hovered)) {
      this.moveTip();
      return;
    }
    this.hovered = now;
    this.hint?.setText(this.hintFor(now));
    this.hideTip();
    this.hoverRing?.clear();
    if (!now) return;
    const rect = this.rectOf(now);
    if (rect && this.hoverRing) {
      this.hoverFill(this.hoverRing, rect);
      this.hoverRing.lineStyle(1, palette.frameBright, 0.8);
      this.hoverRing.strokeRoundedRect(
        rect.x,
        rect.y,
        rect.w,
        rect.h,
        WELL_RADIUS,
      );
    }
    this.showTips(now);
  }

  /** The hover ring's fill over a well: the place under the pointer, or the slot a drag is over (G18). */
  private hoverFill(ink: Phaser.GameObjects.Graphics, r: Rect): void {
    ink.fillStyle(palette.frame, 0.12);
    ink.fillRoundedRect(r.x, r.y, r.w, r.h, WELL_RADIUS);
  }

  /** Shift pressed or let go since the last frame: the hovered item's tips again, no pointer move needed (R2). */
  private readShift(): void {
    const held = this.shift?.isDown ?? false;
    if (held === this.comparing) return;
    this.comparing = held;
    this.hideTip();
    if (this.hovered) this.showTips(this.hovered);
  }

  /**
   * Wear or take off what the pointer is over, or drink an antidote in the bag (FS-9JV5K §F R24). In stash mode nothing is worn: a worn item still
   * comes off to the bag, a bag item moves to the stash and a stash item to the bag (FS-VPD8Y R38).
   * In forge mode a worn item comes off as well (FS-3R0CV R11) and a bag item is not worn: it is
   * laid on the anvil, or taken back from there or its faint cell (R10, R14–R15).
   */
  private act(): void {
    const at = this.hovered;
    if (!at) return;
    const item = this.itemOf(at);
    if (!item || this.takesNoChange(item)) return;
    if (at.kind === "slot") this.unequip(item, at.slot);
    else if (this.forge) this.pressAnvil(item);
    else if (this.stash) this.move(item, at.kind === "bag" ? "stash" : "bag");
    else if (at.kind === "bag" && this.drinks(item)) this.onDrink?.(item);
    else if (at.kind === "bag") this.equip(item);
  }

  /**
   * Whether no wear, take off, move or lay of `item` is taken now, by a gesture or a drop alike (G7,
   * G28): under a status line or the destroy confirm, or the item pending its destroy (FS-DQ0VV R22).
   */
  private takesNoChange(item: ItemState): boolean {
    return !!this.status || this.inert || this.destroying.has(item.entity_id);
  }

  /**
   * Hands on the item the pointer is over, as it is held here now (FS-KBA4Q R2, R17): a dimmed or
   * pending item like any other, and under a status line too, since a link moves nothing.
   */
  private link(): void {
    // the anvil links nothing (FS-3R0CV R18): its item is linked from its bag cell
    if (this.hovered?.kind === "anvil") return;
    const item = this.hovered && this.itemOf(this.hovered);
    if (item) this.onLink?.(item);
  }

  /** Whether the gesture on this bag item drinks it: an antidote or a draught, where this overlay drinks at all (R24, D6). */
  private drinks(item: ItemState): boolean {
    return this.onDrink !== undefined && drinksFromBag(item);
  }

  /**
   * The hint for what is hovered: the stash's, the forge's, the Quest tab's while it shows and no gear slot
   * is hovered (FS-JSMBB R20), Drink over a bag antidote it drinks, else wear or take off.
   */
  private hintFor(at: Hovered | undefined): string {
    if (this.stash) return STASH_HINT;
    if (this.forge) return FORGE_HINT;
    if (this.questShown() && at?.kind !== "slot") return QUEST_TAB_HINT;
    const item = at?.kind === "bag" ? this.itemOf(at) : undefined;
    return item && this.drinks(item) ? DRINK_HINT : GEAR_HINT;
  }

  /**
   * A press on a bag item or the anvil in forge mode (FS-3R0CV R14–R15): the laid item is taken
   * back; any other is laid in its place, unless it may not be (R12). Nothing is sent (R13).
   */
  private pressAnvil(item: ItemState): void {
    const laid = anvilAfterPress(this.laid, item);
    if (laid !== undefined && this.mayLay && !this.mayLay(item)) return;
    this.laid = laid;
    this.redraw();
  }

  /** To the end of the other side (FS-VPD8Y R41), unless the move is not allowed (R39). */
  private move(item: ItemState, to: ItemLocation): void {
    if (!this.stash || (this.mayMove && !this.mayMove(item, to))) return;
    const without = (items: ItemState[]) =>
      items.filter((i) => i.entity_id !== item.entity_id);
    if (to === "stash") {
      this.inventory = without(this.inventory);
      this.stash = [...without(this.stash), item];
    } else {
      this.stash = without(this.stash);
      this.inventory = [...without(this.inventory), item];
    }
    this.redraw();
    this.onMove?.(item, to);
  }

  /**
   * Into the slot the server will choose (FS-4R9M9 R42): a consumable's first empty slot (a
   * flash when all are full), a ring's first empty ring slot or ring 1, else its one slot. What
   * was worn there goes to the end of the bag (R16).
   */
  private equip(item: ItemState): void {
    const slot = equipSlotFor(item, this.equipped);
    if (!slot) {
      if (getItemType(item) === "consumable")
        this.flash("All consumable slots are full");
      return;
    }
    if (this.mayEquip && !this.mayEquip(item, slot)) return;
    const displaced = this.equipped[slot];
    this.inventory = this.inventory.filter(
      (i) => i.entity_id !== item.entity_id,
    );
    if (displaced) this.inventory.push(displaced);
    this.equipped[slot] = item;
    this.redraw();
    this.onEquip?.(item, slot);
  }

  /** To the end of the bag (R17), unless the bag has no room for it (R20). */
  private unequip(item: ItemState, slot: EquipmentSlot): void {
    if (this.mayUnequip && !this.mayUnequip(item)) return;
    this.equipped[slot] = null;
    this.inventory.push(item);
    this.redraw();
    this.onUnequip?.(item, slot);
  }

  // ── The tip and the flash ────────────────────────────────────────────────

  private view(item: ItemState): ItemView {
    return itemView(item, this.characterLevel, this.world);
  }

  /**
   * The hovered item's tip (R15): every line the item views share, for this character. While
   * Shift is held over a bag item, the tip of what is worn in each of its slots follows it,
   * captioned and built from the same view (FS-NV54P R8–14); an empty slot adds none (R10).
   */
  private showTips(at: Hovered): void {
    if (at.kind === "quest") return this.showQuestTip(at.index);
    const item = this.itemOf(at);
    if (!item) return this.showKeyTip(at);
    this.tips = [buildItemTip(this.scene, this.view(item))];
    if (this.comparing && at.kind === "bag")
      for (const slot of compareSlots(item)) {
        const wornItem = this.equipped[slot];
        if (wornItem)
          this.tips.push(
            buildItemTip(this.scene, this.view(wornItem), {
              caption: wornCaption(slot),
            }),
          );
      }
    for (const tip of this.tips)
      tip.container.setDepth(TIP_DEPTH).setScrollFactor(0);
    this.moveTip();
  }

  /** A hovered key cell's tip: R14's three lines in the item tip's ground (FS-310T5 §B R14). */
  private showKeyTip(at: Hovered): void {
    const key = this.keyOf(at);
    if (!key) return;
    this.tips = [buildKeyTip(this.scene, key)];
    this.tips[0].container.setDepth(TIP_DEPTH).setScrollFactor(0);
    this.moveTip();
  }

  /** A hovered quest item's tip, in the bag's item tip style (FS-JSMBB R19); an empty cell shows none. */
  private showQuestTip(index: number): void {
    const cell = this.questCells[index];
    if (!cell) return;
    this.tips = [buildQuestItemTip(this.scene, cell.tip)];
    this.tips[0].container.setDepth(TIP_DEPTH).setScrollFactor(0);
    this.moveTip();
  }

  /** The row beside the cursor, flipped or pushed in where it would leave the screen (FS-NV54P §D). */
  private moveTip(): void {
    if (!this.tips.length) return;
    // the pointer is in logical units, so the screen it stays on is the logical view (FS-ZAJMH R15)
    // and clear of the chat's shown text field, which would show through it
    const at = itemTipRow(this.tips, this.pointer, viewport, this.tipsAvoid?.());
    this.tips.forEach((tip, i) => tip.container.setPosition(at[i].x, at[i].y));
  }

  private hideTip(): void {
    for (const tip of this.tips) tip.container.destroy();
    this.tips = [];
  }

  /** A short refusal beside the cursor, as the equip panel gave one. */
  private flash(words: string): void {
    const pad = 12;
    const text = this.scene.add.text(pad, pad / 2, words, {
      fontFamily: CANVAS_FONT.body,
      fontSize: "12px",
      color: toCss(palette.damageBright),
      letterSpacing: 1,
    });
    const w = text.width + pad * 2;
    const h = text.height + pad;
    const bg = this.scene.add.graphics();
    bg.fillStyle(palette.mapEdge, 0.95);
    bg.fillRoundedRect(0, 0, w, h, WELL_RADIUS);
    bg.lineStyle(1, palette.damageBright, 0.5);
    bg.strokeRoundedRect(0, 0, w, h, WELL_RADIUS);
    const x = Math.min(this.pointer.x + 14, viewport.width - w - 4);
    const y = Math.min(this.pointer.y - 10, viewport.height - h - 4);
    const flash = this.scene.add.container(x, y, [bg, text]);
    flash.setDepth(FLASH_DEPTH).setScrollFactor(0);
    this.scene.time.delayedCall(1500, () => flash.destroy());
  }
}
