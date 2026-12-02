import { ActionType, type EquipPayload } from "@/assets/types/client";
import type { EquipmentSlot, EquipmentState, EquippedItems, ItemState } from "@/types/gameState";
import { BAG_FULL_NOTICE, bagFull } from "./bag";
import type { CharacterSource } from "./characterSheet";
import type { KeyCell } from "./keyCells";

/**
 * The equip HUD every world with a body shares (FS-X2F2H §Requirements 56): the player's
 * inventory and worn gear as the server last reported them, drawn on a {@link HudPanel} (the
 * gear and bag overlay, FS-HRH2J), and the panel's equip and unequip sent as the run has always
 * sent them, applied at once and corrected by the next state. An item taken from a satchel is
 * held in the inventory while its loot is pending, so it does not flicker out before the server
 * confirms it. The bag's capacity is pre-checked here (FS-HRH2J R20–21): an unequip or a pickup
 * into a full bag, pending pickups counted, is not sent and the port says why; the server's
 * refusal stays the gate. Each inventory open also reads the purse line's gold (FS-7TGZ3 R8), though
 * gold cannot change inside a run. The character panel opens and closes on its own (`C`), handed
 * what is worn for its "From gear" and reading no purse (FS-HRH2J § Change: Character and
 * inventory apart). The run scene and the field scene each compose one; neither copies it.
 * Phaser-free: the scene hands it the panel and a port for sends and words.
 */

/** How long, in ms, an item taken but not yet in the server's inventory is held: the run's window. */
export const PENDING_MS = 1000;

/**
 * What the HUD asks of the gear and bag overlay: the inventory (the slots and the bag) and the
 * character panel (the stats), each opened on its own (FS-HRH2J § Change C1).
 */
export interface HudPanel {
  onEquip?: (item: ItemState, slot: EquipmentSlot) => void;
  onUnequip?: (item: ItemState, slot: EquipmentSlot) => void;
  /** Asked before an equip is drawn: false leaves everything where it is and nothing is sent. */
  mayEquip?: (item: ItemState, slot: EquipmentSlot) => boolean;
  /** Asked before an unequip: false leaves the item worn and nothing is sent. */
  mayUnequip?: (item: ItemState) => boolean;
  /** A bag antidote drunk where it lies (FS-9JV5K §F R24); unset, it is worn as any consumable. */
  onDrink?: (item: ItemState) => void;
  /** Whether a screen point lies over an open panel, where a press is the panel's (FS-HRH2J R8). */
  covers(x: number, y: number): boolean;
  /** Opens or closes the inventory. */
  toggle(): void;
  /** Opens or closes the character panel. */
  toggleCharacter(): void;
  /** Closes both. */
  hide(): void;
  /** Whether either is open. */
  isVisible(): boolean;
  isInventoryOpen(): boolean;
  isCharacterOpen(): boolean;
  /** E over the open inventory. */
  handleEquipKey(): void;
  updateInventory(items: ItemState[]): void;
  /** The party's carried keys, drawn as key cells after the items (FS-310T5 §B R9, R11). */
  updateKeys(keys: readonly KeyCell[]): void;
  updateEquipment(equipped: EquippedItems): void;
  setCharacterLevel(level: number | undefined): void;
  /** The player's own state, for the stats panel (FS-HRH2J R24); handed over open or closed. */
  updateCharacter(player: CharacterSource): void;
  /**
   * Draws a bag item whose destroy was pending as before again (FS-DQ0VV R31): it was refused, or a
   * state no longer holds it. The destroy confirm marked it faint as it asked.
   */
  clearDestroying(id: string): void;
}

/** The purse line's reader (FS-7TGZ3): asked once per open of the inventory, let go with its world. */
export interface PurseRefresh {
  refresh(): void | Promise<void>;
  /** Drops a read in flight, so its answer draws nothing on a torn-down scene. */
  forget(): void;
}

/**
 * Messages to the server (the run's equip and unequip), the world's passing notice, and word of
 * each change the player made, once as it is sent: the world plays `item_swap` (FS-AND39 R7).
 */
export interface HudPort {
  send(action: typeof ActionType.Equip | typeof ActionType.Unequip, payload: EquipPayload): void;
  notice(text: string): void;
  gearChanged?(): void;
  /** A bag item drunk by its entity id: the run's `use_item` (FS-9JV5K §F R24). None, nothing is drunk from the bag. */
  drink?(item: string): void;
  /**
   * A bag item destroyed by its entity id: the world's `destroy_item` (FS-DQ0VV R31), in the run and a
   * field (the owner's override of R36). None, nothing is destroyed.
   */
  destroy?(item: string): void;
}

/** What one state says the player carries and wears; any part may be absent. */
export interface CarriedState {
  inventory?: ItemState[];
  equipment?: EquipmentState;
  /**
   * The party's carried keys, in R9's order (FS-310T5 §B): the run hands them each state, an empty
   * list when none is carried; the hub and the fields never do.
   */
  keys?: readonly KeyCell[];
}

/** Ten empty slots. */
export function nothingWorn(): EquippedItems {
  return {
    weapon: null,
    head: null,
    body: null,
    hands: null,
    feet: null,
    ring_1: null,
    ring_2: null,
    consumable_1: null,
    consumable_2: null,
    consumable_3: null,
  };
}

export class EquipmentHud {
  private worn: EquippedItems = nothingWorn();
  private carried: ItemState[] = [];
  /** The party's carried keys: each takes a bag space (FS-310T5 §B R11), as game-service counts it. */
  private keys: readonly KeyCell[] = [];
  /**
   * The destroys sent whose item is still drawn faint, by entity id: each ends on a refusal naming it or
   * a state without it (FS-DQ0VV R31, amended 2026-12-02, review S1).
   */
  private destroying = new Set<string>();

  constructor(
    private readonly panel: HudPanel,
    private readonly port: HudPort,
    private readonly now: () => number = Date.now,
    private readonly purse?: PurseRefresh,
  ) {
    // an equip that swaps is net-zero, so it is never pre-checked (FS-HRH2J R20); what it swaps
    // out goes to the end of the bag (R16)
    panel.onEquip = (item, slot) => {
      port.send(ActionType.Equip, { item_entity_id: item.entity_id });
      port.gearChanged?.();
      const displaced = this.worn[slot];
      this.worn[slot] = item;
      this.carried = this.carried.filter((i) => i.entity_id !== item.entity_id);
      if (displaced) this.carried.push(displaced);
    };
    panel.mayUnequip = () => this.roomForOne();
    panel.onUnequip = (item, slot) => {
      port.send(ActionType.Unequip, { item_entity_id: item.entity_id });
      port.gearChanged?.();
      this.worn[slot] = null;
      this.carried.push(item);
    };
    // nothing moves: the server spends it, and the next state takes it from the bag (FS-9JV5K §D R17)
    const drink = port.drink;
    if (drink) panel.onDrink = (item) => drink(item.entity_id);
  }

  /** The inventory as drawn: the server's, plus items taken and still pending. */
  get inventory(): readonly ItemState[] {
    return this.carried;
  }

  /** The worn gear, on the panel's slots. */
  get equipped(): Readonly<EquippedItems> {
    return this.worn;
  }

  /** Whether the inventory or the character panel is open: the overlay is over the world (§ Change C11). */
  isOpen(): boolean {
    return this.panel.isVisible();
  }

  /** Whether the inventory is open: the scene's window state (FS-WDM0X S8). */
  isInventoryOpen(): boolean {
    return this.panel.isInventoryOpen();
  }

  /** Whether the character panel is open: the scene's window state (FS-WDM0X S8). */
  isCharacterOpen(): boolean {
    return this.panel.isCharacterOpen();
  }

  /** Whether a screen point lies over the open overlay's panels: a press there is never an attack (FS-HRH2J R8). */
  covers(x: number, y: number): boolean {
    return this.panel.isVisible() && this.panel.covers(x, y);
  }

  /**
   * Whether the bag has room for one more item, pending pickups and carried keys counted (FS-HRH2J
   * R20–21, FS-310T5 §B R11); when it has none, the world's notice says so and the caller sends nothing.
   */
  roomForOne(): boolean {
    if (!bagFull(this.carried.length + this.keys.length)) return true;
    this.port.notice(BAG_FULL_NOTICE);
    return false;
  }

  /**
   * Opens or closes the inventory; opening fills it and reads the purse (FS-7TGZ3 R8). Whether it
   * is open now.
   */
  toggle(): boolean {
    this.panel.toggle();
    if (!this.panel.isInventoryOpen()) return false;
    this.panel.updateInventory(this.carried);
    this.panel.updateKeys(this.keys);
    this.panel.updateEquipment(this.worn);
    void this.purse?.refresh();
    return true;
  }

  /**
   * Opens or closes the character panel; opening hands it what is worn, for "From gear", and reads
   * no purse (FS-HRH2J § Change C1, C10). Whether it is open now.
   */
  toggleCharacter(): boolean {
    this.panel.toggleCharacter();
    if (!this.panel.isCharacterOpen()) return false;
    this.panel.updateEquipment(this.worn);
    return true;
  }

  /** Closes both panels; whether either was open. */
  hide(): boolean {
    if (!this.panel.isVisible()) return false;
    this.panel.hide();
    return true;
  }

  /**
   * E, while the inventory is open, equips or unequips what the pointer is over; whether it took
   * E. With only the character panel open E is the world's (FS-HRH2J § Change C7).
   */
  equipKey(): boolean {
    if (!this.panel.isInventoryOpen()) return false;
    this.panel.handleEquipKey();
    return true;
  }

  /** The character's level, for the panel's "Requires level N" marks (FS-BDA7X req 45). */
  setCharacterLevel(level: number | undefined): void {
    this.panel.setCharacterLevel(level);
  }

  /** The player's own state, every state, for the stats panel to draw live while open (FS-HRH2J R30). */
  updateCharacter(player: CharacterSource): void {
    this.panel.updateCharacter(player);
  }

  /** One state's inventory, equipment and keys, whichever it carries. */
  sync(state: CarriedState): void {
    if (state.inventory) this.syncInventory(state.inventory);
    if (state.equipment) this.syncEquipment(state.equipment);
    if (state.keys) this.syncKeys(state.keys);
  }

  /** An item taken from a satchel: held while its loot is pending. */
  taken(item: ItemState): void {
    this.carried.push({ ...item, lootedAt: this.now() });
    if (this.panel.isVisible()) this.panel.updateInventory(this.carried);
  }

  /**
   * The destroy confirm's Destroy on a bag item, already drawn faint (FS-DQ0VV R22, R31): one
   * `destroy_item` asked of the world, and no `item_swap` (it is not a wear, R25). Nothing moves: the
   * item stays faint until a state without it, or a refusal draws it as before. No world to send it,
   * it is drawn as before at once.
   */
  destroy(item: ItemState): void {
    const id = item.entity_id;
    if (!this.port.destroy) return this.panel.clearDestroying(id);
    this.destroying.add(id);
    this.port.destroy(id);
  }

  /**
   * The world's `destroy_item` reply for the item it names (R31, amended 2026-12-02, review S1): a
   * refusal, whatever its reason, draws that item as before with no notice; a success waits for the
   * state without it. A reply for an item with no destroy pending answers nothing, so a lost reply
   * never moves a later one onto the wrong item.
   */
  destroyAnswered(item: string, success: boolean): void {
    if (success || !this.destroying.delete(item)) return;
    this.panel.clearDestroying(item);
  }

  /** Its world is torn down: a purse read still in flight answers nobody (FS-7TGZ3). */
  release(): void {
    this.purse?.forget();
  }

  /** Everything one world drew is let go. */
  reset(): void {
    this.worn = nothingWorn();
    this.carried = [];
    this.keys = [];
    this.destroying.clear();
  }

  /** The keys this state says the party carries: a cell goes on the state its flag clears (FS-310T5 §B R15). */
  private syncKeys(keys: readonly KeyCell[]): void {
    this.keys = keys;
    if (this.panel.isVisible()) this.panel.updateKeys(keys);
  }

  /**
   * The server's inventory is the truth, except for an item taken in the last {@link PENDING_MS}
   * that the server has not reported yet, which is kept until it does or the window runs out.
   */
  private syncInventory(server: ItemState[]): void {
    const now = this.now();
    const fromServer = new Map(server.map((item) => [item.entity_id, item]));
    const next: ItemState[] = [];
    for (const local of this.carried) {
      const confirmed = fromServer.get(local.entity_id);
      if (confirmed) {
        next.push({ ...confirmed, lootedAt: undefined });
        fromServer.delete(local.entity_id);
      } else if (local.lootedAt && now - local.lootedAt < PENDING_MS) {
        next.push(local);
      }
    }
    next.push(...fromServer.values());
    // a destroy's item no longer drawn is gone: its faint mark ends (FS-DQ0VV R31). A take still pending
    // is drawn, so its mark waits for the refusal (Edge States "Destroy pressed on a pending pickup"). A
    // success reply has usually come already (the world replies on the tick that destroys it, before that
    // tick's state); one that comes later answers nothing
    const held = new Set(next.map((item) => item.entity_id));
    for (const id of this.destroying) {
      if (held.has(id)) continue;
      this.destroying.delete(id);
      this.panel.clearDestroying(id);
    }
    this.carried = next;
    if (this.panel.isVisible()) this.panel.updateInventory(this.carried);
  }

  /** The server names armour slots chest/gloves/legs; the panel, body/hands/feet. */
  private syncEquipment(server: EquipmentState): void {
    this.worn = {
      weapon: server.weapon,
      head: server.head,
      body: server.chest,
      hands: server.gloves,
      feet: server.legs,
      ring_1: server.ring_1,
      ring_2: server.ring_2,
      consumable_1: server.consumable_1,
      consumable_2: server.consumable_2,
      consumable_3: server.consumable_3,
    };
    if (this.panel.isVisible()) this.panel.updateEquipment(this.worn);
  }
}
