/**
 * The destroy confirm on the UI scene (FS-DQ0VV §C R16–R25): the popup that asks before a bag item
 * dropped on the trash is destroyed. The gear slot opens it as its overlay hands an item on
 * (`onDestroyAsk`), with the overlay and the gear's destroy as its target; Keep or Esc closes it with
 * nothing handed on, Destroy closes it and hands the item to the gear's destroy, the one seam the town's
 * REST delete and the run's `destroy_item` hang on (I-DQ0VV-5, I-DQ0VV-6).
 *
 * While it is open it owns the screen: the UI's state reports it (`destroyConfirm`), which every guard
 * that reads the menu slot reads too (`screenOwned`); the overlay stays drawn under it, inert, the item
 * asked about faint (R18–R20). In a run or a field a state that cost the player health closes it as
 * Keep, silently (R24, and the owner's 2026-12-02 call that a field destroys too), as does a state whose
 * bag no longer holds the item, its world leaving or the run's end (Edge States; FS-TQZ5J R58).
 *
 * Phaser-free: the UI scene hands it the drawing (`DestroyConfirm.ts`), so the wiring is tested alone.
 */

import { costHealth, healthIn, type HealthSeen } from "@/scenes/ownHealth";
import type { ItemState } from "@/types/gameState";
import type { CharacterSource } from "./characterSheet";
import type { CarriedState } from "./EquipmentHud";
import type { UiBridge, World } from "./uiBridge";

/** What the drawing is handed: the item asked about, and the confirm's two answers and its hover. */
export interface DestroyConfirmSpec {
  readonly item: ItemState;
  destroy(): void;
  keep(): void;
  /** The pointer came onto a button: `menu_hover`, as every HUD button's. */
  hovered(): void;
}

/** The drawn confirm, as `showDestroyConfirm` returns it. */
export interface DestroyConfirmView {
  /** Back to the view's centre: the logical view changed. */
  relayout(): void;
  destroy(): void;
}

/** The gear overlay as the confirm holds it (R20, R22): inert under it, the item faint. `GearOverlay` is one. */
export interface DestroyOverlay {
  setInert(on: boolean): void;
  markDestroying(id: string): void;
  clearDestroying(id?: string): void;
}

/**
 * What the confirm asks about an item of: the overlay it was dropped from, and the gear's destroy, which
 * sends it (the town's REST delete, the run's `destroy_item`) and clears the item's faint mark when the
 * answer comes. None, and nothing is sent: the item is drawn as before.
 */
export interface DestroyTarget {
  readonly overlay: DestroyOverlay;
  readonly destroy?: (item: ItemState) => void;
}

/** What of the bridge the confirm reports and plays through. */
export type DestroyBridge = Pick<UiBridge, "play" | "reportUi">;

/** The confirm open: the item asked about, its target, and what is drawn. */
interface Asking {
  item: ItemState;
  target: DestroyTarget;
  view: DestroyConfirmView;
}

export class UiDestroyConfirm {
  private asking: Asking | null = null;
  /** The player's health as the last state of this world had it: a fall from it is a hit (R24). */
  private health: HealthSeen | undefined;

  constructor(
    private readonly bridge: DestroyBridge,
    private readonly draw: (spec: DestroyConfirmSpec) => DestroyConfirmView,
  ) {}

  isOpen(): boolean {
    return this.asking !== null;
  }

  /**
   * A bag item dropped on the trash, past its pre-checks (R10, R11): the confirm opens for it, its
   * overlay inert under it and the item faint, with `dialog_open` (R18, R20, R25). One open already
   * stays as it is.
   */
  ask(item: ItemState, target: DestroyTarget): void {
    if (this.asking) return;
    target.overlay.markDestroying(item.entity_id);
    target.overlay.setInert(true);
    const view = this.draw({
      item,
      destroy: () => this.answer(true),
      keep: () => this.answer(false),
      hovered: () => this.bridge.play("menu_hover"),
    });
    this.asking = { item, target, view };
    this.bridge.reportUi({ destroyConfirm: true });
    this.bridge.play("dialog_open");
  }

  /** Esc (R17): Keep, while it is open; whether it took the press. */
  escape(): boolean {
    if (!this.asking) return false;
    this.answer(false);
    return true;
  }

  /**
   * A state the gear heard in `world` (R24; Edge States "Item gone while the confirm is open"): in a run
   * or a field, one that cost the player health closes the confirm as Keep, silently; so does one whose
   * bag no longer holds the item. Its health is kept either way, open or not, to judge the next by.
   */
  heard(world: World, carried: CarriedState | undefined, character: CharacterSource | undefined): void {
    const health = healthIn(character);
    const hit = world !== "hub" && health !== undefined && costHealth(this.health, health);
    if (health) this.health = health;
    const id = this.asking?.item.entity_id;
    const gone = id !== undefined && carried?.inventory !== undefined && !carried.inventory.some((i) => i.entity_id === id);
    if (hit || gone) this.dismiss();
  }

  /** Closed as Keep with no sound (R24): a hit, the item gone, its world leaving or the run's end. */
  dismiss(): void {
    const asking = this.close();
    asking?.target.overlay.clearDestroying(asking.item.entity_id);
  }

  /** Its world left: the next world's first state is no hit. */
  forget(): void {
    this.health = undefined;
  }

  relayout(): void {
    this.asking?.view.relayout();
  }

  /**
   * The player's answer (R21, R22, R25): Destroy hands the item to its gear's destroy, the item left faint
   * until the answer, with `dialog_confirm_heavy`; Keep and Esc draw it as before, with `dialog_cancel`.
   */
  private answer(destroy: boolean): void {
    const asking = this.close();
    if (!asking) return;
    const { item, target } = asking;
    this.bridge.play(destroy ? "dialog_confirm_heavy" : "dialog_cancel");
    if (destroy && target.destroy) target.destroy(item);
    else target.overlay.clearDestroying(item.entity_id);
  }

  /** Takes the confirm down, the overlay answering again; what was open, or none. */
  private close(): Asking | null {
    const asking = this.asking;
    if (!asking) return null;
    this.asking = null;
    asking.view.destroy();
    asking.target.overlay.setInert(false);
    this.bridge.reportUi({ destroyConfirm: false });
    return asking;
  }
}
