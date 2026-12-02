import { describe, expect, it } from "vitest";
import type { ItemState } from "@/types/gameState";
import type { CharacterSource } from "./characterSheet";
import { GameUiBridge, type UiState } from "./uiBridge";
import { UiDestroyConfirm, type DestroyConfirmSpec, type DestroyTarget } from "./uiSceneDestroy";

// FS-DQ0VV §C R16–R25 (I-DQ0VV-4): the destroy confirm on the UI scene. A bag item dropped on the trash
// opens it; Keep and Esc close it with nothing handed on; Destroy closes it and hands the item to its
// gear's destroy; it owns the screen (the UI's state reports it), holds the overlay inert under it, and a
// hit in a run or a field closes it as Keep, silently.

const sword = { entity_id: "sword-1", name: "Sword", quantity: 1 } as ItemState;
const shield = { entity_id: "shield-1", name: "Shield", quantity: 1 } as ItemState;

/** A state's own player, as far as the confirm reads it: their health. */
const me = (current: number, max = 100) => ({ current_health: current, max_health: max }) as unknown as CharacterSource;

function onConfirm(opts: { destroy?: boolean } = { destroy: true }) {
  const bridge = new GameUiBridge();
  const played: string[] = [];
  bridge.lendSounds({ act: (run) => run(), play: (effect) => void played.push(effect) });
  const heard: UiState[] = [];
  bridge.report({
    world: "run",
    windows: () => ({ letter: false }),
    blockers: () => ({ dialogue: false }),
    facts: () => ({ resolved: false, queued: false, leaving: false, ended: false, leavePending: false, fallPending: false }),
    heardUi: (ui) => void heard.push(ui),
    answer: () => {},
  });
  const log: string[] = [];
  const shown: { spec: DestroyConfirmSpec; destroyed: boolean; relaid: number }[] = [];
  const confirm = new UiDestroyConfirm(bridge, (spec) => {
    const view = { spec, destroyed: false, relaid: 0 };
    shown.push(view);
    return { relayout: () => void (view.relaid += 1), destroy: () => void (view.destroyed = true) };
  });
  const target: DestroyTarget = {
    overlay: {
      setInert: (on) => void log.push(`inert ${on}`),
      markDestroying: (id) => void log.push(`mark ${id}`),
      clearDestroying: (id) => void log.push(`clear ${id}`),
    },
    ...(opts.destroy ? { destroy: (item: ItemState) => void log.push(`destroy ${item.entity_id}`) } : {}),
  };
  const view = () => shown.at(-1);
  return { bridge, confirm, target, log, played, heard, shown, view };
}

describe("the destroy confirm opens over the overlay (FS-DQ0VV R16, R18, R20, R25)", () => {
  it("should draw it for the item, report it open, hold the overlay inert with the item faint, and play dialog_open", () => {
    const t = onConfirm();
    t.confirm.ask(sword, t.target);
    expect(t.view()?.spec.item).toBe(sword);
    expect(t.confirm.isOpen()).toBe(true);
    expect(t.bridge.ui.destroyConfirm).toBe(true);
    expect(t.heard.at(-1)?.destroyConfirm).toBe(true);
    expect(t.log).toEqual(["mark sword-1", "inert true"]);
    expect(t.played).toEqual(["dialog_open"]);
  });

  it("should open no second confirm over the first", () => {
    const t = onConfirm();
    t.confirm.ask(sword, t.target);
    t.confirm.ask(shield, t.target);
    expect(t.shown).toHaveLength(1);
    expect(t.view()?.spec.item).toBe(sword);
    expect(t.played).toEqual(["dialog_open"]);
  });

  it("should stand it at the view's centre again as the view changes", () => {
    const t = onConfirm();
    t.confirm.relayout();
    t.confirm.ask(sword, t.target);
    t.confirm.relayout();
    expect(t.view()?.relaid).toBe(1);
  });
});

describe("the destroy confirm's Keep and Esc (FS-DQ0VV R17, R21, R25)", () => {
  it.each([
    ["Keep", (t: ReturnType<typeof onConfirm>) => t.view()!.spec.keep()],
    ["Esc", (t: ReturnType<typeof onConfirm>) => t.confirm.escape()],
  ])("should close on %s, the item drawn as before and nothing handed on, with dialog_cancel", (_how, press) => {
    const t = onConfirm();
    t.confirm.ask(sword, t.target);
    press(t);
    expect(t.view()?.destroyed).toBe(true);
    expect(t.confirm.isOpen()).toBe(false);
    expect(t.bridge.ui.destroyConfirm).toBe(false);
    expect(t.log).toEqual(["mark sword-1", "inert true", "inert false", "clear sword-1"]);
    expect(t.played).toEqual(["dialog_open", "dialog_cancel"]);
  });

  it("should take Esc only while it is open", () => {
    const t = onConfirm();
    expect(t.confirm.escape()).toBe(false);
    t.confirm.ask(sword, t.target);
    expect(t.confirm.escape()).toBe(true);
    expect(t.confirm.escape()).toBe(false);
    expect(t.played).toEqual(["dialog_open", "dialog_cancel"]);
  });
});

describe("the destroy confirm's Destroy (FS-DQ0VV R22, R25)", () => {
  it("should close and hand the item to its gear's destroy once, the item left faint, with dialog_confirm_heavy", () => {
    const t = onConfirm();
    t.confirm.ask(sword, t.target);
    t.view()!.spec.destroy();
    t.view()!.spec.destroy();
    expect(t.confirm.isOpen()).toBe(false);
    expect(t.bridge.ui.destroyConfirm).toBe(false);
    expect(t.log).toEqual(["mark sword-1", "inert true", "inert false", "destroy sword-1"]);
    expect(t.played).toEqual(["dialog_open", "dialog_confirm_heavy"]);
  });

  it("should draw the item as before when its gear has no destroy to hand it to", () => {
    const t = onConfirm({ destroy: false });
    t.confirm.ask(sword, t.target);
    t.view()!.spec.destroy();
    expect(t.log).toEqual(["mark sword-1", "inert true", "inert false", "clear sword-1"]);
  });

  it("should do nothing on Keep after Destroy", () => {
    const t = onConfirm();
    t.confirm.ask(sword, t.target);
    const { spec } = t.view()!;
    spec.destroy();
    spec.keep();
    expect(t.log.filter((l) => l.startsWith("clear"))).toEqual([]);
    expect(t.played).toEqual(["dialog_open", "dialog_confirm_heavy"]);
  });
});

describe("the destroy confirm closes as Keep, silently (FS-DQ0VV R24; Edge States)", () => {
  it.each(["run", "field"] as const)("should close in a %s on a state that cost the player health", (world) => {
    const t = onConfirm();
    t.confirm.heard(world, undefined, me(80));
    t.confirm.ask(sword, t.target);
    t.confirm.heard(world, undefined, me(79));
    expect(t.confirm.isOpen()).toBe(false);
    expect(t.bridge.ui.destroyConfirm).toBe(false);
    expect(t.log).toEqual(["mark sword-1", "inert true", "inert false", "clear sword-1"]);
    expect(t.played).toEqual(["dialog_open"]);
  });

  it.each([
    ["the same health", me(80)],
    ["a heal", me(90)],
    ["a clamp to a new, lower max", me(70, 70)],
  ])("should stay open on %s", (_what, now) => {
    const t = onConfirm();
    t.confirm.heard("run", undefined, me(80));
    t.confirm.ask(sword, t.target);
    t.confirm.heard("run", undefined, now);
    expect(t.confirm.isOpen()).toBe(true);
  });

  it("should stay open in the town, where nothing costs health", () => {
    const t = onConfirm();
    t.confirm.heard("hub", undefined, me(80));
    t.confirm.ask(sword, t.target);
    t.confirm.heard("hub", undefined, me(10));
    expect(t.confirm.isOpen()).toBe(true);
  });

  it("should judge a hit against the last state, the confirm closed or open", () => {
    const t = onConfirm();
    t.confirm.heard("run", undefined, me(80));
    t.confirm.heard("run", undefined, me(60));
    t.confirm.ask(sword, t.target);
    t.confirm.heard("run", undefined, me(60));
    expect(t.confirm.isOpen()).toBe(true);
  });

  it("should judge no hit against a past world's health", () => {
    const t = onConfirm();
    t.confirm.heard("run", undefined, me(80));
    t.confirm.forget();
    t.confirm.ask(sword, t.target);
    t.confirm.heard("field", undefined, me(50));
    expect(t.confirm.isOpen()).toBe(true);
  });

  it("should close on a state whose bag no longer holds the item, and not on one that does or says nothing", () => {
    const t = onConfirm();
    t.confirm.ask(sword, t.target);
    t.confirm.heard("run", {}, undefined);
    t.confirm.heard("run", { inventory: [sword, shield] }, undefined);
    expect(t.confirm.isOpen()).toBe(true);
    t.confirm.heard("run", { inventory: [shield] }, undefined);
    expect(t.confirm.isOpen()).toBe(false);
    expect(t.played).toEqual(["dialog_open"]);
  });

  it("should close on a dismiss (its world leaving, the run's end), nothing handed on and nothing played", () => {
    const t = onConfirm();
    t.confirm.ask(sword, t.target);
    t.confirm.dismiss();
    expect(t.confirm.isOpen()).toBe(false);
    expect(t.bridge.ui.destroyConfirm).toBe(false);
    expect(t.log).toEqual(["mark sword-1", "inert true", "inert false", "clear sword-1"]);
    expect(t.played).toEqual(["dialog_open"]);
    t.confirm.dismiss();
    expect(t.log).toHaveLength(4);
  });

  it("should change nothing on a hit after Destroy was pressed", () => {
    const t = onConfirm();
    t.confirm.heard("run", undefined, me(80));
    t.confirm.ask(sword, t.target);
    t.view()!.spec.destroy();
    t.confirm.heard("run", undefined, me(40));
    expect(t.log).toEqual(["mark sword-1", "inert true", "inert false", "destroy sword-1"]);
  });
});
