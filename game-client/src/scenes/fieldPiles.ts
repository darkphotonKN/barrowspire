import { ActionType, type InteractPayload } from "@/assets/types/client";
import {
  holdsPlunder,
  isPersonal,
  placedKind,
  type ContainerKind,
  type ContainerState,
  type ItemState,
  type PersonalKind,
} from "@/types/gameState";
import type { Point } from "@/render/iso";
import { pileAlpha, reservedForOther } from "@/render/world/dropPile";
import { lootMessage } from "@/ui/ContainerView";
import { lootRefusalCopy } from "./fieldRefusals";
import { ViewBaseline } from "./viewMove";

/**
 * A field's drop piles (FS-X2F2H §Requirements 56, 59): drawn as a run's, taken from through the
 * run's satchel ({@link PileSatchel}, the run's ContainerView), never a copy of either. A pile held
 * for someone else's kill (`reserved_for` not me) is drawn faint and its pickup is not offered:
 * reaching for it gets the `loot_reserved` words instead (R33, R60). A Forest clearing chest
 * (FS-3QHQZ §Requirements 19) is drawn and opened as a run's coffer, through the same satchel: its
 * frame follows `is_open` on every state, never a remembered open, so a chest that restocks draws
 * closed and opens again; it is never reserved. A chest's satchel opens on the state that has it
 * open after the player reached for it, never on the key press, so an open the server refuses
 * leaves nothing open and empty. A sack (FS-1D6BX §Requirements 13, D5) is a chest in all of this
 * but its look: drawn as a sack, and reached, opened, restocked and never reserved as a chest is.
 * A kind this client does not know is a chest (D2). A tomb's burial urn or open sarcophagus is a
 * personal container (FS-RSRDG §Change: Tomb loot 2026-12-06 TL9): drawn as itself, opened as a chest
 * is, but the server answers the open with my own copy of it, a new entity on the same container id,
 * sent to me alone in the shut one's place, so a reach follows the container id and waits longer
 * ({@link PERSONAL_OPEN_WINDOW_MS}); drawn dimmed while spent (open with nothing in it), when a reach
 * still asks the server, whose lockout store alone says whether it opens again; and a refused open
 * (`loot_spent`) gives up the reach and closes a view it opened on that container, whichever of the
 * refusal and the empty copy arrives first. Phaser-free: the scene hands it a stage to draw on, the
 * satchel, a port for words and sends, and a clock.
 */

/** How near, in world px, the player stands to reach a pile or chest: the run's coffer reach. */
export const PILE_REACH = 60;

/**
 * How long, in ms, after reaching for a chest its open is waited for: a chest open by then opens
 * its satchel; one still shut by then was refused (out of the server's reach, or the server's
 * 100 ms interact cooldown), and nothing opens. Within it a shut state never closes the satchel:
 * it may be a restock landing ahead of the player's own open.
 */
export const CHEST_OPEN_WINDOW_MS = 1000;

/**
 * How long, in ms, a personal container's open is waited for: the server claims my loot lockout off
 * its tick, in up to 2 s, before my own copy arrives (FS-RSRDG §Change: Tomb loot 2026-12-06 TL6).
 */
export const PERSONAL_OPEN_WINDOW_MS = 3000;

/** A pile as drawn. */
export interface PileSprite {
  setAlpha(alpha: number): unknown;
  destroy(): void;
}

/** A chest as drawn: the scene shows its closed or open frame; a personal container also whether it is spent. */
export interface ChestSprite {
  show(isOpen: boolean, spent?: boolean): unknown;
  destroy(): void;
}

/** Where piles, chests and sacks are drawn: one heap, chest or sack, at a world point. */
export interface PileStage {
  place(at: Point): PileSprite;
  placeChest(at: Point): ChestSprite;
  /** A sack, drawn and shown closed or open as a chest is. */
  placeSack(at: Point): ChestSprite;
  /** A tomb's personal container of its kind, shown closed or open, and dimmed while spent. */
  placePersonal(at: Point, kind: PersonalKind): ChestSprite;
}

/** What the piles ask of the run's satchel. */
export interface PileSatchel {
  readonly entityId: string | undefined;
  /** Opens for a container, wearing its kind's face (FS-1D6BX §Requirements 15). */
  open(entityId: string, kind: ContainerKind): void;
  close(): void;
  /** Closed at once, nothing animated: the scene is ending. */
  closeNow(): void;
  setItems(items: readonly ItemState[]): void;
}

/** Words on screen, and messages to the server. */
export interface PilesPort {
  notice(text: string): void;
  send(action: typeof ActionType.Interact, payload: InteractPayload): void;
}

/**
 * A chest or a sack: drawn as itself, behaving as a chest. A field lays no hidden cache (FS-0CQS4 §A
 * R1); one sent anyway is drawn as a chest.
 */
type PlacedProp = Exclude<ContainerKind, "drop_pile">;

type Drawn =
  | { kind: "drop_pile"; sprite: PileSprite; pile: ContainerState }
  | { kind: PlacedProp; sprite: ChestSprite; pile: ContainerState };

export class FieldPiles {
  private readonly drawn = new Map<string, Drawn>();
  private me: string | undefined;
  /** The open satchel's chest was seen open since the satchel opened: shut again, it restocked. */
  private chestSeenOpen = false;
  /**
   * A chest reached for, its container id (a personal container's open arrives as my own copy, a new
   * entity on it), and until when its open is waited for ({@link CHEST_OPEN_WINDOW_MS}).
   */
  private reach: { id: string; containerId: string; until: number } | undefined;
  /** Where the player stood as the open satchel opened: a pile's at the press, a chest's on its open state (M2). */
  private readonly baseline = new ViewBaseline();

  constructor(
    private readonly stage: PileStage,
    private readonly satchel: PileSatchel,
    private readonly port: PilesPort,
    private readonly now: () => number = Date.now,
  ) {}

  /**
   * One state's containers are the whole truth: its drop piles holding anything (an emptied pile
   * has nothing to draw or take, as in a run), each as faint as its reservation says, and its
   * chests and sacks, each in the frame its `is_open` says, emptied or not. `me` is this client's
   * member id, what `reserved_for` names; `at` is this state's own `current_player.position`, the
   * baseline of a chest's satchel this state opens (FS-1D6BX M2), and with none the next position
   * {@link follow}ed becomes it (M4).
   */
  sync(containers: readonly ContainerState[], me: string | undefined, at?: Point): void {
    this.me = me;
    const shown = containers.filter((c) => !isPile(c) || c.items.length > 0);
    const present = new Set(shown.map((c) => c.entity_id));

    for (const [id, drawn] of this.drawn) {
      if (present.has(id)) continue;
      drawn.sprite.destroy();
      this.drawn.delete(id);
    }
    for (const container of shown) this.draw(container, me);

    this.followSatchel(at);
  }

  /**
   * The player reaches for the nearest pile or chest within reach: a pile's satchel opens (or
   * closes, if it is the one open), unless the pile is someone else's, which gets the reserved
   * words. A chest is opened as a run opens its coffer, by the run's interact with the chest's id;
   * its satchel opens and fills once a state has it open, and a second press before then tries
   * again. Whether anything was in reach.
   */
  interact(at: Point): boolean {
    const near = this.nearest(at);
    if (!near) return false;
    if (this.heldForOther(near)) {
      this.say("loot_reserved");
      return true;
    }
    if (this.satchel.entityId === near.entity_id) {
      this.shut();
      return true;
    }
    if (!isPile(near)) {
      this.port.send(ActionType.Interact, { entity_id: near.entity_id });
      this.shut();
      const window = isPersonal(placedKind(near)) ? PERSONAL_OPEN_WINDOW_MS : CHEST_OPEN_WINDOW_MS;
      this.reach = { id: near.entity_id, containerId: near.container_id, until: this.now() + window };
      return true;
    }
    this.reach = undefined;
    this.satchel.open(near.entity_id, placedKind(near));
    this.baseline.open(at);
    this.satchel.setItems(near.items);
    return true;
  }

  /**
   * A loot from the open satchel, sent as the run sends it; held back from someone else's pile.
   * Whether it was sent.
   */
  loot(item: ItemState): boolean {
    const open = this.satchel.entityId;
    const pile = open === undefined ? undefined : this.drawn.get(open)?.pile;
    if (pile && this.heldForOther(pile)) {
      this.say("loot_reserved");
      return false;
    }
    const { action, payload } = lootMessage(item);
    this.port.send(action, payload);
    return true;
  }

  /**
   * The server refused a pickup or an open: its words, if it was a reserved pile's or a personal
   * container's. A personal container refused as spent gives up the reach, so its empty copy opens no view.
   */
  refused(reason: string | undefined): void {
    if (reason === "loot_spent") {
      const reached = this.reach?.containerId;
      const open = this.satchel.entityId === undefined ? undefined : this.drawn.get(this.satchel.entityId)?.pile;
      if (reached !== undefined && open?.container_id === reached) this.shut();
      this.reach = undefined;
    }
    this.say(reason);
  }

  /**
   * The player is at `at` in this state, the state's own `current_player.position`: an open
   * satchel closes once they stand more than 4 px from where it opened (FS-1D6BX § Change: The
   * container view closes when its player moves, R26, R29), or once its pile or chest is out of
   * reach; a chest reached for and walked away from is no longer waited for. A reach is judged
   * only by reach and its window, never by the move rule (R31). Before or after that state's
   * {@link sync}, either: a chest's satchel takes its baseline from the `at` its open state synced.
   */
  follow(at: Point): void {
    if (this.satchel.entityId !== undefined && this.baseline.observe(at)) {
      this.shut();
      return;
    }
    const target = this.satchel.entityId ?? this.reach?.id;
    if (target === undefined) return;
    const pile = this.drawn.get(target)?.pile;
    if (!pile || distance(at, pile.position) > PILE_REACH) this.shut();
  }

  /**
   * Everything one visit drew is let go, as the field's scene ends: the satchel closes at once, as
   * the scene's tweens are gone already.
   */
  release(): void {
    for (const drawn of this.drawn.values()) drawn.sprite.destroy();
    this.drawn.clear();
    this.me = undefined;
    this.shut({ now: true });
  }

  /**
   * One container as this state has it: a pile at its reservation's alpha, a chest or sack in its
   * frame. One drawn as another kind before is drawn afresh.
   */
  private draw(container: ContainerState, me: string | undefined): void {
    const at = { x: container.position.x, y: container.position.y };
    const kind = placedKind(container);
    const before = this.drawn.get(container.entity_id);
    const drawn = before?.kind === kind ? before : undefined;
    if (before && !drawn) before.sprite.destroy();
    if (kind === "drop_pile") {
      const sprite = drawn?.kind === "drop_pile" ? drawn.sprite : this.stage.place(at);
      sprite.setAlpha(pileAlpha(container, me));
      this.drawn.set(container.entity_id, { kind, sprite, pile: container });
      return;
    }
    const sprite =
      drawn && drawn.kind !== "drop_pile"
        ? drawn.sprite
        : isPersonal(kind)
          ? this.stage.placePersonal(at, kind)
          : kind === "sack"
            ? this.stage.placeSack(at)
            : this.stage.placeChest(at);
    if (isPersonal(kind)) sprite.show(container.is_open, isSpent(container));
    else sprite.show(container.is_open);
    this.drawn.set(container.entity_id, { kind, sprite, pile: container });
  }

  /**
   * The open satchel in step with the state: a chest reached for opens its satchel on the first
   * state that has it open, or is given up once its window passes; the satchel closes once its
   * pile or chest is gone, its pile is someone else's, or its chest has restocked (seen open since
   * the reach, now shut, and the window passed); otherwise it shows what is in it.
   */
  private followSatchel(at: Point | undefined): void {
    this.followReach(at);
    const open = this.satchel.entityId;
    if (open === undefined) return;
    const shown = this.drawn.get(open)?.pile;
    if (!shown || this.heldForOther(shown)) {
      this.shut();
      return;
    }
    if (isPile(shown)) {
      this.satchel.setItems(shown.items);
      return;
    }
    if (shown.is_open) {
      this.chestSeenOpen = true;
      this.satchel.setItems(shown.items);
    } else if (this.chestSeenOpen && this.reach?.id !== open) {
      this.shut();
    }
  }

  /**
   * The chest reached for: its satchel opened once a state has it open, at that state's `at`; let
   * go once its window passes.
   */
  private followReach(at: Point | undefined): void {
    const reach = this.reach;
    if (!reach) return;
    const chest = this.drawn.get(reach.id)?.pile ?? this.onContainer(reach.containerId);
    if (!chest || this.now() > reach.until) {
      this.reach = undefined;
      return;
    }
    if (chest.is_open && this.satchel.entityId !== chest.entity_id) {
      reach.id = chest.entity_id;
      this.satchel.open(chest.entity_id, placedKind(chest));
      this.chestSeenOpen = false;
      this.baseline.open(at);
    }
  }

  /** The satchel closed (`now`: at once), and nothing reached for or remembered. */
  private shut({ now = false } = {}): void {
    this.reach = undefined;
    this.chestSeenOpen = false;
    if (this.satchel.entityId === undefined) return;
    if (now) this.satchel.closeNow();
    else this.satchel.close();
  }

  /**
   * The nearest pile, chest or sack within {@link PILE_REACH} of `at`, as last synced; none in reach,
   * nothing. The field's E weighs it against its other reachables (`fieldReach.ts`, FS-6J5F3 §A R7).
   */
  nearest(at: Point): ContainerState | undefined {
    let best: ContainerState | undefined;
    let bestDistance = PILE_REACH;
    for (const { pile } of this.drawn.values()) {
      const d = distance(at, pile.position);
      if (d <= bestDistance) {
        best = pile;
        bestDistance = d;
      }
    }
    return best;
  }

  /** The container drawn on the container id given, whatever its entity; none drawn, nothing. */
  private onContainer(containerId: string): ContainerState | undefined {
    for (const { pile } of this.drawn.values()) if (pile.container_id === containerId) return pile;
    return undefined;
  }

  /** A pile held for someone else's kill; a chest or sack never is. */
  private heldForOther(container: ContainerState): boolean {
    return isPile(container) && reservedForOther(container, this.me);
  }

  private say(reason: string | undefined): void {
    const words = lootRefusalCopy(reason);
    if (words) this.port.notice(words);
  }
}

/** A drop pile, which vanishes once emptied; everything else is placed and behaves as a chest. */
function isPile(container: ContainerState): boolean {
  return placedKind(container) === "drop_pile";
}

/** A personal container open with nothing left in it: emptied, or refused, until its lockout ends. */
function isSpent(container: ContainerState): boolean {
  return isPersonal(placedKind(container)) && container.is_open && !holdsPlunder(container);
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
