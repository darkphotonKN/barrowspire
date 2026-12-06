import { describe, expect, it, vi } from "vitest";
import { ActionType } from "@/assets/types/client";
import { shippedManifest } from "@/render/art/artLoader.standin";
import { ArtLibrary, atlasTextureKey } from "@/render/art/library";
import { MonsterRoster } from "@/render/creatures";
import { STRIKE_RANGE } from "@/render/combat/playerCombat";
import { SHADOW_SHOT_MIN_HOLD_MS } from "./shadowShotAim";
import { EffectsRuntime } from "@/render/effects/runtime";
import { FieldCombat, fieldCombatOnScene } from "./fieldCombat";

// the claw's drawing has its own suite (render/effects/demonClaw.test.ts): here, only who plays it
const { playDemonClaw } = vi.hoisted(() => ({ playDemonClaw: vi.fn() }));
vi.mock("@/render/effects/demonClaw", () => ({ playDemonClaw }));

/** A drawn object that takes any call, remembering the handlers hung on it. */
function drawn() {
  const handlers: Record<string, () => void> = {};
  const self: Record<string, unknown> = { handlers, active: true, destroyed: false, width: 0 };
  const proxy: unknown = new Proxy(self, {
    get(target, prop) {
      if (prop in target) return target[prop as string];
      if (prop === "then") return undefined;
      if (prop === "on" || prop === "once")
        return (event: string, fn: () => void) => {
          handlers[event] = fn;
          return proxy;
        };
      if (prop === "destroy")
        return () => {
          target.destroyed = true;
        };
      return () => proxy;
    },
  });
  return proxy as { handlers: Record<string, () => void>; destroyed: boolean };
}

/** The Meadows' boar, as a field state lists it. */
const boar = (entity_id: string, x: number, action: "idle" | "dead" = "idle") => ({
  entity_id,
  archetype: "boar",
  name: "Boar",
  level: 2,
  elite: false,
  boss: false,
  position: { x, y: 500 },
  facing: { x: 0, y: 1 },
  action,
  current_health: action === "dead" ? 0 : 20,
  max_health: 20,
});

const me = (x: number, current_health = 100, cls = "mage", fields: Record<string, unknown> = {}) => ({
  id: "me",
  entity_id: "e_me",
  username: "Wren",
  class: cls,
  position: { x, y: 500 },
  current_health,
  max_health: 100,
  ...fields,
});

function fieldOnStage() {
  const sprites: ReturnType<typeof drawn>[] = [];
  const sendMessage = vi.fn();
  const cursor = vi.fn();
  const hits = { play: vi.fn(), clearAll: vi.fn() };
  const projectiles = { sync: vi.fn(), clear: vi.fn(), hideWhere: vi.fn() };
  /** The effects runtime the fight plays on, as far as the hide rule reaches it. */
  const effects = { hideWhere: vi.fn() };
  const body = drawn();
  const art = ArtLibrary.empty({ warn: () => {} });
  const clock = { now: 0 };
  const button = { pressed: 0 as number | undefined };
  /** Whether the UI scene claimed the press now heard (FS-TQZ5J § Change: Batch 6, R129). */
  const claim = { now: false };
  const kit = { sync: vi.fn(), forget: vi.fn(), landed: vi.fn() };
  const sounds = { play: vi.fn() };
  const stuns = { show: vi.fn(), clear: vi.fn() };
  const look = {
    slash: vi.fn(),
    dash: vi.fn(),
    arrow: vi.fn(),
    fireball: vi.fn(),
    cut: vi.fn(),
    riposte: vi.fn(),
    parry: vi.fn(),
    shadowShot: vi.fn(),
    aim: vi.fn(),
    endAim: vi.fn(),
    attackClip: vi.fn(),
    rainAim: vi.fn(),
    endRainAim: vi.fn(),
  };
  const combat = new FieldCombat({
    roster: (targeting) =>
      new MonsterRoster(
        {
          sprite: () => {
            const s = drawn();
            sprites.push(s);
            return s as never;
          },
          text: () => drawn() as never,
          graphics: () => drawn() as never,
        },
        art,
        targeting,
      ),
    port: { sendMessage, later: () => {}, now: () => clock.now },
    look,
    kit,
    button: () => button.pressed,
    claimed: () => claim.now,
    projectiles,
    effects,
    hits,
    cursor,
    bodyOf: (id) => (id === "e_me" ? (body as never) : undefined),
    sounds,
    stuns,
  });
  const state = (
    player: ReturnType<typeof me> | null,
    monsters = [boar("b1", 1000), boar("b2", 1100, "dead")],
    others: ReturnType<typeof me>[] = [],
  ) => combat.sync({ current_player: player as never, other_players: others as never, monsters: monsters as never, projectiles: [] });
  return { combat, sprites, sendMessage, cursor, hits, projectiles, effects, body, state, clock, button, claim, kit, look, sounds, stuns };
}

describe("FieldCombat (FS-X2F2H §Requirements 56)", () => {
  it("should draw every monster the field state lists, corpses included, and forget the gone", () => {
    const { combat, state, sprites } = fieldOnStage();
    state(me(200));
    expect(combat.monsters.size).toBe(2);

    state(me(200), [boar("b1", 1000)]);
    expect(combat.monsters.size).toBe(1);
    expect(sprites[1].destroyed).toBe(true);
  });

  it("should strike a clicked living boar within reach, and nothing out of reach or on a corpse", () => {
    const { state, sprites, sendMessage } = fieldOnStage();
    state(me(1000 - STRIKE_RANGE - 1));
    sprites[0].handlers.pointerdown();
    sprites[1].handlers.pointerdown?.();
    expect(sendMessage).not.toHaveBeenCalled();

    state(me(1000 - STRIKE_RANGE + 10));
    sprites[0].handlers.pointerdown();
    expect(sendMessage).toHaveBeenCalledWith(ActionType.Attack, { enemy_entity_id: "b1" });
  });

  it("should not let a fallen player strike or cast", () => {
    const { combat, state, sprites, sendMessage } = fieldOnStage();
    state(me(990, 0));
    sprites[0].handlers.pointerdown();
    combat.cast("primary", { x: 900, y: 500 });
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("should cast the player's class at the clicked ground", () => {
    const { combat, state, sendMessage } = fieldOnStage();
    state(me(200, 100, "Archer"));
    combat.cast("primary", { x: 400, y: 520 });
    expect(sendMessage).toHaveBeenCalledWith(ActionType.CastSkill, { skill_id: "arrow", target_x: 400, target_y: 520 });
  });

  it("should show the strike-mark over a living boar, and the hand once the pointer leaves", () => {
    const { state, sprites, cursor } = fieldOnStage();
    state(me(200));
    sprites[0].handlers.pointerover();
    expect(cursor).toHaveBeenLastCalledWith(true);
    sprites[0].handlers.pointerout();
    expect(cursor).toHaveBeenLastCalledWith(false);
  });

  it("should fly the state's projectiles and tint the player when struck", () => {
    const { state, projectiles, hits, body } = fieldOnStage();
    state(me(200, 100));
    state(me(200, 92));
    expect(projectiles.sync).toHaveBeenCalledWith([], [expect.objectContaining({ entity_id: "e_me" })]);
    expect(hits.play).toHaveBeenCalledTimes(1);
    expect(hits.play.mock.calls[0][0]).toBe(body);
  });

  // Leaving /game mid-field destroys the game, and the scene's input plugin has destroyed itself
  // before the field lets its fight go: setting the cursor then throws on its nulled manager. Letting
  // the boar under the pointer go set the hand back as a hover ending would (asked 2026-11-06).
  it("should set no cursor on release with a boar under the pointer: the scene hands the cursor back itself", () => {
    const { combat, state, sprites, cursor } = fieldOnStage();
    state(me(200));
    sprites[0].handlers.pointerover();
    cursor.mockClear();

    combat.release();

    expect(cursor).not.toHaveBeenCalled();
    expect(combat.monsters.size).toBe(0);
  });

  it("should let everything go on release, ready for the next visit", () => {
    const { combat, state, projectiles, hits, sprites, sendMessage } = fieldOnStage();
    state(me(990));
    sprites[0].handlers.pointerdown();

    combat.release();

    expect(combat.monsters.size).toBe(0);
    expect(projectiles.clear).toHaveBeenCalled();
    expect(hits.clearAll).toHaveBeenCalled();
    state(me(990));
    sprites[2].handlers.pointerdown();
    expect(sendMessage).toHaveBeenCalledTimes(2);
  });
});

// FS-6J5F3 §C R22 (FS-9PN7X §C.2): whatever of the fight stands where the hide rule names is hidden,
// as on a run floor: the monsters, the shots in flight and the effects playing
describe("FieldCombat the hide rule (FS-6J5F3 §C R22)", () => {
  it("should hand the one hide rule to the monsters, the projectiles in flight and the effects runtime", () => {
    const { combat, projectiles, effects } = fieldOnStage();
    const monsters = vi.spyOn(combat.monsters, "hideWhere");
    const hidden = (at: { x: number; y: number }) => at.x < 100;

    combat.hideWhere(hidden);

    expect(monsters).toHaveBeenCalledWith(hidden);
    expect(projectiles.hideWhere).toHaveBeenCalledWith(hidden);
    expect(effects.hideWhere).toHaveBeenCalledWith(hidden);
  });
});

// FS-TQZ5J § Change: Batch 6, R129 (batch 6 review, LOW): a press on the UI scene's chat window during a held
// world press reaches the field; the UI scene claims it, and a monster under the window is not struck
describe("FieldCombat the stun tell (FS-04EEA §H R47)", () => {
  const stunned = (id: string, x: number) => ({ ...boar(id, x), action: "stunned" });

  it("should carry the tell over each stunned monster each frame, and take it away once the action changes", () => {
    const { combat, state, stuns } = fieldOnStage();
    state(me(200), [stunned("b1", 1000), boar("b2", 1100)] as never);
    combat.update(16);
    expect(stuns.show).toHaveBeenLastCalledWith([expect.objectContaining({ id: "b1", at: { x: 1000, y: 500 } })]);

    state(me(200), [boar("b1", 1000), boar("b2", 1100)]);
    combat.update(16);
    expect(stuns.show).toHaveBeenLastCalledWith([]);
  });

  it("should take every tell away when the visit is let go", () => {
    const { combat, state, stuns } = fieldOnStage();
    state(me(200), [stunned("b1", 1000)] as never);
    combat.update(16);
    combat.release();
    expect(stuns.clear).toHaveBeenCalled();
  });
});

describe("FieldCombat the tree ability on key 3 (FS-04EEA R35–R37)", () => {
  /** A mage holding Blink, off cooldown, with the mana for it. */
  const blinker = (x: number, current_health = 100) =>
    me(x, current_health, "Mage", {
      passive_ranks: { "mage.t3": 1 },
      tree_ability_cooldown: { remaining: 0, total: 8 },
      resource: { kind: "mana", current: 100, max: 100, ability_cost: 20, tree_ability_cost: 30 },
    });

  it("should send the player's tree ability from where they stand at the world point given", () => {
    const { combat, state, sendMessage } = fieldOnStage();
    state(blinker(200));
    expect(combat.treeAbility({ x: 400, y: 520 })).toBe(true);
    expect(sendMessage.mock.calls).toEqual([[ActionType.CastSkill, { skill_id: "blink", target_x: 400, target_y: 520 }]]);
  });

  it("should send nothing for a fallen player, before any state, or on a key's auto-repeat", () => {
    const { combat, state, sendMessage } = fieldOnStage();
    expect(combat.treeAbility({ x: 400, y: 520 })).toBe(false);
    state(blinker(200, 0));
    expect(combat.treeAbility({ x: 400, y: 520 })).toBe(false);
    state(blinker(200));
    expect(combat.treeAbility({ x: 400, y: 520 }, true)).toBe(false);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  // R44: the own body placed by the jump rule is where a Blink just sent lands, on the field's clock
  it("should hand the kit where the own body was placed, and when", () => {
    const { combat, kit, clock } = fieldOnStage();
    clock.now = 1234;
    combat.landed({ x: 320, y: 200 });
    expect(kit.landed).toHaveBeenCalledWith({ x: 320, y: 200 }, 1234);
  });
});

describe("FieldCombat the Arrow Rain aim on key 3 (FS-04EEA R38)", () => {
  /** An archer holding Arrow Rain, off cooldown, with the stamina for it. */
  const rainer = (x: number, current_health = 100) =>
    me(x, current_health, "Archer", {
      passive_ranks: { "archer.t3": 1 },
      tree_ability_cooldown: { remaining: 0, total: 12 },
      resource: { kind: "stamina", current: 100, max: 100, ability_cost: 25, tree_ability_cost: 35 },
    });

  it("should aim on the press, draw the circle each frame and send the pulled-in centre on the release", () => {
    const { combat, state, sendMessage, look } = fieldOnStage();
    state(rainer(200));
    expect(combat.treeAbility({ x: 260, y: 500 })).toBe(true);
    expect(combat.rainAiming).toBe(true);
    expect(sendMessage).not.toHaveBeenCalled();
    combat.aimFrame({ x: 200, y: 500 }, { x: 700, y: 500 });
    expect(look.rainAim).toHaveBeenLastCalledWith({ x: 500, y: 500 });

    combat.releaseTreeAbility({ x: 700, y: 500 });
    expect(sendMessage.mock.calls).toEqual([[ActionType.CastSkill, { skill_id: "arrow_rain", target_x: 500, target_y: 500 }]]);
    expect(look.endRainAim).toHaveBeenCalledTimes(1);
  });

  it("should end the aim with nothing sent once the player falls", () => {
    const { combat, state, sendMessage, look } = fieldOnStage();
    state(rainer(200));
    combat.treeAbility({ x: 260, y: 500 });
    state(rainer(200, 0));
    expect(combat.rainAiming).toBe(false);
    expect(look.endRainAim).toHaveBeenCalledTimes(1);
    combat.releaseTreeAbility({ x: 260, y: 500 });
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("should end the aim with nothing sent on a cancel", () => {
    const { combat, state, sendMessage } = fieldOnStage();
    state(rainer(200));
    combat.treeAbility({ x: 260, y: 500 });
    combat.cancelAim();
    combat.releaseTreeAbility({ x: 260, y: 500 });
    expect(sendMessage).not.toHaveBeenCalled();
  });
});

// ADR-0118 (owner review 2026-12-06): the class book works in every world but the town, a field among them
describe("FieldCombat the class book's pages (FS-X2CMM R40, R41)", () => {
  /** The field as an armed page reads it: me at (200, 500), the dungeon's 80 px cell, every point walkable. */
  const aim = (cursor: { x: number; y: number }) => ({
    from: { x: 200, y: 500 },
    cursor,
    cell: 80,
    allies: [{ id: "me", at: { x: 200, y: 500 }, self: true }],
  });

  it("should cast a none or self page at once from where the player stands", () => {
    const { combat, state, sendMessage } = fieldOnStage();
    state(me(200, 100, "warrior"));
    expect(combat.pressPage("hardened")).toBe(true);
    expect(sendMessage).toHaveBeenCalledWith(ActionType.CastSkill, { skill_id: "hardened", target_x: 200, target_y: 500 });
    expect(combat.armed).toBe(false);
  });

  it("should arm a ground page, and cast it at a valid point on the next click, disarming", () => {
    const { combat, state, sendMessage } = fieldOnStage();
    state(me(200));
    combat.pressPage("witchlight");
    expect(combat.armed).toBe(true);
    expect(sendMessage).not.toHaveBeenCalled();

    expect(combat.castArmed(aim({ x: 300, y: 500 }))).toBe(true);
    expect(sendMessage).toHaveBeenCalledWith(ActionType.CastSkill, { skill_id: "witchlight", target_x: 300, target_y: 500 });
    expect(combat.armed).toBe(false);
  });

  it("should disarm with nothing sent on a disarm, and as the player falls", () => {
    const { combat, state, sendMessage } = fieldOnStage();
    state(me(200));
    combat.pressPage("witchlight");
    expect(combat.disarm()).toBe(true);
    expect(combat.armed).toBe(false);

    combat.pressPage("witchlight");
    state(me(200, 0));
    expect(combat.armed).toBe(false);
    expect(combat.pressPage("witchlight")).toBe(false);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("should neither attack nor cast the class ability while a page is armed", () => {
    const { combat, state, sprites, sendMessage } = fieldOnStage();
    state(me(1000 - STRIKE_RANGE + 10));
    combat.pressPage("witchlight");
    sprites[0].handlers.pointerdown();
    combat.cast("primary", { x: 900, y: 500 });
    expect(sendMessage).not.toHaveBeenCalled();
  });
});

describe("FieldCombat under a press the UI scene claimed (FS-TQZ5J § Change: Batch 6, R129)", () => {
  it("should strike nothing on a claimed press, and strike on the next", () => {
    const { state, sprites, sendMessage, claim } = fieldOnStage();
    state(me(1000 - STRIKE_RANGE + 10));
    claim.now = true;
    sprites[0].handlers.pointerdown();
    expect(sendMessage).not.toHaveBeenCalled();

    claim.now = false;
    sprites[0].handlers.pointerdown();
    expect(sendMessage).toHaveBeenCalled();
  });

  it("should cast nothing on the field's own press the UI scene claimed, asking the hook with that press", () => {
    const handlers: Record<string, (pointer: unknown) => void> = {};
    const activePointer = { button: 2 };
    const overrides: Record<string | symbol, unknown> = {
      input: { on: (event: string, fn: (pointer: unknown) => void) => void (handlers[event] = fn), off: () => {}, activePointer, setDefaultCursor: () => {} },
    };
    const scene = new Proxy(anything() as object, {
      get: (target, prop) => (prop in overrides ? overrides[prop] : Reflect.get(target, prop)),
    }) as never;
    const asked: unknown[] = [];
    const takesPointer = vi.fn(() => false);
    fieldCombatOnScene(scene, ArtLibrary.empty({ warn: () => {} }), anything(), {
      selfAnim: () => undefined,
      selfAt: () => undefined,
      bodyOf: () => undefined,
      takesPointer,
      pressClaimed: (pointer) => (asked.push(pointer), true),
    });
    const press = { x: 10, y: 10, button: 2, worldX: 0, worldY: 0, leftButtonDown: () => true, rightButtonDown: () => true };

    handlers.pointerdown(press);

    expect(asked).toEqual([press]);
    expect(takesPointer).not.toHaveBeenCalled();
  });
});

describe("FieldCombat the player's own wound (FS-AND39 R3)", () => {
  const teammate = (current_health: number) => ({ ...me(300, current_health), id: "ally", entity_id: "e_ally" });

  it("should play hit_player once on a drop in the player's own health", () => {
    const { state, sounds } = fieldOnStage();
    state(me(200, 100));
    state(me(200, 92));
    expect(sounds.play.mock.calls).toEqual([["hit_player"]]);
  });

  it("should play nothing on the first state, which has nothing to compare", () => {
    const { state, sounds } = fieldOnStage();
    state(me(200, 40));
    expect(sounds.play).not.toHaveBeenCalled();
  });

  it("should play nothing on a rise: a potion or a respawn", () => {
    const { state, sounds } = fieldOnStage();
    state(me(200, 0));
    state(me(200, 100));
    state(me(200, 100));
    expect(sounds.play).not.toHaveBeenCalled();
  });

  it("should play nothing for a teammate's drop", () => {
    const { state, sounds } = fieldOnStage();
    state(me(200, 100), [], [teammate(100)]);
    state(me(200, 100), [], [teammate(60)]);
    expect(sounds.play).not.toHaveBeenCalled();
  });

  it("should play nothing on the first state after a release: a new visit compares nothing", () => {
    const { combat, state, sounds } = fieldOnStage();
    state(me(200, 100));
    combat.release();
    state(me(200, 50));
    expect(sounds.play).not.toHaveBeenCalled();
  });
});

describe("FieldCombat class kits, the run's own (FS-X2F2H §Requirements 56; FS-JTNPR; FS-MAMHR)", () => {
  it("should fire an archer's Shadow Shot on a held release, and send nothing on the press", () => {
    const { combat, state, sendMessage, clock } = fieldOnStage();
    state(me(200, 100, "archer", { resource: { kind: "stamina", current: 100, max: 100, ability_cost: 25 } }));
    combat.cast("special", { x: 400, y: 500 });
    expect(combat.aiming).toBe(true);
    expect(sendMessage).not.toHaveBeenCalled();

    clock.now = SHADOW_SHOT_MIN_HOLD_MS;
    combat.releaseAim({ x: 400, y: 500 });
    expect(sendMessage).toHaveBeenCalledWith(ActionType.CastSkill, { skill_id: "shadow_shot", target_x: 400, target_y: 500 });
    expect(combat.lockedOut).toBe(true);
  });

  // FS-1J1CB §F R41: a bolt is drawn by the archer it was likely loosed by, own or other
  it("should fly the state's projectiles beside every player in that state, the shot's possible shooters", () => {
    const { state, projectiles } = fieldOnStage();
    const ally = { ...me(240, 100, "archer", { specialization: "shadow_ranger" }), id: "ally", entity_id: "e_ally" };
    state(me(200, 100, "archer"), [], [ally]);
    expect(projectiles.sync).toHaveBeenLastCalledWith([], [expect.objectContaining({ entity_id: "e_me" }), ally]);
    state(null, [], [ally]);
    expect(projectiles.sync).toHaveBeenLastCalledWith([], [ally]);
  });

  it.each([
    ["shadow_ranger", true],
    ["hunter", false],
  ])("should release a %s's shot with the shadow: %s (FS-1J1CB §F R41)", (specialization, shadow) => {
    const { combat, state, clock, look } = fieldOnStage();
    const stamina = { kind: "stamina", current: 100, max: 100, ability_cost: 25 };
    state(me(200, 100, "archer", { resource: stamina, specialization }));
    combat.cast("special", { x: 400, y: 500 });
    clock.now = SHADOW_SHOT_MIN_HOLD_MS;
    combat.releaseAim({ x: 400, y: 500 });
    expect(look.shadowShot).toHaveBeenCalledWith({ x: 200, y: 500 }, { x: 400, y: 500 }, shadow);
  });

  it("should not strike on an archer's right button", () => {
    const { state, sprites, sendMessage, button } = fieldOnStage();
    state(me(990, 100, "archer"));
    button.pressed = 2;
    sprites[0].handlers.pointerdown();
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("should end a hold, with nothing sent, once the player falls", () => {
    const { combat, state, sendMessage, clock, look } = fieldOnStage();
    state(me(200, 100, "archer"));
    combat.cast("special", { x: 400, y: 500 });
    state(me(200, 0, "archer"));
    expect(combat.aiming).toBe(false);
    expect(look.endAim).toHaveBeenCalled();

    clock.now = SHADOW_SHOT_MIN_HOLD_MS;
    combat.releaseAim({ x: 400, y: 500 });
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("should send a Mercenary's cut, its riposte at 3 parry charges, and parry on the right click", () => {
    const { combat, state, sendMessage, look } = fieldOnStage();
    const charges = (current: number) => ({ resource: { kind: "parry_charges", current, max: 3, ability_cost: 0 } });
    state(me(200, 100, "mercenary", charges(3)));
    combat.cast("primary", { x: 250, y: 500 });
    combat.cast("special", { x: 250, y: 500 });
    expect(sendMessage.mock.calls.map(([, p]) => (p as { skill_id: string }).skill_id)).toEqual(["cut", "parry"]);
    expect(look.riposte).toHaveBeenCalledTimes(1);
    expect(look.parry).toHaveBeenCalledTimes(1);
  });

  it("should hand the kit each state's own player, and let it go on release", () => {
    const { combat, state, kit } = fieldOnStage();
    const player = me(200, 100, "mercenary", { parry_open: true });
    state(player);
    expect(kit.sync).toHaveBeenCalledWith(player, 0);
    combat.release();
    expect(kit.forget).toHaveBeenCalledTimes(1);
  });
});

/**
 * A stand-in that answers anything: every property is another stand-in, every call returns one.
 * Enough of a Phaser scene for {@link fieldCombatOnScene} to wire its parts on.
 */
function anything(): never {
  const target = () => {};
  const proxy: unknown = new Proxy(target, {
    get: (_t, prop) => (prop === "then" ? undefined : prop === Symbol.toPrimitive ? () => 0 : anything()),
    apply: () => anything(),
  });
  return proxy as never;
}

describe("fieldCombatOnScene: a demon's fire claw in a field (FS-VHGE7 §D R32–33)", () => {
  /** A blood demon, as a field's state (dev_test_room's) lists it. */
  const demon = (action: "idle" | "claw") => ({
    ...boar("d1", 1000),
    archetype: "blood_demon",
    name: "Blood Demon",
    boss: true,
    facing: { x: 1, y: 0 },
    action,
  });

  it("should play the claw on the field's effects runtime when a shown demon turns to claw, once per turn", () => {
    playDemonClaw.mockClear();
    const fight = fieldCombatOnScene(anything(), ArtLibrary.empty({ warn: () => {} }), anything(), {
      selfAnim: () => undefined,
      selfAt: () => undefined,
      bodyOf: () => undefined,
    });
    const state = (action: "idle" | "claw") =>
      fight.sync({ current_player: null, other_players: [], monsters: [demon(action)] as never, projectiles: [] });

    state("idle");
    state("claw");
    state("claw");

    expect(playDemonClaw).toHaveBeenCalledTimes(1);
    const [fx, owner, at, facing] = playDemonClaw.mock.calls[0];
    expect(fx).toBeInstanceOf(EffectsRuntime);
    expect(owner).toBe("d1");
    expect(at).toEqual({ x: 1000, y: 500 });
    expect(facing).toEqual({ x: 1, y: 0 });
  });

  it("should fetch the blood demon's art group when one is listed (FS-VHGE7 §F R44, R51)", () => {
    const manifest = shippedManifest();
    const images: string[] = [];
    const overrides: Record<string | symbol, unknown> = {
      cache: { json: { get: () => manifest } },
      textures: { exists: () => false },
      load: {
        on: () => undefined,
        off: () => undefined,
        once: () => undefined,
        start: () => undefined,
        image: (key: string) => images.push(key),
      },
    };
    const scene = new Proxy(anything() as object, {
      get: (target, prop) => (prop in overrides ? overrides[prop] : Reflect.get(target, prop)),
    }) as never;
    const fight = fieldCombatOnScene(scene, ArtLibrary.empty({ warn: () => {} }), anything(), {
      selfAnim: () => undefined,
      selfAt: () => undefined,
      bodyOf: () => undefined,
    });

    fight.sync({ current_player: null, other_players: [], monsters: [demon("idle")] as never, projectiles: [] });

    expect(images).toEqual(
      Object.keys(manifest.atlases)
        .filter((atlas) => atlas.startsWith("blood_demon-"))
        .map(atlasTextureKey),
    );
    expect(images.length).toBeGreaterThan(0);
  });
});

describe("fieldCombatOnScene: what the field sounds (FS-AND39 R2, R4)", () => {
  function soundingField() {
    const sounds = { play: vi.fn() };
    const fight = fieldCombatOnScene(anything(), ArtLibrary.empty({ warn: () => {} }), anything(), {
      selfAnim: () => undefined,
      selfAt: () => undefined,
      bodyOf: () => undefined,
      sounds,
    });
    return { fight, sounds };
  }

  it("should play hit_monster when a shown monster's health drops, and nothing on first sight", () => {
    const { fight, sounds } = soundingField();
    const state = (health: number) =>
      fight.sync({
        current_player: null,
        other_players: [],
        monsters: [{ ...boar("b1", 1000), current_health: health }] as never,
        projectiles: [],
      });
    state(20);
    expect(sounds.play).not.toHaveBeenCalled();
    state(12);
    expect(sounds.play.mock.calls).toEqual([["hit_monster"]]);
  });

  it.each([
    ["warrior", "dash"],
    ["mage", "triple_fireball"],
    ["mercenary", "parry"],
  ])("should play a %s's right-click ability as %s", (cls, effect) => {
    const { fight, sounds } = soundingField();
    fight.sync({ current_player: me(200, 100, cls) as never, other_players: [], monsters: [], projectiles: [] });
    fight.cast("special", { x: 400, y: 500 });
    expect(sounds.play.mock.calls).toEqual([[effect]]);
  });

  // the fired release's report is PlayerCombat's (playerCombat.test.ts); here, the draw is silent
  it("should play nothing on an archer's press, which only begins the draw", () => {
    const { fight, sounds } = soundingField();
    const stamina = { resource: { kind: "stamina", current: 100, max: 100, ability_cost: 25 } };
    fight.sync({ current_player: me(200, 100, "archer", stamina) as never, other_players: [], monsters: [], projectiles: [] });
    fight.cast("special", { x: 400, y: 500 });
    expect(sounds.play).not.toHaveBeenCalled();
  });

  it("should play nothing for a mage's primary fireball", () => {
    const { fight, sounds } = soundingField();
    fight.sync({ current_player: me(200, 100, "mage") as never, other_players: [], monsters: [], projectiles: [] });
    fight.cast("primary", { x: 400, y: 500 });
    expect(sounds.play).not.toHaveBeenCalled();
  });
});
