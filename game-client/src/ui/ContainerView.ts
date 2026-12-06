/**
 * The container view (FS-2325V §D, FS-1D6BX §Requirements 15–17): what an opened container's
 * plunder is taken from. It wears one of three faces by the container's kind: a chest opens into
 * the coffer, a sack into the leather satchel with its lifting flap, a drop pile into the bone
 * heap. The faces are an art swap only; slots, hit-testing and every looting rule are shared.
 *
 * It replaces the presentation of the chest item rows and nothing else. It opens and closes on
 * the scene's old triggers, and taking an item sends exactly the message the item UI sent,
 * under the same optimistic `lootedAt` pending guard (CONTEXT.md "Container view"). A
 * container's held run currency lies before its items, each part a slot taken by a click under
 * the same guard (FS-T60CR §F R29a; `containerCurrency`, `containerCoins`).
 *
 * The rules (pending loots, where icons sit, what a point hits) are Phaser-free and tested
 * without a canvas; `ContainerView` at the bottom is the Phaser side. The icon mapping is in
 * `@/render/art/itemIcons`.
 */

import type Phaser from "phaser";
import { ActionType, type InteractPayload } from "@/assets/types/client";
import { artSprite } from "@/render/art/phaser";
import { iconSheet, itemIcon } from "@/render/art/itemIcons";
import { iconLook, wearLook } from "@/render/art/potionLooks";
import type { ArtLibrary } from "@/render/art/library";
import {
  getItemType,
  type ContainerCurrency,
  type ContainerKind,
  type CurrencyPart,
  type ItemState,
} from "@/types/gameState";
import { itemView } from "@/items/itemView";
import { CANVAS_FONT, palette, rgba, toCss } from "@/utils/canvasPalette";
import { BONE_HEAP_KEY, ensureBoneHeapTexture } from "./boneHeap";
import { COFFER_KEY, ensureCofferTexture } from "./coffer";
import { coinSlot, coinTip } from "./containerCoins";
import {
  currencySlots,
  entryKey,
  isCurrencySlot,
  type CurrencySlot,
  type LootEntry,
} from "./containerCurrency";
import { itemShine } from "./itemShine";
import { buildItemTip, type ItemTip } from "./itemTip";
import {
  BODY_H,
  BODY_W,
  FLAP_H,
  FLAP_HINGE_Y,
  SATCHEL_BODY_KEY,
  SATCHEL_FLAP_KEY,
  ensureSatchelTextures,
} from "./satchel";
import { anchorAt, crispen, type Placement } from "@/render/viewport";

// ── Item detail ───────────────────────────────────────────────────────────

// Which icon an item is drawn with lives in `@/render/art/itemIcons`, Phaser-free and shared
// with the Bazaar page (FS-8EGFA req 32), so both surfaces draw an item alike. What its hover
// tip says lives in `@/items/itemView`, shared with the equipment panel (FS-4R9M9 R59).

/**
 * The icon an item in the satchel is drawn with. The run's world state names no item type, so
 * it is read from the stats, and a ring gets the ring icon (FS-4R9M9 R60).
 */
export function satchelIcon(item: ItemState): string {
  return iconSheet(itemIcon({ ...item, item_type: getItemType(item) }));
}

// ── Faces ─────────────────────────────────────────────────────────────────

/**
 * What the container view looks like for one container kind (FS-1D6BX §Requirements 15): a
 * chest opens into the coffer, a sack into the satchel, a drop pile into the bone heap. The faces
 * are an art swap only (D8): every one shares the satchel's footprint, slots and looting rules.
 */
export type ContainerFace = "coffer" | "satchel" | "bone_heap";

const FACE_OF: Record<ContainerKind, ContainerFace> = {
  chest: "coffer",
  sack: "satchel",
  drop_pile: "bone_heap",
  // a hidden cache is opened as a sack is (FS-0CQS4 §G R40)
  hidden_cache: "satchel",
  // a tomb's personal containers wear their nearest kin's faces: the urn the sack's, as a tomb's
  // sack is drawn as an urn; the sarcophagus the coffer (FS-RSRDG §Change: Tomb loot 2026-12-06 TL9)
  urn: "satchel",
  sarcophagus: "coffer",
};

/** The face a container opens into. Read the kind through `placedKind`; anything else is a coffer (D2). */
export function containerFace(kind: ContainerKind): ContainerFace {
  return FACE_OF[kind] ?? "coffer";
}

/** What sets one face apart from another: its art, and whether any part of it opens. */
export interface FaceLook {
  /** The body texture the icons lie on. */
  body: string;
  /** Whether it opens (the satchel's flap lifts, its icons drop in), or simply appears. */
  animatesOpen: boolean;
}

/** Every face, one row each: the satchel's leather, the coffer's oak, the heap's bones. */
export const FACES: Readonly<Record<ContainerFace, FaceLook>> = {
  satchel: { body: SATCHEL_BODY_KEY, animatesOpen: true },
  coffer: { body: COFFER_KEY, animatesOpen: false },
  bone_heap: { body: BONE_HEAP_KEY, animatesOpen: false },
};

// ── Looting ───────────────────────────────────────────────────────────────

/**
 * The WS message that loots an item from an open coffer. It is the message the chest item UI
 * always sent (FS-2325V §0.2, §D.2): the satchel changes how an item looks, never what taking
 * it says to the server.
 */
export function lootMessage(item: ItemState): {
  action: typeof ActionType.Interact;
  payload: InteractPayload;
} {
  return {
    action: ActionType.Interact,
    payload: { entity_id: item.entity_id },
  };
}

/** How long a loot waits for the server before the item is takeable again, by default. */
export const LOOT_PENDING_MS = 1000;

export type ContentsState = "rummaging" | "empty" | "items";

/**
 * What the open satchel holds, with the optimistic `lootedAt` pending pattern: a taken item
 * cannot be taken again, and stays out of reach for the pending window even while the server
 * still lists it. If the server still has it after the window, it is takeable again (the loot
 * did not land). A container's held currency (FS-T60CR §F R29a) is laid out before the items and
 * taken under the same pattern, each slot by its own key.
 *
 * A pending entry keeps its place in the satchel (`laidOut`) until the server drops it, so the
 * icons do not shuffle under the cursor and a quick second click lands on an empty spot rather
 * than on the neighbour that would have slid into it.
 *
 * Phaser-free, so the looting rules are tested without a canvas. Pending loots outlive a close,
 * as they always have: reopening the coffer within the window does not resurrect the item.
 */
export class ContainerContents {
  private readonly lootedAt = new Map<string, number>();
  private placed: LootEntry[] = [];
  private synced = false;

  constructor(private readonly pendingMs = LOOT_PENDING_MS) {}

  /** Every entry that has a place in the satchel, pending ones included: the currency, then the server's items in order. */
  get laidOut(): readonly LootEntry[] {
    return this.placed;
  }

  /** The items that can be taken: laid out and not pending. */
  get items(): readonly ItemState[] {
    return this.placed.filter(
      (entry): entry is ItemState => !isCurrencySlot(entry) && !this.lootedAt.has(entry.entity_id),
    );
  }

  /** The held currency that can be taken: laid out and not pending. */
  get currency(): readonly CurrencySlot[] {
    return this.placed.filter(
      (entry): entry is CurrencySlot => isCurrencySlot(entry) && !this.lootedAt.has(entry.key),
    );
  }

  get state(): ContentsState {
    if (!this.synced) return "rummaging";
    return this.items.length === 0 && this.currency.length === 0 ? "empty" : "items";
  }

  /**
   * Server contents in: the items, and the slots of the currency the container holds. True when what
   * is shown changed, so the view rebuilds only then.
   */
  sync(items: readonly ItemState[], now: number, currency: readonly CurrencySlot[] = []): boolean {
    const before = this.fingerprint();
    const entries: LootEntry[] = [...currency, ...items];
    for (const entry of entries) this.pending(entryKey(entry), now); // expire elapsed loots
    this.placed = entries.map((entry) => ({ ...entry }));
    const changed = !this.synced || this.fingerprint() !== before;
    this.synced = true;
    return changed;
  }

  /** Takes an item, marking its loot pending. Null when it is not shown or already pending. */
  take(entityId: string, now: number): ItemState | null {
    if (this.pending(entityId, now)) return null;
    const item = this.placed.find(
      (entry): entry is ItemState => !isCurrencySlot(entry) && entry.entity_id === entityId,
    );
    if (!item) return null;
    this.lootedAt.set(entityId, now);
    return item;
  }

  /** Takes a slot of the held currency, marking its take pending. Null when it is not shown or already pending. */
  takeCurrency(key: string, now: number): CurrencySlot | null {
    if (this.pending(key, now)) return null;
    const slot = this.placed.find(
      (entry): entry is CurrencySlot => isCurrencySlot(entry) && entry.key === key,
    );
    if (!slot) return null;
    this.lootedAt.set(key, now);
    return slot;
  }

  /** The F key: take whatever item is first in the satchel. The currency is taken by a click. */
  takeFirst(now: number): ItemState | null {
    const first = this.items[0];
    return first ? this.take(first.entity_id, now) : null;
  }

  /** The takeable entry whose icon is under a panel-local point, if any. */
  at(x: number, y: number): LootEntry | undefined {
    const entry = itemAt(this.placed, x, y);
    return entry && !this.lootedAt.has(entryKey(entry)) ? entry : undefined;
  }

  /** The satchel closed: forget what it showed, keep the pending loots. */
  clear(): void {
    this.placed = [];
    this.synced = false;
  }

  /** Whether a loot is still awaiting the server; forgets it once the window has passed. */
  private pending(key: string, now: number): boolean {
    const at = this.lootedAt.get(key);
    if (at === undefined) return false;
    if (now - at < this.pendingMs) return true;
    this.lootedAt.delete(key);
    return false;
  }

  private fingerprint(): string {
    return this.placed
      .map((entry) => {
        const key = isCurrencySlot(entry) ? `${entry.key}=${entry.gold ?? ""}` : entry.entity_id;
        return this.lootedAt.has(entryKey(entry)) ? `(${key})` : key;
      })
      .join(",");
  }
}

// ── Where icons sit in the satchel ────────────────────────────────────────

/**
 * The part of the satchel body icons may occupy, in panel-local px (origin at the body's
 * centre): below the lip, inside the stitching.
 */
export const SATCHEL_INTERIOR = {
  left: -120,
  right: 120,
  top: -78,
  bottom: 126,
} as const;

const COLUMNS = 4;
const PITCH_X = 60;
const PITCH_Y = 64;
/** Drawn icon size and click target, at full scale. The target is smaller than the icon. */
const ICON_PX = 56;
const HIT_PX = 52;
/** A little per-item scatter, so the bag reads as tipped-in plunder rather than a grid. */
const JITTER_X = 3;
const JITTER_Y = 4;

export interface SatchelLayout {
  /** Icon centres, one per entry, in order. */
  slots: { x: number; y: number }[];
  /** Drawn icon size and click-target size, in px. */
  icon: number;
  hit: number;
  scale: number;
}

/**
 * Where each entry's icon sits, a held currency's as an item's. Full size while the plunder fits
 * (three rows of four); a fuller coffer shrinks every icon evenly rather than overflowing the
 * leather. An entry's scatter comes from its key, so a rebuild never shuffles the bag.
 */
export function satchelLayout(items: readonly LootEntry[]): SatchelLayout {
  const { left, right, top, bottom } = SATCHEL_INTERIOR;
  const rows = Math.max(1, Math.ceil(items.length / COLUMNS));
  const fullHeight = (rows - 1) * PITCH_Y + HIT_PX + 2 * JITTER_Y;
  const scale = Math.min(1, (bottom - top) / fullHeight);
  const midX = (left + right) / 2;
  const midY = (top + bottom) / 2;

  const slots = items.map((item, i) => {
    const col = i % COLUMNS;
    const row = Math.floor(i / COLUMNS);
    const [jx, jy] = scatter(entryKey(item));
    return {
      x: midX + ((col - (COLUMNS - 1) / 2) * PITCH_X + jx * JITTER_X) * scale,
      y: midY + ((row - (rows - 1) / 2) * PITCH_Y + jy * JITTER_Y) * scale,
    };
  });
  return { slots, icon: ICON_PX * scale, hit: HIT_PX * scale, scale };
}

/** The entry whose icon is under a panel-local point, if any. */
export function itemAt<T extends LootEntry>(
  items: readonly T[],
  x: number,
  y: number,
): T | undefined {
  const { slots, hit } = satchelLayout(items);
  const index = slots.findIndex(
    (s) => Math.abs(x - s.x) <= hit / 2 && Math.abs(y - s.y) <= hit / 2,
  );
  return index === -1 ? undefined : items[index];
}

/** Two stable values in [-1, 1] from a string (FNV-1a). */
function scatter(key: string): [number, number] {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++)
    h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  const unit = (bits: number) => ((bits & 0xff) / 255) * 2 - 1;
  return [unit(h >>> 8), unit(h >>> 16)];
}

// ── The view ──────────────────────────────────────────────────────────────

/**
 * A window of the UI scene (FS-TQZ5J § Change: Phase 3, R62): in the windows' band (1100–1800), over
 * the HUD (1000) and the party frames (999), under the gear overlay (1100, whose objects are made at
 * each of its opens, after the view's, and Phaser draws equal depths in the order added), the party
 * panel (1110), tooltips and popups (2000).
 */
export const CONTAINER_VIEW_DEPTH = 1100;

/** Where a new icon goes in the root: over the body and the glow layer, under the glints and flap. */
const ICON_INDEX = 2;
/** The composite (lifted flap to hint) is taller above the body's centre than below it. */
const CENTRE_DROP = 16;
/** The view stands at the screen's centre, a little low (FS-ZAJMH R12). */
const VIEW_PLACE: Placement = { anchor: "centre", dx: 0, dy: CENTRE_DROP };
const FLAP_OPEN = -0.42;
/** The view's band, panel-local: from the lifted flap's top to under the hint (`onPanel`, the ground). */
const PANEL_TOP = FLAP_HINGE_Y + FLAP_H * FLAP_OPEN;
const PANEL_BOTTOM = BODY_H / 2 + 24;
const STAGGER_MS = 55;
/** When the first icon starts to drop, measured from open: while the flap is still rising. */
const ICONS_AFTER_MS = 420;

export interface ContainerViewOptions {
  /** An icon was clicked (or F pressed) and its loot is now pending: tell the server. */
  onLoot(item: ItemState): void;
  /**
   * A held currency's slot was clicked and its take is now pending (FS-T60CR §F R29a): tell the
   * server. The bag is never asked: currency takes no slot.
   */
  onTakeCurrency?(entityId: string, part: CurrencyPart): void;
  /** Wall-clock ms for the pending window. The scene's inventory uses `Date.now` too. */
  now?: () => number;
  /** The player's level, to mark "Requires level N" when above it (FS-BDA7X req 45). */
  characterLevel?: () => number | undefined;
  /**
   * Asked before a take (FS-HRH2J R21): false leaves the item where it lies, takeable, and
   * nothing is sent; the caller says why. Absent, every take is allowed.
   */
  mayTake?: () => boolean;
  /**
   * The view opened for a container, with its kind (FS-AND39 R5): once per open, never when the
   * container it is already open for is shown again. Every open is the player's own, so its sound
   * goes here.
   */
  onOpen?(kind: ContainerKind): void;
}

interface Icon {
  /** An item's sprite, or a held currency's slot (`coinSlot`). */
  sprite: Phaser.GameObjects.Sprite | Phaser.GameObjects.Container;
  /** Resting scale; hover draws the icon a touch larger. */
  base: number;
  /** A currency slot's side as drawn, so a fuller coffer scales it as it does an item's icon. */
  drawn?: number;
  /** A gold slot's amount as drawn: another is drawn afresh. */
  gold?: number;
}

/**
 * The container view's panel, in whichever face the open container wears. The scene says when a
 * container opens (and its kind) and closes, and hands it the contents; the view owns everything drawn, the hover, and the click. Pointer input is
 * hit-tested by hand in screen space, as the item rows were. On the UI scene it stands an interactive
 * ground over its panel, a child of its root, so Phaser stops a press there at the UI scene and the
 * ground pops, moves and hides with the view; the UI scene hands it a press only on that ground
 * (`owns`, FS-TQZ5J § Change: Phase 3, R59, R60).
 */
export class ContainerView {
  private readonly root: Phaser.GameObjects.Container;
  private readonly body: Phaser.GameObjects.Image;
  /** Under every icon, so a glow's soft tail never lies over a neighbour (FS-QE2QW R11). */
  private readonly glows: Phaser.GameObjects.Container;
  /** Over every icon and under the flap: where a Fabled icon's glints go (FS-QE2QW R11). */
  private readonly glints: Phaser.GameObjects.Container;
  private readonly flap: Phaser.GameObjects.Image;
  private readonly status: Phaser.GameObjects.Text;
  /** Over its panel (`onPanel`'s band), drawing nothing: a press there is the UI scene's (R59). */
  private readonly ground: Phaser.GameObjects.Zone;
  /** The hovered item's tip, built for that item and destroyed when the hover ends. */
  private tip?: ItemTip;
  private readonly now: () => number;
  private icons = new Map<string, Icon>();
  private openFor?: string;
  /** The face of the open container, or of the last one opened while closing. */
  private face: ContainerFace = "satchel";
  private iconsFrom = 0;
  private hovered?: string;
  private pointer = { x: -1, y: -1 };

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly art: ArtLibrary,
    private readonly options: ContainerViewOptions,
    private readonly contents = new ContainerContents(),
  ) {
    this.now = options.now ?? Date.now;
    ensureSatchelTextures(scene);
    ensureCofferTexture(scene);
    ensureBoneHeapTexture(scene);

    this.body = scene.add.image(0, 0, SATCHEL_BODY_KEY);
    this.glows = scene.add.container(0, 0);
    this.glints = scene.add.container(0, 0);
    this.flap = scene.add
      .image(0, FLAP_HINGE_Y, SATCHEL_FLAP_KEY)
      .setOrigin(0.5, 0);
    this.status = scene.add
      .text(0, (SATCHEL_INTERIOR.top + SATCHEL_INTERIOR.bottom) / 2, "", {
        fontFamily: CANVAS_FONT.body,
        fontSize: "15px",
        color: toCss(palette.hudText),
      })
      .setOrigin(0.5)
      .setShadow(0, 1, rgba(palette.inkDeep, 0.9), 3);
    const hint = scene.add
      .text(0, BODY_H / 2 + 6, "Click or F: take  //  Q: close", {
        fontFamily: CANVAS_FONT.body,
        fontSize: "12px",
        color: toCss(palette.hudFaint),
      })
      .setOrigin(0.5, 0)
      .setShadow(0, 1, rgba(palette.inkDeep, 0.9), 2);

    // last in the root, after what is drawn: it renders nothing, and only its hit test counts
    this.ground = scene.add
      .zone(-BODY_W / 2, PANEL_TOP, BODY_W, PANEL_BOTTOM - PANEL_TOP)
      .setOrigin(0, 0)
      .setInteractive();
    this.root = scene.add.container(0, 0, [
      this.body,
      this.glows,
      this.glints,
      this.flap,
      this.status,
      hint,
      this.ground,
    ]);
    this.root
      .setDepth(CONTAINER_VIEW_DEPTH)
      .setScrollFactor(0)
      .setVisible(false);
  }

  get isOpen(): boolean {
    return this.openFor !== undefined;
  }

  /** Whether `object`, as Phaser lists one under the pointer, is the view's own ground (R60). */
  owns(object: unknown): boolean {
    return object !== undefined && object === this.ground;
  }

  /** Its world has left (R50): its tweens stopped, everything it drew let go. */
  destroy(): void {
    this.openFor = undefined;
    this.reset();
    this.root.destroy();
  }

  /** The container the view is open for, if it is open. */
  get entityId(): string | undefined {
    return this.openFor;
  }

  /** The logical view changed: an open view goes back to the centre, its contents untouched (FS-ZAJMH R13). */
  relayout(): void {
    if (this.isOpen) this.place();
  }

  private place(): void {
    const at = anchorAt(VIEW_PLACE);
    this.root.setPosition(at.x, at.y);
    crispen([this.root]);
  }

  /**
   * Pops in wearing the face for the container's kind (FS-1D6BX §Requirements 15). The satchel
   * then lifts its flap and its icons drop in as the contents arrive (§D.1); the coffer and the
   * bone heap open nothing, and their icons are simply there.
   */
  open(entityId: string, kind: ContainerKind): void {
    const shownAgain = this.openFor === entityId;
    this.reset();
    this.openFor = entityId;
    // its ground takes presses again, as the view pops in (FS-TQZ5J § Change: Phase 3, R59)
    this.ground.setInteractive();
    this.face = containerFace(kind);
    const lifts = this.lifts;
    this.place();
    this.root.setVisible(true).setAlpha(0).setScale(0.85);
    this.body.setTexture(FACES[this.face].body);
    this.flap.setVisible(lifts).setScale(1).clearTint();
    this.iconsFrom = this.scene.time.now + (lifts ? ICONS_AFTER_MS : 0);
    this.showStatus();
    if (!shownAgain) this.options.onOpen?.(kind);

    this.scene.tweens.add({
      targets: this.root,
      alpha: 1,
      scale: 1,
      duration: 200,
      ease: "Back.Out",
    });
    if (!lifts) return;
    this.scene.tweens.add({
      targets: this.flap,
      scaleY: FLAP_OPEN,
      delay: 170,
      duration: 420,
      ease: "Cubic.Out",
      onUpdate: () => this.shadeFlap(),
    });
  }

  /**
   * Reverses the open: the satchel's flap drops, and the view fades (§D.1). Its ground takes no press
   * from the moment it starts to close, though the root stays visible through the fade, so a press
   * there goes where it did before the view moved into the UI scene: the world's (FS-TQZ5J § Change:
   * Phase 3, R59).
   */
  close(): void {
    if (!this.isOpen) return;
    this.openFor = undefined;
    this.ground.disableInteractive();
    this.contents.clear();
    this.unhover();
    this.scene.tweens.killTweensOf([this.root, this.flap]);
    if (this.lifts)
      this.scene.tweens.add({
        targets: this.flap,
        scaleY: 1,
        duration: 200,
        ease: "Quad.In",
        onUpdate: () => this.shadeFlap(),
      });
    this.scene.tweens.add({
      targets: this.root,
      alpha: 0,
      scale: 0.9,
      delay: this.lifts ? 160 : 0,
      duration: 160,
      onComplete: () => this.reset(),
    });
  }

  /**
   * Closed at once, nothing animated: the scene is ending (FieldPiles.release on a stop or a game
   * destroy). Its tween manager has let every tween go already, and one added now would play on
   * this view, and fire its reset, in the scene's next visit.
   */
  closeNow(): void {
    this.openFor = undefined;
    this.clearView();
  }

  /**
   * The open coffer's contents from the server, and the currency it still holds (FS-T60CR §F
   * R29a). Rebuilds only when what is shown changes.
   */
  setItems(items: readonly ItemState[], currency?: ContainerCurrency): void {
    if (!this.isOpen) return;
    const coins = currencySlots(currency, this.openFor ?? "");
    if (this.contents.sync(items, this.now(), coins)) this.reconcile();
  }

  /** The F key: loot the first item, as it always has. */
  lootFirst(): void {
    if (!this.isOpen || this.contents.items.length === 0 || !this.mayTake())
      return;
    this.looted(this.contents.takeFirst(this.now()));
  }

  pointerMove(x: number, y: number): void {
    this.pointer = { x, y };
    this.updateHover();
  }

  /**
   * A click in screen space. True when it landed on the view, so the scene does not also
   * treat it as an attack. Only a primary click on an icon loots.
   */
  pointerDown(x: number, y: number, primary: boolean): boolean {
    if (!this.isOpen) return false;
    const p = this.toLocal(x, y);
    if (!onPanel(p.x, p.y)) return false;
    if (!primary) return true;
    const entry = this.shownAt(p.x, p.y);
    if (entry && isCurrencySlot(entry))
      this.tookCurrency(this.contents.takeCurrency(entry.key, this.now()));
    else if (entry && this.mayTake())
      this.looted(this.contents.take(entry.entity_id, this.now()));
    return true;
  }

  /** Whether the open face opens (its row in {@link FACES}): today only the satchel. */
  private get lifts(): boolean {
    return FACES[this.face].animatesOpen;
  }

  private mayTake(): boolean {
    return this.options.mayTake?.() ?? true;
  }

  /** The takeable entry under a panel-local point, once its icon has dropped into view. */
  private shownAt(x: number, y: number): LootEntry | undefined {
    const entry = this.contents.at(x, y);
    const icon = entry && this.icons.get(entryKey(entry));
    return icon && icon.sprite.alpha >= 0.5 ? entry : undefined;
  }

  private looted(item: ItemState | null): void {
    if (!item) return; // not shown, or its loot is still pending: ignored, as before
    this.reconcile();
    this.options.onLoot(item);
  }

  private tookCurrency(slot: CurrencySlot | null): void {
    if (!slot || !this.openFor) return; // its take is still pending: ignored, as an item's
    this.reconcile();
    this.options.onTakeCurrency?.(this.openFor, slot.part);
  }

  /**
   * Brings the drawn icons in line with the contents: new ones drop in, taken or gone ones lift
   * out, the rest slide to their slots. A pending item keeps its slot, undrawn.
   */
  private reconcile(): void {
    this.unhover();
    const layout = satchelLayout(this.contents.laidOut);
    const keep = new Set(
      [...this.contents.currency, ...this.contents.items].map(entryKey),
    );

    for (const [id, icon] of this.icons)
      if (!keep.has(id)) {
        this.icons.delete(id);
        this.liftOut(icon.sprite);
      }

    let fresh = 0;
    this.contents.laidOut.forEach((entry, i) => {
      const key = entryKey(entry);
      if (!keep.has(key)) return;
      const slot = layout.slots[i];
      let known = this.icons.get(key);
      if (known && isCurrencySlot(entry) && known.gold !== entry.gold) {
        known.sprite.destroy(); // its amount is drawn in it: drawn afresh below
        this.icons.delete(key);
        known = undefined;
      }
      if (known) {
        known.base = isCurrencySlot(entry)
          ? layout.icon / (known.drawn ?? layout.icon)
          : this.baseScale(known.sprite as Phaser.GameObjects.Sprite, layout.icon) *
            iconLook(entry).scale;
        this.scene.tweens.killTweensOf(known.sprite);
        known.sprite.setAlpha(1).setScale(known.base);
        this.scene.tweens.add({
          targets: known.sprite,
          x: slot.x,
          y: slot.y,
          duration: 140,
          ease: "Quad.Out",
        });
        return;
      }
      if (isCurrencySlot(entry)) {
        const coin = coinSlot(this.scene, entry, layout.icon).setPosition(slot.x, slot.y);
        this.root.addAt(coin, ICON_INDEX);
        this.icons.set(key, { sprite: coin, base: 1, drawn: layout.icon, gold: entry.gold });
        if (this.lifts) this.dropIn(coin, slot.y, fresh++);
        return;
      }
      const item = entry;
      const sprite = artSprite(
        this.scene,
        this.art,
        slot.x,
        slot.y,
        satchelIcon(item),
      );
      sprite.setOrigin(0.5);
      // a sized potion in its tint and scale (FS-P9G8R S18); anything else as baked
      const base = wearLook(sprite, iconLook(item), this.baseScale(sprite, layout.icon));
      this.root.addAt(sprite, ICON_INDEX);
      const shine = itemShine(
        this.scene,
        this.art,
        itemView(item, this.options.characterLevel?.()),
        { x: slot.x, y: slot.y, side: layout.icon },
      );
      if (shine) {
        this.glows.add(shine.glow);
        const glints = shine.bind(sprite);
        if (glints) this.glints.add(glints);
      }
      this.icons.set(item.entity_id, { sprite, base });
      if (!this.lifts) return; // nothing opened: the plunder is just there
      this.dropIn(sprite, slot.y, fresh++);
    });

    this.showStatus();
    this.updateHover();
  }

  /** An icon drops into the opened satchel, the `nth` fresh one of this rebuild. */
  private dropIn(
    icon: Phaser.GameObjects.Sprite | Phaser.GameObjects.Container,
    y: number,
    nth: number,
  ): void {
    icon.setAlpha(0).setY(y - 16);
    this.scene.tweens.add({
      targets: icon,
      alpha: 1,
      y,
      delay: Math.max(0, this.iconsFrom - this.scene.time.now) + nth * STAGGER_MS,
      duration: 240,
      ease: "Quad.Out",
      onComplete: () => this.updateHover(), // it may have landed under the cursor
    });
  }

  private liftOut(sprite: Phaser.GameObjects.Sprite | Phaser.GameObjects.Container): void {
    this.scene.tweens.killTweensOf(sprite);
    this.scene.tweens.add({
      targets: sprite,
      alpha: 0,
      y: sprite.y - 18,
      duration: 160,
      ease: "Quad.Out",
      onComplete: () => sprite.destroy(),
    });
  }

  private baseScale(sprite: Phaser.GameObjects.Sprite, size: number): number {
    return size / Math.max(sprite.frame.width, sprite.frame.height);
  }

  private updateHover(): void {
    if (!this.isOpen) return this.unhover();
    const p = this.toLocal(this.pointer.x, this.pointer.y);
    const entry = this.shownAt(p.x, p.y);
    const key = entry && entryKey(entry);
    if (key === this.hovered) return;
    this.unhover();
    const icon = key && this.icons.get(key);
    if (!entry || !key || !icon) return;
    this.hovered = key;
    icon.sprite.setScale(icon.base * 1.1);
    const reach = icon.sprite.displayHeight / 2 + 6;
    this.showTip(
      entry,
      icon.sprite.x,
      icon.sprite.y - reach,
      icon.sprite.y + reach,
    );
  }

  private unhover(): void {
    const icon = this.hovered && this.icons.get(this.hovered);
    if (icon) icon.sprite.setScale(icon.base);
    this.hovered = undefined;
    this.tip?.container.destroy();
    this.tip = undefined;
  }

  /**
   * The hovered item's tip above its icon, or below it where it would not fit (§D.3): every line the item views share (FS-4R9M9
   * R59), its requirement marked when above the player's level (FS-BDA7X req 45). A held currency's names it (FS-T60CR R29a).
   */
  private showTip(
    entry: LootEntry,
    x: number,
    above: number,
    below: number,
  ): void {
    this.tip?.container.destroy();
    const tip = isCurrencySlot(entry)
      ? coinTip(this.scene, entry)
      : buildItemTip(this.scene, itemView(entry, this.options.characterLevel?.()));
    const half = BODY_W / 2;
    // Above the icon, unless a long tip (a unique's effect and lore) would leave the screen.
    const screenTop = this.root.y + (above - tip.height) * this.root.scaleY;
    tip.container.setPosition(
      Math.round(
        Math.min(Math.max(x - tip.width / 2, -half), half - tip.width),
      ),
      Math.round(screenTop >= 4 ? above - tip.height : below),
    );
    this.root.add(tip.container);
    this.tip = tip;
  }

  private showStatus(): void {
    const state = this.contents.state;
    this.status.setText(state === "empty" ? "(Picked clean)" : "Rummaging...");
    this.status.setVisible(state !== "items");
  }

  /** The lifted flap shows its unlit underside. */
  private shadeFlap(): void {
    if (this.flap.scaleY < 0) this.flap.setTint(palette.satchelUnderside);
    else this.flap.clearTint();
  }

  /** Hidden and empty, whether it closed or is about to reopen. */
  private reset(): void {
    this.scene.tweens.killTweensOf([this.root, this.flap]);
    for (const icon of this.icons.values())
      this.scene.tweens.killTweensOf(icon.sprite);
    this.clearView();
  }

  /** Hidden and empty, its tweens already gone. */
  private clearView(): void {
    for (const icon of this.icons.values()) icon.sprite.destroy();
    this.icons.clear();
    this.unhover();
    this.contents.clear();
    this.root.setVisible(false);
  }

  private toLocal(x: number, y: number): { x: number; y: number } {
    return {
      x: (x - this.root.x) / this.root.scaleX,
      y: (y - this.root.y) / this.root.scaleY,
    };
  }
}

/**
 * Whether a panel-local point is on the view: the body, the hint, or the band the satchel's lifted
 * flap covers. Every face claims the same band, so hit-testing is the satchel's untouched (D8).
 */
function onPanel(x: number, y: number): boolean {
  return Math.abs(x) <= BODY_W / 2 && y >= PANEL_TOP && y <= PANEL_BOTTOM;
}
