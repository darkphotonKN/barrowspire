import { describe, expect, it, vi } from "vitest";
import { ActionType } from "@/assets/types/client";
import type { ContainerKind, ContainerState, ItemState } from "@/types/gameState";
import { RESERVED_PILE_ALPHA } from "@/render/world/dropPile";
import { CHEST_OPEN_WINDOW_MS, FieldPiles, PILE_REACH, type PileSatchel, type PileStage } from "./fieldPiles";
import { lootRefusalCopy } from "./fieldRefusals";
import { containerOpenEffect } from "@/audio/gameplaySounds";
import type { ArtLibrary } from "@/render/art/library";
import { ContainerView } from "@/ui/ContainerView";

const ME = "me";
const item = (id: string) => ({ entity_id: id }) as ItemState;

function pile(id: string, x: number, reserved_for?: string, items = [item(`${id}-item`)]): ContainerState {
  return {
    container_id: `c-${id}`,
    entity_id: id,
    kind: "drop_pile",
    position: { x, y: 0 },
    is_open: true,
    items,
    reserved_for,
  };
}

/** The piles with a recording stage, satchel and port; `view`, when given, is the satchel they open instead. */
function piles(view?: PileSatchel) {
  const sprites = new Map<string, { alpha: number; destroyed: boolean; at: { x: number; y: number } }>();
  let placed = 0;
  const stage: PileStage = {
    placeChest: () => {
      throw new Error("replaced below");
    },
    placeSack: () => {
      throw new Error("replaced below");
    },
    placePersonal: () => {
      throw new Error("replaced below");
    },
    place: (at: { x: number; y: number }) => {
      const sprite = { alpha: 1, destroyed: false, at };
      sprites.set(String(placed++), sprite);
      return {
        setAlpha: (a: number) => void (sprite.alpha = a),
        destroy: () => void (sprite.destroyed = true),
        moveTo: (to: { x: number; y: number }) => void (sprite.at = to),
      };
    },
  };
  const chests = new Map<string, { frames: boolean[]; destroyed: boolean; at: { x: number; y: number } }>();
  stage.placeChest = (at: { x: number; y: number }) => {
    const chest = { frames: [] as boolean[], destroyed: false, at };
    chests.set(String(placed++), chest);
    return {
      show: (isOpen: boolean) => void chest.frames.push(isOpen),
      destroy: () => void (chest.destroyed = true),
    };
  };
  const sacks = new Map<string, { frames: boolean[]; destroyed: boolean; at: { x: number; y: number } }>();
  stage.placeSack = (at: { x: number; y: number }) => {
    const sack = { frames: [] as boolean[], destroyed: false, at };
    sacks.set(String(placed++), sack);
    return {
      show: (isOpen: boolean) => void sack.frames.push(isOpen),
      destroy: () => void (sack.destroyed = true),
    };
  };
  const personals = new Map<string, { kind: string; frames: boolean[]; spent: boolean[]; destroyed: boolean; at: { x: number; y: number } }>();
  stage.placePersonal = (at: { x: number; y: number }, kind) => {
    const personal = { kind, frames: [] as boolean[], spent: [] as boolean[], destroyed: false, at };
    personals.set(String(placed++), personal);
    return {
      show: (isOpen: boolean, spent?: boolean) => {
        personal.frames.push(isOpen);
        personal.spent.push(spent ?? false);
      },
      destroy: () => void (personal.destroyed = true),
    };
  };
  let openFor: string | undefined;
  const satchel: PileSatchel & { items: readonly ItemState[]; kind?: ContainerKind; closes: string[] } = {
    items: [],
    get entityId() {
      return openFor;
    },
    open(id, kind) {
      openFor = id;
      this.kind = kind;
    },
    closes: [] as string[],
    close() {
      openFor = undefined;
      this.closes.push("animated");
    },
    closeNow() {
      openFor = undefined;
      this.closes.push("at once");
    },
    setItems(items) {
      this.items = items;
    },
  };
  const notices: string[] = [];
  const send = vi.fn();
  let now = 10_000;
  const fp = new FieldPiles(stage, view ?? satchel, { notice: (t) => notices.push(t), send }, () => now);
  const live = () => [...sprites.values()].filter((s) => !s.destroyed);
  const liveChests = () => [...chests.values()].filter((c) => !c.destroyed);
  const liveSacks = () => [...sacks.values()].filter((c) => !c.destroyed);
  const livePersonals = () => [...personals.values()].filter((c) => !c.destroyed);
  const wait = (ms: number) => void (now += ms);
  return { fp, satchel, notices, send, live, liveChests, liveSacks, livePersonals, wait };
}

describe("FieldPiles drawing (FS-X2F2H §Requirements 56, 59)", () => {
  it("should draw someone else's reserved pile dimmed, and mine and open piles as a run's", () => {
    const { fp, live } = piles();
    fp.sync([pile("theirs", 0, "killer"), pile("mine", 100, ME), pile("open", 200)], ME);

    expect(live().map((s) => s.alpha)).toEqual([RESERVED_PILE_ALPHA, 1, 1]);
  });

  it("should brighten a pile once its window ends", () => {
    const { fp, live } = piles();
    fp.sync([pile("p", 0, "killer")], ME);
    fp.sync([pile("p", 0)], ME);

    expect(live()).toHaveLength(1);
    expect(live()[0].alpha).toBe(1);
  });

  it("should draw no emptied pile, and let a pile go once the state drops it", () => {
    const { fp, live } = piles();
    fp.sync([pile("p", 0), pile("empty", 50, undefined, [])], ME);
    expect(live()).toHaveLength(1);

    fp.sync([], ME);
    expect(live()).toHaveLength(0);
  });
});

describe("FieldPiles pickup (FS-X2F2H §Requirements 33, 59, 60)", () => {
  it("should open my pile's satchel within reach, with its items", () => {
    const { fp, satchel } = piles();
    fp.sync([pile("mine", 10, ME)], ME);

    expect(fp.interact({ x: 0, y: 0 })).toBe(true);
    expect(satchel.entityId).toBe("mine");
    expect(satchel.items).toEqual([item("mine-item")]);
  });

  it("should not offer someone else's reserved pile: the loot_reserved words, and no satchel", () => {
    const { fp, satchel, notices, send } = piles();
    fp.sync([pile("theirs", 10, "killer")], ME);

    expect(fp.interact({ x: 0, y: 0 })).toBe(true);
    expect(satchel.entityId).toBeUndefined();
    expect(notices).toEqual([lootRefusalCopy("loot_reserved")]);
    expect(send).not.toHaveBeenCalled();
  });

  it("should offer nothing out of reach", () => {
    const { fp, satchel } = piles();
    fp.sync([pile("far", PILE_REACH + 1)], ME);

    expect(fp.interact({ x: 0, y: 0 })).toBe(false);
    expect(satchel.entityId).toBeUndefined();
  });

  it("should close the satchel on a second press, as a run's coffer", () => {
    const { fp, satchel } = piles();
    fp.sync([pile("open", 10)], ME);
    fp.interact({ x: 0, y: 0 });
    fp.interact({ x: 0, y: 0 });

    expect(satchel.entityId).toBeUndefined();
  });

  it("should send a loot from an offered pile as the run does", () => {
    const { fp, send } = piles();
    fp.sync([pile("open", 10)], ME);
    fp.interact({ x: 0, y: 0 });
    fp.loot(item("open-item"));

    expect(send).toHaveBeenCalledWith(ActionType.Interact, { entity_id: "open-item" });
  });

  it("should say why in its own words when the server refuses a reserved pickup, and nothing for other refusals", () => {
    const { fp, notices } = piles();
    fp.refused("loot_reserved");
    fp.refused("something_else");
    fp.refused(undefined);

    expect(notices).toEqual([lootRefusalCopy("loot_reserved")]);
  });

  it("should close the satchel when the pile goes or is walked away from", () => {
    const { fp, satchel } = piles();
    fp.sync([pile("p", 10)], ME);
    fp.interact({ x: 0, y: 0 });
    fp.follow({ x: 10 + PILE_REACH + 1, y: 0 });
    expect(satchel.entityId).toBeUndefined();

    fp.interact({ x: 0, y: 0 });
    fp.sync([], ME);
    expect(satchel.entityId).toBeUndefined();
  });

  it("should keep the open satchel's items in step with the state", () => {
    const { fp, satchel } = piles();
    fp.sync([pile("p", 10, undefined, [item("a"), item("b")])], ME);
    fp.interact({ x: 0, y: 0 });
    fp.sync([pile("p", 10, undefined, [item("b")])], ME);

    expect(satchel.items).toEqual([item("b")]);
  });

  it("should forget every pile on release", () => {
    const { fp, satchel, live } = piles();
    fp.sync([pile("p", 10)], ME);
    fp.interact({ x: 0, y: 0 });
    fp.release();

    expect(live()).toHaveLength(0);
    expect(satchel.entityId).toBeUndefined();
    expect(fp.interact({ x: 0, y: 0 })).toBe(false);
  });

  // release runs as the field's scene ends: its tween manager has let every tween go already, and
  // one added now would play on this visit's view in the next (review 2026-11-06)
  it("should close an open satchel at once on release, nothing animated", () => {
    const { fp, satchel } = piles();
    fp.sync([pile("p", 10)], ME);
    fp.interact({ x: 0, y: 0 });
    expect(satchel.entityId).toBe("p");

    fp.release();

    expect(satchel.closes).toEqual(["at once"]);
  });
});

/** A Forest clearing chest as the broadcast carries it: never reserved, its items once open. */
function chest(id: string, x: number, is_open = false, items: ItemState[] = []): ContainerState {
  return { container_id: `c-${id}`, entity_id: id, kind: "chest", position: { x, y: 0 }, is_open, items };
}

describe("FieldPiles chests (FS-3QHQZ §Requirements 19, 20)", () => {
  it("should draw a chest where the server put it, its frame from is_open on every state", () => {
    const { fp, liveChests } = piles();
    fp.sync([chest("c", 80)], ME);
    fp.sync([chest("c", 80, true, [item("a")])], ME);

    expect(liveChests()).toHaveLength(1);
    expect(liveChests()[0].at).toEqual({ x: 80, y: 0 });
    expect(liveChests()[0].frames).toEqual([false, true]);
  });

  it("should draw a restocked chest closed again: no remembered open", () => {
    const { fp, liveChests } = piles();
    fp.sync([chest("c", 80)], ME);
    fp.sync([chest("c", 80, true, [item("a")])], ME);
    fp.sync([chest("c", 80, false, [])], ME);

    expect(liveChests()[0].frames).toEqual([false, true, false]);
  });

  it("should let a chest go once the state drops it", () => {
    const { fp, liveChests } = piles();
    fp.sync([chest("c", 80)], ME);
    fp.sync([], ME);

    expect(liveChests()).toHaveLength(0);
  });

  it("should open a chest in reach with the run's message, its satchel once the server has it open", () => {
    const { fp, satchel, send } = piles();
    fp.sync([chest("c", 10)], ME);

    expect(fp.interact({ x: 0, y: 0 })).toBe(true);
    expect(send).toHaveBeenCalledWith(ActionType.Interact, { entity_id: "c" });
    // not on the press: the server has not answered (I-3QHQZ-8 review, finding a)
    expect(satchel.entityId).toBeUndefined();

    fp.sync([chest("c", 10, true, [item("a")])], ME);
    expect(satchel.entityId).toBe("c");
  });

  it("should fill the satchel once the state has the chest open", () => {
    const { fp, satchel } = piles();
    fp.sync([chest("c", 10)], ME);
    fp.interact({ x: 0, y: 0 });
    fp.sync([chest("c", 10)], ME);
    expect(satchel.entityId).toBeUndefined();

    fp.sync([chest("c", 10, true, [item("a"), item("b")])], ME);
    expect(satchel.entityId).toBe("c");
    expect(satchel.items).toEqual([item("a"), item("b")]);
  });

  it("should leave nothing open when the server refuses the open: no open state comes within the window", () => {
    const { fp, satchel, wait } = piles();
    fp.sync([chest("c", 10)], ME);
    fp.interact({ x: 0, y: 0 });

    wait(CHEST_OPEN_WINDOW_MS + 1);
    fp.sync([chest("c", 10)], ME);
    expect(satchel.entityId).toBeUndefined();

    // someone else opens it later: my lapsed reach does not pop the satchel open
    fp.sync([chest("c", 10, true, [item("a")])], ME);
    expect(satchel.entityId).toBeUndefined();
  });

  it("should try again on a second press before the chest has opened", () => {
    const { fp, satchel, send } = piles();
    fp.sync([chest("c", 10)], ME);
    fp.interact({ x: 0, y: 0 });
    fp.interact({ x: 0, y: 0 });

    expect(send).toHaveBeenCalledTimes(2);
    fp.sync([chest("c", 10, true, [item("a")])], ME);
    expect(satchel.entityId).toBe("c");
  });

  it("should open a chest someone else opened, never faint and never reserved", () => {
    const { fp, satchel, notices } = piles();
    const theirs = { ...chest("c", 10, true, [item("a")]), reserved_for: "killer" };
    fp.sync([theirs], ME);

    fp.interact({ x: 0, y: 0 });
    fp.sync([theirs], ME);
    expect(notices).toEqual([]);
    expect(satchel.entityId).toBe("c");
    expect(satchel.items).toEqual([item("a")]);
  });

  it("should send a loot from a chest as the run does", () => {
    const { fp, send } = piles();
    fp.sync([chest("c", 10, true, [item("a")])], ME);
    fp.interact({ x: 0, y: 0 });
    fp.sync([chest("c", 10, true, [item("a")])], ME);
    fp.loot(item("a"));

    expect(send).toHaveBeenLastCalledWith(ActionType.Interact, { entity_id: "a" });
  });

  it("should close the satchel when its chest restocks, and open it again on a fresh press", () => {
    const { fp, satchel, send, wait } = piles();
    fp.sync([chest("c", 10, true, [item("a")])], ME);
    fp.interact({ x: 0, y: 0 });
    fp.sync([chest("c", 10, true, [item("a")])], ME);
    wait(CHEST_OPEN_WINDOW_MS + 1);
    fp.sync([chest("c", 10, false, [])], ME);
    expect(satchel.entityId).toBeUndefined();

    fp.interact({ x: 0, y: 0 });
    fp.sync([chest("c", 10, true, [item("b")])], ME);
    expect(satchel.entityId).toBe("c");
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("should keep the satchel open through a restock that lands before my own open (I-3QHQZ-8 review, finding b)", () => {
    const { fp, satchel } = piles();
    // last seen open; the press races a restock
    fp.sync([chest("c", 10, true, [item("a")])], ME);
    fp.interact({ x: 0, y: 0 });
    fp.sync([chest("c", 10, true, [item("a")])], ME);
    fp.sync([chest("c", 10, false, [])], ME);
    expect(satchel.entityId).toBe("c");

    // my own interact reopens the restocked chest
    fp.sync([chest("c", 10, true, [item("fresh")])], ME);
    expect(satchel.entityId).toBe("c");
    expect(satchel.items).toEqual([item("fresh")]);
  });

  it("should close the satchel on a second press without sending again", () => {
    const { fp, satchel, send } = piles();
    fp.sync([chest("c", 10, true, [item("a")])], ME);
    fp.interact({ x: 0, y: 0 });
    fp.sync([chest("c", 10, true, [item("a")])], ME);
    fp.interact({ x: 0, y: 0 });
    fp.sync([chest("c", 10, true, [item("a")])], ME);

    expect(satchel.entityId).toBeUndefined();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("should not reopen a chest's satchel walked away from while its open was on the way", () => {
    const { fp, satchel } = piles();
    fp.sync([chest("c", 10)], ME);
    fp.interact({ x: 0, y: 0 });
    fp.follow({ x: 10 + PILE_REACH + 1, y: 0 });
    fp.sync([chest("c", 10, true, [item("a")])], ME);

    expect(satchel.entityId).toBeUndefined();
  });

  it("should reach for the nearer of a pile and a chest", () => {
    const { fp, satchel, send } = piles();
    fp.sync([pile("p", 40), chest("c", 10)], ME);
    fp.interact({ x: 0, y: 0 });

    expect(send).toHaveBeenCalledWith(ActionType.Interact, { entity_id: "c" });
    fp.sync([pile("p", 40), chest("c", 10, true, [item("a")])], ME);
    expect(satchel.entityId).toBe("c");
  });

  it("should forget every chest on release", () => {
    const { fp, liveChests } = piles();
    fp.sync([chest("c", 10)], ME);
    fp.release();

    expect(liveChests()).toHaveLength(0);
    expect(fp.interact({ x: 0, y: 0 })).toBe(false);
  });
});

/** A Forest clearing sack as the broadcast carries it: a chest in every respect but its look. */
function sack(id: string, x: number, is_open = false, items: ItemState[] = []): ContainerState {
  return { ...chest(id, x, is_open, items), kind: "sack" };
}

describe("FieldPiles sacks (FS-1D6BX §Requirements 12, 13, D3, D5)", () => {
  it("should draw a sack as a sack, its frame from is_open on every state", () => {
    const { fp, liveChests, liveSacks } = piles();
    fp.sync([sack("s", 80)], ME);
    fp.sync([sack("s", 80, true, [item("a")])], ME);

    expect(liveChests()).toHaveLength(0);
    expect(liveSacks()).toHaveLength(1);
    expect(liveSacks()[0].at).toEqual({ x: 80, y: 0 });
    expect(liveSacks()[0].frames).toEqual([false, true]);
  });

  it("should keep an emptied sack drawn open, where an emptied pile goes", () => {
    const { fp, live, liveSacks } = piles();
    fp.sync([sack("s", 80, true, []), pile("p", 200, undefined, [])], ME);

    expect(live()).toHaveLength(0);
    expect(liveSacks()).toHaveLength(1);
    expect(liveSacks()[0].frames).toEqual([true]);
  });

  it("should open a sack in reach with the run's message, its satchel once the server has it open", () => {
    const { fp, satchel, send } = piles();
    fp.sync([sack("s", 10)], ME);

    expect(fp.interact({ x: 0, y: 0 })).toBe(true);
    expect(send).toHaveBeenCalledWith(ActionType.Interact, { entity_id: "s" });
    expect(satchel.entityId).toBeUndefined();

    fp.sync([sack("s", 10, true, [item("a")])], ME);
    expect(satchel.entityId).toBe("s");
    expect(satchel.items).toEqual([item("a")]);
  });

  it("should leave nothing open when the server refuses a sack's open within the window", () => {
    const { fp, satchel, wait } = piles();
    fp.sync([sack("s", 10)], ME);
    fp.interact({ x: 0, y: 0 });

    wait(CHEST_OPEN_WINDOW_MS + 1);
    fp.sync([sack("s", 10, true, [item("a")])], ME);
    expect(satchel.entityId).toBeUndefined();
  });

  it("should draw a restocked sack closed again and close its satchel", () => {
    const { fp, satchel, liveSacks, wait } = piles();
    fp.sync([sack("s", 10, true, [item("a")])], ME);
    fp.interact({ x: 0, y: 0 });
    fp.sync([sack("s", 10, true, [item("a")])], ME);
    expect(satchel.entityId).toBe("s");

    wait(CHEST_OPEN_WINDOW_MS + 1);
    fp.sync([sack("s", 10, false, [])], ME);
    expect(satchel.entityId).toBeUndefined();
    expect(liveSacks()[0].frames).toEqual([true, true, false]);
  });

  it("should never hold a sack for someone else", () => {
    const { fp, satchel, notices } = piles();
    const theirs = { ...sack("s", 10, true, [item("a")]), reserved_for: "killer" };
    fp.sync([theirs], ME);

    fp.interact({ x: 0, y: 0 });
    fp.sync([theirs], ME);
    expect(notices).toEqual([]);
    expect(satchel.entityId).toBe("s");
    expect(fp.loot(item("a"))).toBe(true);
  });

  it("should let a sack go once the state drops it, and on release", () => {
    const { fp, liveSacks } = piles();
    fp.sync([sack("s", 10), sack("t", 300)], ME);
    fp.sync([sack("t", 300)], ME);
    expect(liveSacks()).toHaveLength(1);

    fp.release();
    expect(liveSacks()).toHaveLength(0);
  });
});

describe("FieldPiles unknown kinds (FS-1D6BX D2)", () => {
  it("should draw and open a kind it does not know as a chest", () => {
    const { fp, satchel, send, liveChests, liveSacks } = piles();
    const odd = (is_open: boolean, items: ItemState[] = []) =>
      ({ ...chest("u", 10, is_open, items), kind: "reliquary" }) as unknown as ContainerState;
    fp.sync([odd(false)], ME);
    expect(liveChests()).toHaveLength(1);
    expect(liveSacks()).toHaveLength(0);

    fp.interact({ x: 0, y: 0 });
    expect(send).toHaveBeenCalledWith(ActionType.Interact, { entity_id: "u" });
    fp.sync([odd(true, [item("a")])], ME);
    expect(satchel.entityId).toBe("u");
    expect(satchel.kind).toBe("chest");
    expect(liveChests()[0].frames).toEqual([false, true]);
  });
});

/** A tomb's personal container as sent: the shut one everyone sees, or (`own`) my own copy of it, on its own entity. */
function personal(kind: "urn" | "sarcophagus", is_open = false, items: ItemState[] = [], own = false): ContainerState {
  return { container_id: `c-${kind}`, entity_id: own ? `${kind}-own` : kind, kind, position: { x: 10, y: 0 }, is_open, items };
}

describe("FieldPiles personal containers (FS-RSRDG §Change: Tomb loot 2026-12-06 TL9)", () => {
  it.each(["urn", "sarcophagus"] as const)("should draw a %s as itself, open from is_open, and spent only open and empty", (kind) => {
    const { fp, liveChests, livePersonals } = piles();
    fp.sync([personal(kind)], ME);
    expect(livePersonals().map((p) => [p.kind, p.frames, p.spent])).toEqual([[kind, [false], [false]]]);

    // my own copy arrives in the shut one's place, holding my roll, then emptied
    fp.sync([personal(kind, true, [item("a")], true)], ME);
    fp.sync([personal(kind, true, [], true)], ME);
    expect(liveChests()).toHaveLength(0);
    expect(livePersonals().map((p) => [p.kind, p.frames, p.spent])).toEqual([[kind, [true, true], [false, true]]]);
  });

  it("should open the view on my own copy once it arrives open in the shut one's place, wearing the urn's face", () => {
    const { fp, satchel, send } = piles();
    fp.sync([personal("urn")], ME);

    expect(fp.interact({ x: 0, y: 0 })).toBe(true);
    expect(send).toHaveBeenCalledWith(ActionType.Interact, { entity_id: "urn" });
    expect(satchel.entityId).toBeUndefined();

    fp.sync([personal("urn", true, [item("a")], true)], ME);
    expect(satchel.entityId).toBe("urn-own");
    expect(satchel.kind).toBe("urn");
    expect(satchel.items).toEqual([item("a")]);
  });

  it("should open nothing on a refused open: loot_spent's words, and the spent copy that follows stays shut to the view", () => {
    const { fp, satchel, notices } = piles();
    fp.sync([personal("sarcophagus")], ME);
    fp.interact({ x: 0, y: 0 });

    fp.refused("loot_spent");
    fp.sync([personal("sarcophagus", true, [], true)], ME);

    expect(notices).toEqual([lootRefusalCopy("loot_spent")]);
    expect(satchel.entityId).toBeUndefined();
  });

  it("should ask the server again on a reach for my spent copy, whose store alone says whether it opens", () => {
    const { fp, satchel, send } = piles();
    fp.sync([personal("urn", true, [], true)], ME);

    expect(fp.interact({ x: 0, y: 0 })).toBe(true);
    expect(send).toHaveBeenCalledWith(ActionType.Interact, { entity_id: "urn-own" });

    // the lockout had lapsed: a fresh copy holding a fresh roll
    fp.sync([{ ...personal("urn", true, [item("b")], true), entity_id: "urn-own-2" }], ME);
    expect(satchel.entityId).toBe("urn-own-2");
    expect(satchel.items).toEqual([item("b")]);
  });

  it("should close the view the empty copy opened when loot_spent arrives after it", () => {
    const { fp, satchel, notices } = piles();
    fp.sync([personal("urn")], ME);
    fp.interact({ x: 0, y: 0 });
    fp.sync([personal("urn", true, [], true)], ME);
    expect(satchel.entityId).toBe("urn-own");

    fp.refused("loot_spent");
    expect(satchel.entityId).toBeUndefined();
    expect(notices).toEqual([lootRefusalCopy("loot_spent")]);
  });

  it("should wait longer for a personal container's open than a chest's: its lockout is claimed off the server's tick", () => {
    const { fp, satchel, wait } = piles();
    fp.sync([personal("sarcophagus")], ME);
    fp.interact({ x: 0, y: 0 });
    wait(CHEST_OPEN_WINDOW_MS + 500);
    fp.sync([personal("sarcophagus", true, [item("a")], true)], ME);
    expect(satchel.entityId).toBe("sarcophagus-own");
  });

  it("should close the view and draw the shut one again when my lockout ends with the view open", () => {
    const { fp, satchel, livePersonals } = piles();
    fp.sync([personal("urn")], ME);
    fp.interact({ x: 0, y: 0 });
    fp.sync([personal("urn", true, [item("a")], true)], ME);
    expect(satchel.entityId).toBe("urn-own");

    fp.sync([personal("urn")], ME);
    expect(satchel.entityId).toBeUndefined();
    expect(livePersonals().map((p) => p.frames.at(-1))).toEqual([false]);
  });

  it("should have words for a spent and an unavailable open", () => {
    expect(lootRefusalCopy("loot_spent")).toBeTruthy();
    expect(lootRefusalCopy("loot_unavailable")).toBeTruthy();
  });
});

describe("FieldPiles container faces (FS-1D6BX §Requirements 15)", () => {
  it("should open a pile's view as a drop pile, for the bone heap", () => {
    const { fp, satchel } = piles();
    fp.sync([pile("p", 10)], ME);
    fp.interact({ x: 0, y: 0 });
    expect(satchel.kind).toBe("drop_pile");
  });

  it.each([
    ["chest", chest],
    ["sack", sack],
  ] as const)("should open a %s's view as its own kind", (kind, make) => {
    const { fp, satchel } = piles();
    fp.sync([make("c", 10)], ME);
    fp.interact({ x: 0, y: 0 });
    fp.sync([make("c", 10, true, [item("a")])], ME);
    expect(satchel.entityId).toBe("c");
    expect(satchel.kind).toBe(kind);
  });
});

describe("FieldPiles open sounds, through the run's coffer view (FS-AND39 R5)", () => {
  /** The real coffer view on a Phaser stand-in, its open hook wired as the field's scene wires it. */
  function heard() {
    const numbers: Record<string, number> = { x: 0, y: 0, scaleX: 1, scaleY: 1, alpha: 1, width: 64, height: 64, now: 0 };
    const stub: unknown = new Proxy(function () {}, {
      get: (_t, key) => (key === Symbol.toPrimitive ? () => 0 : typeof key === "string" && key in numbers ? numbers[key] : stub),
      apply: () => stub,
    });
    const play = vi.fn();
    const view = new ContainerView(stub as Phaser.Scene, stub as ArtLibrary, {
      onLoot: vi.fn(),
      onOpen: (kind) => play(containerOpenEffect(kind)),
      now: () => 0,
    });
    return { ...piles(view), play };
  }

  it("should play loot_open as my pile's view opens, and nothing as it closes", () => {
    const { fp, play } = heard();
    fp.sync([pile("mine", 10, ME)], ME);
    fp.interact({ x: 0, y: 0 });
    fp.sync([pile("mine", 10, ME)], ME);
    fp.interact({ x: 0, y: 0 });
    expect(play.mock.calls).toEqual([["loot_open"]]);
  });

  it("should play nothing for someone else's reserved pile", () => {
    const { fp, play } = heard();
    fp.sync([pile("theirs", 10, "killer")], ME);
    fp.interact({ x: 0, y: 0 });
    expect(play).not.toHaveBeenCalled();
  });

  it.each([
    ["chest", chest, "chest_open"],
    ["sack", sack, "loot_open"],
  ] as const)("should play nothing at the reach for a %s, and %s once on the states that have it open", (_kind, make, effect) => {
    const { fp, play } = heard();
    fp.sync([make("c", 10)], ME);
    fp.interact({ x: 0, y: 0 });
    fp.sync([make("c", 10)], ME);
    expect(play).not.toHaveBeenCalled();

    fp.sync([make("c", 10, true, [item("a")])], ME);
    fp.sync([make("c", 10, true, [item("a")])], ME);
    fp.sync([make("c", 10, true, [])], ME);
    expect(play.mock.calls).toEqual([[effect]]);
  });

  it("should play nothing for a chest whose open the server refused, or one someone else opens", () => {
    const { fp, play, wait } = heard();
    fp.sync([chest("c", 10)], ME);
    fp.interact({ x: 0, y: 0 });
    wait(CHEST_OPEN_WINDOW_MS + 1);
    fp.sync([chest("c", 10)], ME);
    fp.sync([chest("c", 10, true, [item("a")])], ME);
    expect(play).not.toHaveBeenCalled();
  });
});

describe("FieldPiles move close (FS-1D6BX § Change: The container view closes when its player moves)", () => {
  /** One state as the field scene hands it on: the containers, then the own position. */
  const state = (fp: FieldPiles, containers: ContainerState[], at?: { x: number; y: number }) => {
    fp.sync(containers, ME, at);
    if (at) fp.follow(at);
  };

  it("should close a drop pile's view on a state 5 px from the press position, nothing sent or said (R26, R27)", () => {
    const { fp, satchel, send, notices } = piles();
    state(fp, [pile("p", 30)], { x: 0, y: 0 });
    fp.interact({ x: 0, y: 0 });

    state(fp, [pile("p", 30)], { x: 3, y: 4 });
    expect(satchel.entityId).toBeUndefined();
    expect(satchel.closes).toEqual(["animated"]);
    expect(send).not.toHaveBeenCalled();
    expect(notices).toEqual([]);
  });

  it("should keep a drop pile's view open on a state 4 px from the press, and close it once drift adds up past 4 px (R29)", () => {
    const { fp, satchel } = piles();
    state(fp, [pile("p", 30)], { x: 0, y: 0 });
    fp.interact({ x: 0, y: 0 });

    state(fp, [pile("p", 30)], { x: 4, y: 0 });
    expect(satchel.entityId).toBe("p");
    state(fp, [pile("p", 30)], { x: 2, y: 0 });
    state(fp, [pile("p", 30)], { x: 4, y: 0 });
    expect(satchel.entityId).toBe("p");
    state(fp, [pile("p", 30)], { x: 6, y: 0 });
    expect(satchel.entityId).toBeUndefined();
  });

  it("should give a chest's view the position of the state that shows it open, not the press's (R27, A2, M2)", () => {
    const { fp, satchel } = piles();
    // a pile opened and shut earlier leaves no baseline behind
    state(fp, [pile("p", 30), chest("c", 40)], { x: 0, y: 0 });
    fp.interact({ x: 0, y: 0 });
    fp.interact({ x: 0, y: 0 });

    state(fp, [chest("c", 40)], { x: 20, y: 0 });
    fp.interact({ x: 20, y: 0 });
    // walked on while the open was on the way: the open state is 8 px past the press
    state(fp, [chest("c", 40, true, [item("a")])], { x: 28, y: 0 });
    expect(satchel.entityId).toBe("c");
    state(fp, [chest("c", 40, true, [item("a")])], { x: 32, y: 0 });
    expect(satchel.entityId).toBe("c");

    state(fp, [chest("c", 40, true, [item("a")])], { x: 33, y: 0 });
    expect(satchel.entityId).toBeUndefined();
  });

  it("should give a chest's view its open state's position whether that state is followed before or after it syncs (M2)", () => {
    const { fp, satchel } = piles();
    const followFirst = (containers: ContainerState[], at: { x: number; y: number }) => {
      fp.follow(at);
      fp.sync(containers, ME, at);
    };
    followFirst([chest("c", 40)], { x: 20, y: 0 });
    fp.interact({ x: 20, y: 0 });
    followFirst([chest("c", 40, true, [item("a")])], { x: 28, y: 0 });
    expect(satchel.entityId).toBe("c");
    followFirst([chest("c", 40, true, [item("a")])], { x: 32, y: 0 });
    expect(satchel.entityId).toBe("c");

    followFirst([chest("c", 40, true, [item("a")])], { x: 33, y: 0 });
    expect(satchel.entityId).toBeUndefined();
  });

  it("should close a sack's view opened on its open state once a later state is more than 4 px from it (R26, A3)", () => {
    const { fp, satchel } = piles();
    state(fp, [sack("s", 30)], { x: 0, y: 0 });
    fp.interact({ x: 0, y: 0 });
    state(fp, [sack("s", 30, true, [item("a")])], { x: 6, y: 0 });
    expect(satchel.entityId).toBe("s");

    state(fp, [sack("s", 30, true, [item("a")])], { x: 6, y: 5 });
    expect(satchel.entityId).toBeUndefined();
  });

  it("should open the view again at once on E after a move closed it, with a new baseline (R30, A4)", () => {
    const { fp, satchel } = piles();
    state(fp, [pile("p", 30)], { x: 0, y: 0 });
    fp.interact({ x: 0, y: 0 });
    state(fp, [pile("p", 30)], { x: 10, y: 0 });
    expect(satchel.entityId).toBeUndefined();

    fp.interact({ x: 10, y: 0 });
    expect(satchel.entityId).toBe("p");
    state(fp, [pile("p", 30)], { x: 10, y: 0 });
    expect(satchel.entityId).toBe("p");
    state(fp, [pile("p", 30)], { x: 15, y: 0 });
    expect(satchel.entityId).toBeUndefined();
  });

  it("should open a chest's view again on E after a move closed it, from the new open state", () => {
    const { fp, satchel, send } = piles();
    state(fp, [chest("c", 30, true, [item("a")])], { x: 0, y: 0 });
    fp.interact({ x: 0, y: 0 });
    state(fp, [chest("c", 30, true, [item("a")])], { x: 0, y: 0 });
    state(fp, [chest("c", 30, true, [item("a")])], { x: 0, y: 6 });
    expect(satchel.entityId).toBeUndefined();

    fp.interact({ x: 0, y: 6 });
    state(fp, [chest("c", 30, true, [item("a")])], { x: 0, y: 6 });
    expect(satchel.entityId).toBe("c");
    expect(send).toHaveBeenCalledTimes(2);
    state(fp, [chest("c", 30, true, [item("a")])], { x: 0, y: 10 });
    expect(satchel.entityId).toBe("c");
  });

  it("should give up a chest reached for and not yet open only by the window or PILE_REACH, never by a move (R31)", () => {
    const { fp, satchel, wait } = piles();
    // a pile's view opened at x 0 and shut by E: a reach is never judged against its baseline
    state(fp, [pile("p", 10), chest("c", 40)], { x: 0, y: 0 });
    fp.interact({ x: 0, y: 0 });
    fp.interact({ x: 0, y: 0 });
    fp.interact({ x: 40, y: 0 });
    state(fp, [chest("c", 40)], { x: 20, y: 0 });
    state(fp, [chest("c", 40, true, [item("a")])], { x: 30, y: 0 });
    expect(satchel.entityId).toBe("c");

    // the window still gives one up
    state(fp, [chest("d", 40)], { x: 30, y: 0 });
    fp.interact({ x: 30, y: 0 });
    wait(CHEST_OPEN_WINDOW_MS + 1);
    state(fp, [chest("d", 40, true, [item("a")])], { x: 30, y: 0 });
    expect(satchel.entityId).toBeUndefined();
  });

  it("should keep the PILE_REACH close and the restock close as they were (R31)", () => {
    const { fp, satchel, wait } = piles();
    state(fp, [pile("p", 30)], { x: 0, y: 0 });
    fp.interact({ x: 0, y: 0 });
    // past reach in one state: closed once, as before
    state(fp, [pile("p", 30)], { x: 30 + PILE_REACH + 1, y: 0 });
    expect(satchel.entityId).toBeUndefined();
    expect(satchel.closes).toEqual(["animated"]);

    state(fp, [chest("c", 30, true, [item("a")])], { x: 0, y: 0 });
    fp.interact({ x: 0, y: 0 });
    state(fp, [chest("c", 30, true, [item("a")])], { x: 0, y: 0 });
    wait(CHEST_OPEN_WINDOW_MS + 1);
    state(fp, [chest("c", 30, false, [])], { x: 0, y: 0 });
    expect(satchel.entityId).toBeUndefined();
    expect(satchel.closes).toEqual(["animated", "animated"]);
  });

  it("should take a chest's baseline from the next state with a position when its open state has none (M4)", () => {
    const { fp, satchel } = piles();
    state(fp, [chest("c", 30)], { x: 0, y: 0 });
    fp.interact({ x: 0, y: 0 });
    state(fp, [chest("c", 30, true, [item("a")])]);
    expect(satchel.entityId).toBe("c");

    state(fp, [chest("c", 30, true, [item("a")])], { x: 10, y: 0 });
    expect(satchel.entityId).toBe("c");
    state(fp, [chest("c", 30, true, [item("a")])], { x: 15, y: 0 });
    expect(satchel.entityId).toBeUndefined();
  });
});
