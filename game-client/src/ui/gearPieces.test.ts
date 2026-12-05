import { describe, expect, it, vi } from "vitest";

// FS-TQZ5J § Change: Phase 3 (I-TQZ5J-14): what the UI scene builds for each world's gear, its sources'
// own reads going from the pieces (R51; ADR-0085 D3). The pieces themselves are their own tests': here
// recording stand-ins for what is built, with what.
const built = vi.hoisted(() => ({
  overlays: [] as {
    onLink?: (item: unknown) => void;
    tipsAvoid?: () => unknown;
    onDestroyAsk?: (item: unknown) => void;
    onSortPress?: (on: boolean) => void;
  }[],
  hub: [] as { refreshes: number; released: number; port?: { gearChanged?(): void; loaded?(bag: unknown[]): void } }[],
  hud: [] as {
    port: {
      send(action: string, payload: { item_entity_id: string }): void;
      notice(t: string): void;
      gearChanged?(): void;
      drink?(item: string): void;
      destroy?(item: string): void;
    };
    room: boolean;
  }[],
  views: [] as {
    options: {
      onLoot(item: unknown): void;
      onTakeCurrency?(entityId: string, part: string): void;
      mayTake?(): boolean;
      characterLevel?(): number | undefined;
      onOpen?(kind: string): void;
    };
  }[],
}));
vi.mock("./GearOverlay", () => ({
  GearOverlay: class {
    onLink?: (item: unknown) => void;
    constructor() {
      built.overlays.push(this);
    }
  },
}));
vi.mock("./purse", () => ({ PurseReader: class {} }));
vi.mock("@/utils/api", () => ({ apiClient: {} }));
vi.mock("./HubGear", () => ({
  gearAsCharacter: () => ({}),
  HubGear: class {
    made: (typeof built.hub)[number];
    constructor(_overlay: unknown, _source: unknown, port: { gearChanged?(): void; loaded?(bag: unknown[]): void }) {
      this.made = { refreshes: 0, released: 0, port };
      built.hub.push(this.made);
    }
    refreshPurse() {
      this.made.refreshes++;
    }
    release() {
      this.made.released++;
    }
  },
}));
vi.mock("./EquipmentHud", () => ({
  EquipmentHud: class {
    made: (typeof built.hud)[number];
    constructor(_panel: unknown, port: (typeof built.hud)[number]["port"]) {
      this.made = { port, room: true };
      built.hud.push(this.made);
    }
    roomForOne() {
      return this.made.room;
    }
    release() {}
  },
}));
vi.mock("./ContainerView", () => ({
  LOOT_PENDING_MS: 1000,
  ContainerContents: class {},
  ContainerView: class {
    constructor(_scene: unknown, _art: unknown, options: (typeof built.views)[number]["options"]) {
      built.views.push({ options });
    }
  },
}));

const { useMailboxStore } = await import("@/stores/mailboxStore");
const { useGameStore } = await import("@/stores/gameStore");
const { mountGearPieces } = await import("./gearPieces");

const wiring = () => ({
  wrapper: { act: (run: () => void) => run() },
  notice: vi.fn(),
  send: vi.fn(),
  take: vi.fn(),
  takeCurrency: vi.fn(),
  drink: vi.fn(),
  destroy: vi.fn(),
  level: () => 7,
  sounds: { play: vi.fn() },
  link: vi.fn(),
  tipsAvoid: vi.fn(() => ({ x: 109, y: 665, width: 232, height: 30 })),
  askDestroy: vi.fn(),
  bagLoaded: vi.fn(),
  sortToggled: vi.fn(),
});
const art = () => ({}) as never;
const goldTake = () => useMailboxStore.setState({ goldTaken: useMailboxStore.getState().goldTaken + 1 });

describe("the town's gear on the UI scene (FS-TQZ5J § Change: Phase 3, R50, R51; FS-7TGZ3 R9)", () => {
  it("should read the purse again once per gold Take, and nothing for a mailbox change that is not one", () => {
    const pieces = mountGearPieces({} as never, art, "hub", wiring());
    const made = built.hub.at(-1)!;

    goldTake();
    useMailboxStore.setState({ ...useMailboxStore.getState() });
    goldTake();

    expect(made.refreshes).toBe(2);
    expect(pieces.container).toBeUndefined();
    pieces.gear.release();
  });

  it("should stop listening as its world leaves, so the next visit hears each Take once", () => {
    const first = mountGearPieces({} as never, art, "hub", wiring());
    const old = built.hub.at(-1)!;
    first.gear.release();
    mountGearPieces({} as never, art, "hub", wiring());
    const now = built.hub.at(-1)!;

    goldTake();

    expect(old.refreshes).toBe(0);
    expect(old.released).toBe(1);
    expect(now.refreshes).toBe(1);
  });
});

// FS-8RZ51 § Change: Reset price by points spent, P16 (I-8RZ51-35): the Confessor's reset took gold, so
// the town's purse line is read again as it lands, by the read a gold Take makes (FS-7TGZ3 R9).
describe("the town's purse read again when a reset lands (FS-8RZ51 § Change: Reset price by points spent, P16)", () => {
  const resetLands = () => useGameStore.getState().resetLanded();

  it("should read the purse again once per reset landed, and nothing for another change of the game's state", () => {
    const pieces = mountGearPieces({} as never, art, "hub", wiring());
    const made = built.hub.at(-1)!;

    resetLands();
    useGameStore.getState().takeSpecialization(undefined);
    useGameStore.setState({ ...useGameStore.getState() });
    expect(made.refreshes).toBe(1);
    resetLands();

    expect(made.refreshes).toBe(2);
    pieces.gear.release();
  });

  it("should read once for a reset and a gold Take each, neither twice", () => {
    const pieces = mountGearPieces({} as never, art, "hub", wiring());
    const made = built.hub.at(-1)!;

    resetLands();
    goldTake();

    expect(made.refreshes).toBe(2);
    pieces.gear.release();
  });

  it("should stop listening as its world leaves, so the next visit hears each reset once", () => {
    const first = mountGearPieces({} as never, art, "hub", wiring());
    const old = built.hub.at(-1)!;
    first.gear.release();
    const next = mountGearPieces({} as never, art, "hub", wiring());
    const now = built.hub.at(-1)!;

    resetLands();

    expect(old.refreshes).toBe(0);
    expect(now.refreshes).toBe(1);
    next.gear.release();
  });

  it.each(["field", "run"] as const)("should read nothing in the %s: its gear has no such watch", (world) => {
    const hubs = built.hub.length;
    const pieces = mountGearPieces({} as never, art, world, wiring());

    expect(() => resetLands()).not.toThrow();

    expect(built.hub).toHaveLength(hubs);
    pieces.gear.release();
  });
});

describe("a field's and the run's gear and container view on the UI scene (FS-TQZ5J § Change: Phase 3, R50, R54)", () => {
  it.each(["field", "run"] as const)("should ask the %s for its equip and unequip by the item's entity id", (world) => {
    const w = wiring();
    mountGearPieces({} as never, art, world, w);
    const { port } = built.hud.at(-1)!;

    port.send("equip", { item_entity_id: "sword-1" });
    port.send("unequip", { item_entity_id: "helm-1" });
    port.notice("Your bag is full.");

    expect(w.send.mock.calls).toEqual([
      ["equip", "sword-1"],
      ["unequip", "helm-1"],
    ]);
    expect(w.notice).toHaveBeenCalledWith("Your bag is full.");
  });

  // FS-9JV5K §F R24: only the run answers a drink; a field's bag keeps the old equip path
  it("should hand the run's gear a drink that asks the run for the use_item", () => {
    const w = wiring();
    mountGearPieces({} as never, art, "run", w);
    built.hud.at(-1)!.port.drink?.("antidote-1");
    expect(w.drink.mock.calls).toEqual([["antidote-1"]]);
  });

  // FS-DQ0VV §E R31 (I-DQ0VV-6), and the owner's override of R36: the run and a field both answer a destroy
  it.each(["field", "run"] as const)("should hand the %s gear a destroy that asks its world for the destroy_item", (world) => {
    const w = wiring();
    mountGearPieces({} as never, art, world, w);
    built.hud.at(-1)!.port.destroy?.("sword-1");
    expect(w.destroy.mock.calls).toEqual([["sword-1"]]);
  });

  it("should hand a field's gear no drink, where nothing answers one: an antidote there is worn", () => {
    const w = wiring();
    mountGearPieces({} as never, art, "field", w);
    expect(built.hud.at(-1)!.port.drink).toBeUndefined();
  });

  it("should pre-check a take against the gear's bag, ask the world for it, and tip by the level handed", () => {
    const w = wiring();
    const pieces = mountGearPieces({} as never, art, "run", w);
    const hud = built.hud.at(-1)!;
    const { options } = built.views.at(-1)!;

    expect(pieces.container).toBeDefined();
    expect(options.mayTake?.()).toBe(true);
    hud.room = false;
    expect(options.mayTake?.()).toBe(false);
    options.onLoot({ entity_id: "ring-1" });
    expect(w.take).toHaveBeenCalledWith({ entity_id: "ring-1" });
    expect(options.characterLevel?.()).toBe(7);
  });

  // FS-T60CR §F R29a
  it("should ask the world for a held currency's take, the bag not asked", () => {
    const w = wiring();
    mountGearPieces({} as never, art, "run", w);
    const hud = built.hud.at(-1)!;
    hud.room = false;

    built.views.at(-1)!.options.onTakeCurrency?.("pile-1", "gold");

    expect(w.takeCurrency).toHaveBeenCalledWith("pile-1", "gold");
  });
});

// FS-AND39 R5, R7, re-expressed on the UI scene (FS-TQZ5J § Change: Merge with main, 2026-11-14): the coffer
// view and the gear live here, so their opens and moves sound on the UI scene's gameplay player
describe("the gameplay sounds of the gear and the container view on the UI scene (FS-AND39 R5, R7)", () => {
  it("should play item_swap once for each change the town's gear sent", () => {
    const w = wiring();
    mountGearPieces({} as never, art, "hub", w);
    built.hub.at(-1)!.port?.gearChanged?.();
    expect(w.sounds.play.mock.calls).toEqual([["item_swap"]]);
  });

  it.each(["field", "run"] as const)("should play item_swap once for each wear and take off in the %s", (world) => {
    const w = wiring();
    mountGearPieces({} as never, art, world, w);
    built.hud.at(-1)!.port.gearChanged?.();
    built.hud.at(-1)!.port.gearChanged?.();
    expect(w.sounds.play.mock.calls).toEqual([["item_swap"], ["item_swap"]]);
  });

  it.each([
    ["chest", "chest_open"],
    ["sack", "loot_open"],
    ["drop_pile", "loot_open"],
  ] as const)("should play a %s's open, %s, as the container view opens", (kind, effect) => {
    const w = wiring();
    mountGearPieces({} as never, art, "run", w);
    built.views.at(-1)!.options.onOpen?.(kind);
    expect(w.sounds.play.mock.calls).toEqual([[effect]]);
  });

  it("should play nothing for a take: the world sounds the take it sends", () => {
    const w = wiring();
    mountGearPieces({} as never, art, "field", w);
    built.views.at(-1)!.options.onLoot({ entity_id: "ring-1" });
    expect(w.sounds.play).not.toHaveBeenCalled();
  });
});

// FS-KBA4Q review (round 1): the overlay's tips keep clear of the place the wiring names, in every world
describe("the gear overlay's tips and the chat's text field on the UI scene (FS-KBA4Q)", () => {
  it.each(["hub", "field", "run"] as const)("should hand the %s's overlay the wiring's place to keep its tips clear of", (world) => {
    const w = wiring();
    const pieces = mountGearPieces({} as never, art, world, w);
    expect(built.overlays.at(-1)!.tipsAvoid!()).toEqual({ x: 109, y: 665, width: 232, height: 30 });
    expect(w.tipsAvoid).toHaveBeenCalledTimes(1);
    pieces.gear.release();
  });
});

// FS-KBA4Q §A (I-KBA4Q-6): the overlay's link press is the wiring's, in the town, a field and the run
describe("the gear overlay's link press on the UI scene (FS-KBA4Q R2)", () => {
  it.each(["hub", "field", "run"] as const)("should hand the %s's overlay the wiring's link", (world) => {
    const w = wiring();
    const pieces = mountGearPieces({} as never, art, world, w);
    const item = { entity_id: "e-1", name: "Rusty Blade" };
    built.overlays.at(-1)!.onLink!(item);
    expect(w.link).toHaveBeenCalledWith(item);
    pieces.gear.release();
  });
});

// FS-DQ0VV §C (I-DQ0VV-4): an item dropped on the trash is the UI scene's destroy confirm's to ask about,
// over the overlay it was dropped from, in the town, a field and the run
describe("the gear overlay's trash on the UI scene (FS-DQ0VV R10, R20)", () => {
  it.each(["hub", "field", "run"] as const)("should hand the %s's overlay the wiring's ask, and the overlay to the slot", (world) => {
    const w = wiring();
    const pieces = mountGearPieces({} as never, art, world, w);
    const item = { entity_id: "e-1", name: "Rusty Blade" };
    built.overlays.at(-1)!.onDestroyAsk!(item);
    expect(w.askDestroy).toHaveBeenCalledWith(item);
    expect(pieces.overlay).toBe(built.overlays.at(-1));
    pieces.gear.release();
  });
});

// FS-DQ0VV §D (I-DQ0VV-5): a town REST load's bag goes to the wiring, which the destroy confirm checks its item against
describe("the town's REST loads on the UI scene (FS-DQ0VV Edge States)", () => {
  it("should hand the hub gear's loaded bag to the wiring", () => {
    const w = wiring();
    const pieces = mountGearPieces({} as never, art, "hub", w);
    const bag = [{ entity_id: "e-1" }];
    built.hub.at(-1)!.port!.loaded!(bag);
    expect(w.bagLoaded).toHaveBeenCalledWith(bag);
    pieces.gear.release();
  });
});

// FS-HRH2J § Change: Sort by type, S6 (I-HRH2J-6): the sort button's turn is told to the UI scene, which
// plays its toggle sound; in every world, the overlay being one
describe("the sort button's turn on the UI scene (FS-HRH2J § Change: Sort by type, S6)", () => {
  it.each(["hub", "field", "run"] as const)("should hand the overlay's turn on in the %s, on then off", (world) => {
    const w = wiring();
    mountGearPieces({} as never, art, world, w);
    built.overlays.at(-1)!.onSortPress?.(true);
    built.overlays.at(-1)!.onSortPress?.(false);
    expect(w.sortToggled.mock.calls).toEqual([[true], [false]]);
  });
});
