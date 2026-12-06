import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BASE_MOVE_SPEED } from "@/data/pace";
import type { Facing8 } from "@/render/iso/facing";
import {
  CHARACTER_ANIMATIONS,
  MAX_WALK_SCALE,
  RUN_PACE,
  WALK_PACE,
  characterSheet,
  figureLayers,
  selectAnimation,
  wireChoices,
  type AnimationChoice,
  type CharacterState,
} from "./animationSelect";
import type { ArtManifest } from "./manifest";
import { RACE_APPEARANCE, RACE_IDS } from "@/data/raceAppearance";
import { ROLL_DURATION_MS } from "@/render/world/rollPrediction";

const still = { vx: 0, vy: 0 };
const state = (fields: Partial<CharacterState>): CharacterState => ({
  velocity: still,
  facing: "se",
  attacking: false,
  dead: false,
  ...fields,
});

describe("selectAnimation", () => {
  it.each<[string, Partial<CharacterState>, Omit<AnimationChoice, "timeScale">]>([
    [
      "idle keeps the facing it had",
      { facing: "sw" },
      { animation: "idle", facing: "sw", direction: 3 },
    ],
    [
      "a drift below walking speed is still idle",
      { velocity: { vx: 5, vy: 0 }, facing: "n" },
      { animation: "idle", facing: "n", direction: 6 },
    ],
    [
      "walking east",
      { velocity: { vx: 200, vy: 0 } },
      { animation: "walk", facing: "e", direction: 0 },
    ],
    [
      "walking south",
      { velocity: { vx: 0, vy: 200 } },
      { animation: "walk", facing: "s", direction: 2 },
    ],
    [
      "walking north-west",
      { velocity: { vx: -141, vy: -141 } },
      { animation: "walk", facing: "nw", direction: 5 },
    ],
    [
      "attacking while idle faces the aim",
      { attacking: true, aim: { x: 0, y: -50 } },
      { animation: "attack", facing: "n", direction: 6 },
    ],
    [
      "attacking while walking, with no aim, faces the way it walks",
      { attacking: true, velocity: { vx: 200, vy: 0 } },
      { animation: "attack", facing: "e", direction: 0 },
    ],
    [
      "attacking while walking faces the aim over the walk",
      { attacking: true, velocity: { vx: 200, vy: 0 }, aim: { x: -30, y: 30 } },
      { animation: "attack", facing: "sw", direction: 3 },
    ],
    [
      "dead wins over an attack on the move",
      { dead: true, attacking: true, facing: "w", velocity: { vx: 200, vy: 0 } },
      { animation: "death", facing: "w", direction: 4 },
    ],
    [
      "holding an aim stands idle turned to it (FS-JTNPR req 10)",
      { facing: "se", holding: { x: -50, y: 0 } },
      { animation: "idle", facing: "w", direction: 4 },
    ],
    [
      "holding an aim stays idle, turned to it, while the body still eases to a stop",
      { velocity: { vx: 200, vy: 0 }, holding: { x: 0, y: -50 } },
      { animation: "idle", facing: "n", direction: 6 },
    ],
    [
      "an attack plays over a held aim",
      { attacking: true, aim: { x: 0, y: 50 }, holding: { x: -50, y: 0 } },
      { animation: "attack", facing: "s", direction: 2 },
    ],
    [
      "a held aim on the player's own footprint keeps the facing",
      { facing: "ne", holding: { x: 0, y: 0 } },
      { animation: "idle", facing: "ne", direction: 7 },
    ],
    [
      "guarding stands in the parry clip, keeping the facing (FS-MAMHR §G.35)",
      { facing: "nw", guarding: true },
      { animation: "parry", facing: "nw", direction: 5 },
    ],
    [
      "guarding while walking holds the guard over the walk, turned the way it goes (§C.13)",
      { guarding: true, velocity: { vx: 0, vy: 200 } },
      { animation: "parry", facing: "s", direction: 2 },
    ],
    [
      "a swing started inside the stance plays over the guard",
      { guarding: true, attacking: true, aim: { x: 50, y: 0 } },
      { animation: "attack", facing: "e", direction: 0 },
    ],
    [
      "dead wins over a guard",
      { dead: true, guarding: true, facing: "w" },
      { animation: "death", facing: "w", direction: 4 },
    ],
    [
      "dead plays death and never turns",
      { dead: true, facing: "w", velocity: { vx: 200, vy: 0 } },
      { animation: "death", facing: "w", direction: 4 },
    ],
    [
      "dead wins over a held aim",
      { dead: true, facing: "w", holding: { x: 50, y: 0 } },
      { animation: "death", facing: "w", direction: 4 },
    ],
    [
      "dead wins over an attack",
      { dead: true, attacking: true, facing: "ne", aim: { x: 0, y: 50 } },
      { animation: "death", facing: "ne", direction: 7 },
    ],
  ])("%s", (_name, fields, want) => {
    const got = selectAnimation(state(fields));
    expect({
      animation: got.animation,
      facing: got.facing,
      direction: got.direction,
    }).toEqual(want);
  });

  it("should scale the walk to the speed drawn, so feet do not slide", () => {
    const got = selectAnimation(state({ velocity: { vx: 200, vy: 0 } }));
    expect(got.timeScale).toBeCloseTo(200 / WALK_PACE);
  });

  it("should walk at the paced base walk with its feet planted: the stride covers the speed drawn (FS-TAGWA R11)", () => {
    const got = selectAnimation(state({ velocity: { vx: BASE_MOVE_SPEED, vy: 0 } }));
    expect(got.animation).toBe("walk");
    expect(got.timeScale * WALK_PACE).toBeCloseTo(BASE_MOVE_SPEED);
    expect(got.timeScale).toBeLessThan(MAX_WALK_SCALE);
  });

  it("should scale a diagonal walk by its full speed, not one axis", () => {
    const got = selectAnimation(state({ velocity: { vx: 120, vy: 160 } }));
    expect(got.timeScale).toBeCloseTo(200 / WALK_PACE);
  });

  it("should cap the walk's playback for a burst like a dash", () => {
    const got = selectAnimation(state({ velocity: { vx: 2000, vy: 0 } }));
    expect(got.timeScale).toBe(MAX_WALK_SCALE);
  });

  it.each<[string, Partial<CharacterState>]>([
    ["idle", {}],
    ["attack", { attacking: true }],
    ["death", { dead: true }],
    ["parry", { guarding: true, velocity: { vx: 200, vy: 0 } }],
  ])("should play %s at its authored rate", (_name, fields) => {
    expect(selectAnimation(state(fields)).timeScale).toBe(1);
  });
});

describe("selectAnimation: a rolling body (FS-7P736 R15)", () => {
  const west = { x: -1, y: 0 };
  it.each<[string, Partial<CharacterState>, Omit<AnimationChoice, "timeScale">]>([
    [
      "a sheet with the roll clip plays it, turned to the roll",
      { rolling: west, roll: true, facing: "se" },
      { animation: "roll", facing: "w", direction: 4 },
    ],
    [
      "a sheet without it strides its walk turned to the roll, under the in-code tumble",
      { rolling: west, facing: "se", run: true, velocity: { vx: -500, vy: 0 } },
      { animation: "walk", facing: "w", direction: 4 },
    ],
    [
      "the roll plays over an attack and its aim",
      { rolling: west, roll: true, attacking: true, aim: { x: 0, y: 50 } },
      { animation: "roll", facing: "w", direction: 4 },
    ],
    [
      "the roll plays over a guard and a held aim",
      { rolling: { x: 0, y: 1 }, roll: true, guarding: true, holding: { x: 50, y: 0 } },
      { animation: "roll", facing: "s", direction: 2 },
    ],
    [
      "the roll faces its own way, not the eased motion's",
      { rolling: { x: 0, y: -1 }, roll: true, velocity: { vx: 300, vy: 0 } },
      { animation: "roll", facing: "n", direction: 6 },
    ],
    ["death plays over a roll", { dead: true, rolling: west, roll: true, facing: "e" }, { animation: "death", facing: "e", direction: 0 }],
    ["the roll clip alone never rolls a body that is not rolling", { roll: true, facing: "sw" }, { animation: "idle", facing: "sw", direction: 3 }],
  ])("%s", (_name, fields, want) => {
    const got = selectAnimation(state(fields));
    expect({ animation: got.animation, facing: got.facing, direction: got.direction }).toEqual(want);
  });

  it("should play the roll, and the stride under the tumble, at their authored rate whatever speed is drawn", () => {
    const fast = { vx: -500, vy: 0 };
    expect(selectAnimation(state({ rolling: { x: -1, y: 0 }, roll: true, velocity: fast })).timeScale).toBe(1);
    expect(selectAnimation(state({ rolling: { x: -1, y: 0 }, velocity: fast })).timeScale).toBe(1);
  });
});

describe("selectAnimation: the run, and the standing attack on the move (FS-JS7C8)", () => {
  const north = { vx: 0, vy: -90 };
  const south = { vx: 0, vy: 90 };
  const east = { vx: 90, vy: 0 };
  const southEast = { vx: 64, vy: 64 };
  const southWest = { vx: -64, vy: 64 };
  const aimNorth = { x: 0, y: -50 };
  const aimNorthEast = { x: 35, y: -35 };
  /** A class sheet: every class carries `run` (FS-JS7C8 §A), and none an attack on the move. */
  const full = { run: true };
  /** Attacking, as a swing on the move is told. */
  const swinging = (aim: { x: number; y: number }, velocity: { vx: number; vy: number }) => ({
    attacking: true,
    aim,
    velocity,
  });

  it.each<[string, Partial<CharacterState>, Omit<AnimationChoice, "timeScale">]>([
    [
      "attacking while moving more than 90° from the aim plays the standing attack turned to the aim, never a backward step (FS-JS7C8 § Change: The knight's sprint R155)",
      { ...swinging(aimNorth, south), ...full },
      { animation: "attack", facing: "n", direction: 6 },
    ],
    [
      "attacking while moving at 135° from the aim plays the standing attack (R155)",
      { ...swinging(aimNorth, southWest), ...full },
      { animation: "attack", facing: "n", direction: 6 },
    ],
    [
      "a diagonal aim at 90° from the movement plays the standing attack turned to the aim (R155)",
      { ...swinging(aimNorthEast, southEast), ...full },
      { animation: "attack", facing: "ne", direction: 7 },
    ],
    [
      "attacking while moving toward the aim plays the standing attack turned to the aim (FS-JS7C8 § Change: The knight's sprint R155)",
      { ...swinging(aimNorth, north), run: true },
      { animation: "attack", facing: "n", direction: 6 },
    ],
    [
      "attacking while moving at 90° from the aim plays the standing attack turned to the aim (R155)",
      { ...swinging(aimNorth, east), run: true },
      { animation: "attack", facing: "n", direction: 6 },
    ],
    [
      "a sheet with run and no attack on the move plays the whole attack, turned to the aim, while attacking on the move (the archer's, FS-JS7C8 R80)",
      { ...swinging(aimNorth, south), run: true },
      { animation: "attack", facing: "n", direction: 6 },
    ],
    [
      "a sheet with run and no attack on the move runs turned to its movement when not attacking (R80)",
      { velocity: south, facing: "n", run: true },
      { animation: "run", facing: "s", direction: 2 },
    ],
    [
      "the mercenary's sheet (parry and run, no attack on the move) plays the whole attack turned to the aim while attacking on the move (FS-JS7C8 § Change: The mercenary's sprint and trailing sword R107, R108)",
      { ...swinging(aimNorth, south), run: true },
      { animation: "attack", facing: "n", direction: 6 },
    ],
    [
      "the mercenary's sheet plays the parry while guarding on the move, turned the way he goes (R108)",
      { guarding: true, velocity: south, facing: "w", run: true },
      { animation: "parry", facing: "s", direction: 2 },
    ],
    [
      "the mercenary's sheet runs turned to its movement when neither attacking nor guarding (R108)",
      { velocity: south, facing: "n", run: true },
      { animation: "run", facing: "s", direction: 2 },
    ],
    [
      "the wizard's sheet (run, no attack on the move) plays the standing cast turned to the aim while attacking on the move (FS-JS7C8 § Change: The wizard's sprint and pointed cast R131, R132)",
      { ...swinging(aimNorthEast, southWest), run: true },
      { animation: "attack", facing: "ne", direction: 7 },
    ],
    [
      "the wizard's sheet runs turned to her movement when not attacking (R132)",
      { velocity: east, facing: "n", run: true },
      { animation: "run", facing: "e", direction: 0 },
    ],
    [
      "attacking while standing is the whole-body attack",
      { attacking: true, aim: aimNorth, ...full },
      { animation: "attack", facing: "n", direction: 6 },
    ],
    [
      "moving and not attacking runs turned to its movement (R4)",
      { velocity: south, facing: "n", ...full },
      { animation: "run", facing: "s", direction: 2 },
    ],
    [
      "moving and not attacking never steps back, whatever it last faced (R45)",
      { velocity: { vx: 0, vy: 200 }, facing: "n", ...full },
      { animation: "run", facing: "s", direction: 2 },
    ],
    [
      "a sheet without run walks turned to its movement, as today (R4)",
      { velocity: south, facing: "n" },
      { animation: "walk", facing: "s", direction: 2 },
    ],
    [
      "standing keeps the last facing (R22)",
      { facing: "w", ...full },
      { animation: "idle", facing: "w", direction: 4 },
    ],
    [
      "the merc's guard plays the way he is going (R24)",
      { guarding: true, velocity: south, facing: "w", ...full },
      { animation: "parry", facing: "s", direction: 2 },
    ],
    [
      "death keeps the facing it fell in (R24)",
      { dead: true, facing: "ne", velocity: south, ...full },
      { animation: "death", facing: "ne", direction: 7 },
    ],
    [
      "a Shadow Shot hold turns to the held aim (R24)",
      { holding: { x: 50, y: 0 }, velocity: south, ...full },
      { animation: "idle", facing: "e", direction: 0 },
    ],
  ])("%s", (_name, fields, want) => {
    const got = selectAnimation(state(fields));
    expect({ animation: got.animation, facing: got.facing, direction: got.direction }).toEqual(want);
  });

  it.each<[string, Partial<CharacterState>]>([
    ["stepping away from the aim", { ...swinging(aimNorth, south), ...full }],
    ["at 90° from the aim", { ...swinging(aimNorth, east), ...full }],
  ])("should play the attack on the move, %s, at its authored rate (R155)", (_name, fields) => {
    expect(selectAnimation(state(fields))).toMatchObject({ animation: "attack", timeScale: 1 });
  });

  it("should play the run at the speed drawn over RUN_PACE, its feet planted at the paced base walk (R4, FS-TAGWA R11)", () => {
    const got = selectAnimation(state({ velocity: { vx: 0, vy: -BASE_MOVE_SPEED }, ...full }));
    expect(got.animation).toBe("run");
    expect(got.timeScale * RUN_PACE).toBeCloseTo(BASE_MOVE_SPEED);
  });

  it("should play the run at speed / RUN_PACE on a sheet with run and no attack on the move (the archer's, R80)", () => {
    const got = selectAnimation(state({ velocity: { vx: 0, vy: -200 }, run: true }));
    expect(got.animation).toBe("run");
    expect(got.timeScale).toBeCloseTo(200 / RUN_PACE);
  });

  it("should play the wizard's sprint at speed / RUN_PACE and her cast at its authored rate on the move (FS-JS7C8 § Change: The wizard's sprint and pointed cast R132)", () => {
    const run = selectAnimation(state({ velocity: { vx: 200, vy: 0 }, run: true }));
    expect([run.animation, run.timeScale]).toEqual(["run", 200 / RUN_PACE]);
    const cast = selectAnimation(state({ ...swinging(aimNorth, { vx: 200, vy: 0 }), run: true }));
    expect([cast.animation, cast.timeScale]).toEqual(["attack", 1]);
  });

  it("should cap the run's playback as the walk's for a burst", () => {
    expect(selectAnimation(state({ velocity: { vx: 2000, vy: 0 }, ...full })).timeScale).toBe(MAX_WALK_SCALE);
  });

  it("should keep a sheet without run walking at speed / WALK_PACE, as today", () => {
    const got = selectAnimation(state({ velocity: { vx: 0, vy: 200 } }));
    expect(got.timeScale).toBeCloseTo(200 / WALK_PACE);
  });

  it("should keep the run's pace inside the band it is keyed to (R3)", () => {
    expect(RUN_PACE).toBeGreaterThanOrEqual(180);
    expect(RUN_PACE).toBeLessThanOrEqual(220);
  });

  it("should never choose a standalone backward step, moving any way, attacking or not (R45)", () => {
    for (const velocity of [north, south, east, southEast, southWest])
      for (const attacking of [false, true])
        for (const facing of ["n", "s", "e", "w"] as Facing8[])
          expect(selectAnimation(state({ velocity, attacking, aim: aimNorth, facing, ...full })).animation).not.toBe(
            "backpedal",
          );
  });
});

describe("selectAnimation: the Berserker's off hand (FS-1J1CB §D R29)", () => {
  const south = { vx: 0, vy: 90 };
  const east = { vx: 90, vy: 0 };
  const aimNorth = { x: 0, y: -50 };
  /** The Berserker's sheet: the class clips, and the off-hand swing is the one running. */
  const offhand = { run: true, offhand: true };

  it.each<[string, Partial<CharacterState>, Omit<AnimationChoice, "timeScale">]>([
    [
      "an off-hand swing standing plays attack_offhand, turned to the aim",
      { attacking: true, aim: aimNorth, ...offhand },
      { animation: "attack_offhand", facing: "n", direction: 6 },
    ],
    [
      "an off-hand swing on the move plays attack_offhand, turned to the aim (FS-JS7C8 § Change: The knight's sprint R155)",
      { attacking: true, aim: aimNorth, velocity: east, ...offhand },
      { animation: "attack_offhand", facing: "n", direction: 6 },
    ],
    [
      "an off-hand swing stepping back from its aim plays attack_offhand, turned to the aim (R155)",
      { attacking: true, aim: aimNorth, velocity: south, ...offhand },
      { animation: "attack_offhand", facing: "n", direction: 6 },
    ],
    [
      "the hand only picks a swing clip: running between swings is the run",
      { velocity: south, ...offhand },
      { animation: "run", facing: "s", direction: 2 },
    ],
    [
      "the hand only picks a swing clip: death is death",
      { dead: true, attacking: true, facing: "ne", ...offhand },
      { animation: "death", facing: "ne", direction: 7 },
    ],
    [
      "a right-hand swing plays attack, as on every sheet",
      { attacking: true, aim: aimNorth, ...offhand, offhand: false },
      { animation: "attack", facing: "n", direction: 6 },
    ],
  ])("%s", (_name, fields, want) => {
    const got = selectAnimation(state(fields));
    expect({ animation: got.animation, facing: got.facing, direction: got.direction }).toEqual(want);
  });
});

describe("characterSheet", () => {
  it.each<[string | undefined, string]>([
    ["warrior", "char_knight_base"],
    ["mage", "char_wizard_base"],
    ["archer", "char_archer_base"],
    ["Archer", "char_archer_base"],
    // FS-MAMHR §H.42: the approved Mercenary sheet, no longer the knight's
    ["mercenary", "char_mercenary_base"],
    ["Mercenary", "char_mercenary_base"],
    ["", "char_knight_base"],
    ["necromancer", "char_knight_base"],
    [undefined, "char_knight_base"],
  ])("should draw class %s from %s", (cls, sheet) => {
    expect(characterSheet(cls)).toBe(sheet);
  });

  // FS-1J1CB R15-R17: a spec look's sheet, where the manifest has it
  describe("with a specialization", () => {
    const baked = (...sheets: string[]) => (name: string) => sheets.includes(name);

    it("should draw a Berserker from the look's sheet when the manifest has it", () => {
      expect(characterSheet("warrior", "berserker", baked("char_knight_berserker"))).toBe("char_knight_berserker");
      expect(characterSheet("Warrior", "berserker", baked("char_knight_berserker"))).toBe("char_knight_berserker");
    });

    it("should draw the base sheet while the look is not in the manifest (R16)", () => {
      expect(characterSheet("warrior", "berserker", baked("char_knight_guardian"))).toBe("char_knight_base");
      expect(characterSheet("warrior", "berserker")).toBe("char_knight_base");
    });

    it.each([
      ["mage", "spellwarden", "char_wizard_spellwarden"],
      ["mage", "pyromancer", "char_wizard_pyromancer"],
      ["archer", "hunter", "char_archer_hunter"],
      ["archer", "shadow_ranger", "char_archer_shadow_ranger"],
      ["mercenary", "duelist", "char_mercenary_duelist"],
      ["mercenary", "sellsword", "char_mercenary_sellsword"],
      ["warrior", "guardian", "char_knight_guardian"],
    ])("should name %s's %s look %s", (cls, spec, sheet) => {
      expect(characterSheet(cls, spec, () => true)).toBe(sheet);
    });

    it.each<[string | undefined, string | undefined, string]>([
      ["warrior", "spellwarden", "char_knight_base"],
      ["mage", "berserker", "char_wizard_base"],
      ["warrior", "warlock", "char_knight_base"],
      ["warrior", "toString", "char_knight_base"],
      ["warrior", "", "char_knight_base"],
      ["warrior", undefined, "char_knight_base"],
      ["necromancer", "berserker", "char_knight_base"],
      [undefined, "berserker", "char_knight_base"],
    ])("should draw class %s with spec %s from the base, %s", (cls, spec, sheet) => {
      expect(characterSheet(cls, spec, () => true)).toBe(sheet);
    });
  });
});

// FS-4X983 R21, R22, R44: one rule for a figure's layers, its fallbacks silent
describe("figureLayers", () => {
  const MERC_BODY = "char_mercenary_base_m";
  const MERC_HEAD = "head_mercenary_base_m_human_tied";
  /** Today's manifest, as far as players go: the whole figures, and the mercenary's one layered pair. */
  const today = new Set([
    ...["knight", "wizard", "archer", "mercenary"].map((stem) => `char_${stem}_base`),
    "char_knight_berserker",
    "char_mercenary_duelist",
    MERC_BODY,
    MERC_HEAD,
  ]);
  const baked = (...more: string[]) => (sheet: string) => today.has(sheet) || more.includes(sheet);
  const layers = (who: Parameters<typeof figureLayers>[0], extra: string[] = []) => {
    const { body, head } = figureLayers(who, baked(...extra));
    return head ? `${body} + ${head}` : body;
  };
  const merc = `${MERC_BODY} + ${MERC_HEAD}`;

  it.each<[string, Parameters<typeof figureLayers>[0], string[], string]>([
    // the backfilled mercenary: Human, male, tied at the nape (FS-KHVYR R10)
    ["absent fields", { class: "mercenary" }, [], merc],
    ["the backfill spelled out", { class: "mercenary", race: "human", gender: "male", appearance: { hairstyle: 1, hairColour: 2, skinShade: 1 } }, [], merc],
    // a hairstyle not yet baked draws the race's default, the stand-in (R27)
    ["Human cropped, not baked", { class: "mercenary", race: "human", gender: "male", appearance: { hairstyle: 0 } }, [], merc],
    ["Human cropped, baked", { class: "mercenary", race: "human", gender: "male", appearance: { hairstyle: 0 } }, ["head_mercenary_base_m_human_cropped"], `${MERC_BODY} + head_mercenary_base_m_human_cropped`],
    ["an out-of-range hairstyle", { class: "mercenary", appearance: { hairstyle: 7 } }, ["head_mercenary_base_m_human_cropped"], merc],
    ["a negative index", { class: "mercenary", appearance: { hairstyle: -1 } }, [], merc],
    ["a fractional index", { class: "mercenary", appearance: { hairstyle: 0.5 } }, [], merc],
    // no race's head but Human's is baked yet: theirs draw Human's default, as today
    ["an orc", { class: "mercenary", race: "orc", gender: "male" }, [], merc],
    ["a dusk elf", { class: "mercenary", race: "dusk_elf", gender: "male", appearance: { hairstyle: 2 } }, [], merc],
    ["an erfanthan", { class: "mercenary", race: "erfanthan", gender: "male" }, [], merc],
    ["an unknown race", { class: "mercenary", race: "gnome", gender: "male" }, [], merc],
    // the slugs are the one per-race table's (R16): a race's own head once baked
    ["an orc, his head baked", { class: "mercenary", race: "orc", gender: "male" }, ["head_mercenary_base_m_orc_scalp_lock"], `${MERC_BODY} + head_mercenary_base_m_orc_scalp_lock`],
    ["an unknown gender", { class: "mercenary", gender: "other" }, [], merc],
    // a look with no layered bake draws its whole figure (R44)
    ["a female mercenary", { class: "mercenary", gender: "female" }, [], "char_mercenary_base"],
    ["the warrior", { class: "warrior" }, [], "char_knight_base"],
    ["the mage, her gender today", { class: "mage" }, [], "char_wizard_base"],
    ["a female mercenary once baked", { class: "mercenary", gender: "female" }, ["char_mercenary_base_f", "head_mercenary_base_f_human_long"], "char_mercenary_base_f + head_mercenary_base_f_human_long"],
    ["a mage's own backfilled hair", { class: "mage" }, ["char_wizard_base_f", "head_wizard_base_f_human_long", "head_wizard_base_f_human_tied"], "char_wizard_base_f + head_wizard_base_f_human_long"],
    ["the archer's backfilled tied hair", { class: "archer" }, ["char_archer_hunter_f", "head_archer_hunter_f_human_tied"], "char_archer_base"],
    ["a body with no head of its own", { class: "warrior" }, ["char_knight_base_m"], "char_knight_base"],
    // a gear look's head is one per race and gender (R4)
    ["the helmed knight", { class: "warrior", race: "orc" }, ["char_knight_base_m", "head_knight_base_m_orc"], "char_knight_base_m + head_knight_base_m_orc"],
    ["the helmed knight, his race not baked", { class: "warrior", race: "orc" }, ["char_knight_base_m", "head_knight_base_m_human"], "char_knight_base_m + head_knight_base_m_human"],
    // spec looks: the look's layers once in, else its whole figure, else the base (FS-1J1CB R16, R21)
    ["a Duelist, whole", { class: "mercenary", specialization: "duelist" }, [], "char_mercenary_duelist"],
    ["a Duelist, layered", { class: "mercenary", specialization: "duelist" }, ["char_mercenary_duelist_m", "head_mercenary_duelist_m_human_tied"], "char_mercenary_duelist_m + head_mercenary_duelist_m_human_tied"],
    ["a Sellsword not baked", { class: "mercenary", specialization: "sellsword" }, [], merc],
    ["another class's spec", { class: "mercenary", specialization: "berserker" }, [], merc],
    ["a Berserker, whole", { class: "warrior", specialization: "berserker" }, [], "char_knight_berserker"],
  ])("%s", (_case, who, extra, drawn) => {
    expect(layers(who, extra)).toBe(drawn);
  });

  it("should draw the class's base whole figure when nothing is baked", () => {
    expect(figureLayers({ class: "mercenary", specialization: "duelist", race: "orc" })).toEqual({
      body: "char_mercenary_base",
      recolour: { race: "orc", gender: "male", appearance: { hairstyle: 0, hairColour: 0, skinShade: 1 } },
    });
  });

  // the recolour's keys: R22's fallbacks per pick, the race's R40 defaults where the class's do not apply
  it.each<[string, Parameters<typeof figureLayers>[0], object]>([
    ["absent: the class's backfill", { class: "warrior" }, { race: "human", gender: "male", appearance: { hairstyle: 0, hairColour: 2, skinShade: 1 } }],
    ["absent: the mage's", { class: "mage" }, { race: "human", gender: "female", appearance: { hairstyle: 2, hairColour: 2, skinShade: 1 } }],
    ["an orc woman's defaults", { class: "warrior", race: "orc", gender: "female" }, { race: "orc", gender: "female", appearance: { hairstyle: 1, hairColour: 0, skinShade: 1 } }],
    ["each pick on its own", { class: "archer", race: "dusk_elf", appearance: { hairstyle: 2, hairColour: 9, skinShade: 0 } }, { race: "dusk_elf", gender: "female", appearance: { hairstyle: 2, hairColour: 0, skinShade: 0 } }],
    ["an unknown race's picks", { class: "mercenary", race: "gnome", appearance: { hairColour: 3, skinShade: 3 } }, { race: "human", gender: "male", appearance: { hairstyle: 1, hairColour: 3, skinShade: 1 } }],
    ["an erfanthan man's", { class: "mage", race: "erfanthan", gender: "male", appearance: { skinShade: 2 } }, { race: "erfanthan", gender: "male", appearance: { hairstyle: 0, hairColour: 0, skinShade: 2 } }],
  ])("should key the recolour for %s", (_case, who, recolour) => {
    expect(figureLayers(who, baked()).recolour).toEqual(recolour);
  });

  it("should name the race a head was baked for: the figure's own, or Human's under the stand-in", () => {
    const orc = { class: "mercenary", race: "orc", gender: "male" };
    expect(figureLayers(orc, baked("head_mercenary_base_m_orc_scalp_lock")).headRace).toBe("orc");
    expect(figureLayers(orc, baked()).headRace).toBe("human");
  });

  it("should read a state entry's snake_case choices, absent staying absent", () => {
    expect(wireChoices({ race: "orc", gender: "female", appearance: { hairstyle: 2, hair_colour: 1, skin_shade: 0 } })).toEqual({
      race: "orc",
      gender: "female",
      appearance: { hairstyle: 2, hairColour: 1, skinShade: 0 },
    });
    expect(wireChoices({})).toEqual({ race: undefined, gender: undefined, appearance: undefined });
  });

  // the creator's preview (FS-4X983 R34): the bareheaded preview body where one is baked, else the base look
  it.each<[string, Parameters<typeof figureLayers>[0], string[], string]>([
    ["the male knight", { class: "warrior", bareheaded: true }, ["char_knight_base_m", "head_knight_base_m_human", "char_knight_preview_m", "head_knight_preview_m_human_cropped"], "char_knight_preview_m + head_knight_preview_m_human_cropped"],
    ["the male knight, his preview not in", { class: "warrior", bareheaded: true }, ["char_knight_base_m", "head_knight_base_m_human"], "char_knight_base_m + head_knight_base_m_human"],
    ["the female knight, bareheaded already", { class: "warrior", gender: "female", bareheaded: true }, ["char_knight_base_f", "head_knight_base_f_human_long"], "char_knight_base_f + head_knight_base_f_human_long"],
    ["a spec look, its preview first", { class: "warrior", specialization: "berserker", bareheaded: true }, ["char_knight_preview_m", "head_knight_preview_m_human_cropped"], "char_knight_preview_m + head_knight_preview_m_human_cropped"],
  ])("should draw %s bareheaded", (_case, who, extra, drawn) => {
    expect(layers(who, extra)).toBe(drawn);
  });

  it("should draw every class, gender, race and hairstyle bareheaded on the shipped manifest, hair on and both layers aligned at ×1.5 (R34)", () => {
    const manifest = JSON.parse(readFileSync(join(__dirname, "../../../public/art/manifest.json"), "utf8")) as ArtManifest;
    const lists = (sheet: string) => Object.hasOwn(manifest.sheets, sheet);
    const problems: string[] = [];
    for (const playerClass of ["warrior", "mage", "archer", "mercenary"])
      for (const gender of ["male", "female"])
        for (const race of RACE_IDS)
          RACE_APPEARANCE[race].hairstyles.forEach((slug, hairstyle) => {
            const at = `${playerClass} ${gender} ${race} ${slug}`;
            const { body, head } = figureLayers({ class: playerClass, gender, race, appearance: { hairstyle }, bareheaded: true }, lists);
            if (!head) return void problems.push(`${at}: ${body} has no head`);
            // a hair-on head is named for its race and hairstyle; a gear look's (helm or cowl) for its race alone (R4, R11)
            if (!head.endsWith(`_${race}_${slug}`)) problems.push(`${at}: ${head} is not ${slug}, hair on`);
            const [b, h] = [manifest.sheets[body], manifest.sheets[head]];
            if (b.scale !== 1.5 || h.scale !== 1.5) problems.push(`${at}: not at ×1.5`);
            if (b.frameWidth !== h.frameWidth || b.frameHeight !== h.frameHeight || b.anchor.x !== h.anchor.x || b.anchor.y !== h.anchor.y)
              problems.push(`${at}: ${head} not aligned on ${body}`);
            // every facing stands: the idle has a drawn frame in each of the eight
            for (const sheet of [body, head])
              manifest.sheets[sheet].animations.idle.frames.forEach((frames, d) => {
                if (frames.every((f) => f.empty)) problems.push(`${at}: ${sheet} idle facing ${d} empty`);
              });
          });
    expect(problems).toEqual([]);
  });

  it("should resolve the shipped manifest's mercenary to its layered pair", () => {
    const manifest = JSON.parse(readFileSync(join(__dirname, "../../../public/art/manifest.json"), "utf8")) as ArtManifest;
    const { body, head } = figureLayers({ class: "mercenary" }, (sheet) => Object.hasOwn(manifest.sheets, sheet));
    expect([body, head]).toEqual([MERC_BODY, MERC_HEAD]);
    expect(manifest.sheets[MERC_HEAD].body).toBe(MERC_BODY);
  });
});

describe("the shipped character sheets", () => {
  const manifest = JSON.parse(
    readFileSync(join(__dirname, "../../../public/art/manifest.json"), "utf8"),
  ) as ArtManifest;

  it.each(["warrior", "mage", "archer", "mercenary"])(
    "should give %s every animation the selector picks, 8-way",
    (cls) => {
      const sheet = manifest.sheets[characterSheet(cls)];
      expect(sheet?.directions).toBe(8);
      for (const animation of CHARACTER_ANIMATIONS)
        expect(sheet.animations[animation], animation).toBeDefined();
      // idle and walk loop; attack and death play once and hold the last frame
      expect(sheet.animations.idle.loop).toBe(true);
      expect(sheet.animations.walk.loop).toBe(true);
      expect(sheet.animations.attack.loop).toBe(false);
      expect(sheet.animations.death.loop).toBe(false);
    },
  );

  const CLASSES = ["warrior", "mage", "archer", "mercenary"];
  const CLASS_SHEETS = CLASSES.map((cls) => characterSheet(cls));
  // a spec look is its class's figure re-dressed, on the class's clips, scale and trim (FS-1J1CB R9, R15)
  // (a layered figure's body sheet, FS-4X983 R11, is no look)
  const LOOK_SHEETS = Object.keys(manifest.sheets).filter((name) => /^char_(knight|archer|wizard|mercenary)_(?!base$)(?!.*_[mf]$)/.test(name));
  const CLASS_OR_LOOK = [...CLASS_SHEETS, ...LOOK_SHEETS];

  // the archer's sheets dropped theirs with her sprint (FS-JS7C8 § Change: The archer's sprint and
  // low-ready bow R79), the mercenary's with his (§ Change: The mercenary's sprint and trailing
  // sword R107), the wizard's with hers (§ Change: The wizard's sprint and pointed cast R131), and
  // the knight's, the last, with his (§ Change: The knight's sprint, and the attack-on-the-move
  // clips retired R149)
  it("should give no sheet an attack on the move: no walk_attack, backpedal_attack or off-hand twin of either (FS-JS7C8 § Change: The knight's sprint, and the attack-on-the-move clips retired R149)", () => {
    for (const [name, sheet] of Object.entries(manifest.sheets))
      for (const clip of ["walk_attack", "backpedal_attack", "walk_attack_offhand", "backpedal_attack_offhand"])
        expect(sheet.animations, `${name} ${clip}`).not.toHaveProperty(clip);
  });

  /** A class's looks' layered body sheets in both genders (FS-4X983 R1, R11). */
  const layeredBodies = (stem: string, looks: string[]) => looks.flatMap((look) => ["m", "f"].map((g) => `char_${stem}_${look}_${g}`));

  it("should give the archer and her looks her five clips alone: no walk_attack and no backpedal_attack (FS-JS7C8 § Change: The archer's sprint and low-ready bow R79)", () => {
    const hers = Object.keys(manifest.sheets).filter((name) => name.startsWith("char_archer_") && !name.includes("_preview_"));
    // and her looks' layered body sheets, both genders (FS-4X983 R1), on her clips
    expect(hers.sort()).toEqual(["char_archer_base", "char_archer_hunter", "char_archer_shadow_ranger", ...layeredBodies("archer", ["base", "hunter", "shadow_ranger"])].sort());
    for (const name of hers) {
      const { animations, scale, trimmed } = manifest.sheets[name];
      expect(Object.keys(animations), name).toEqual(["idle", "walk", "attack", "death", "run", "roll"]);
      expect([scale, trimmed], name).toEqual([1.5, true]);
      // her sprint: 8 frames looping at 16 fps, in the 8 facings (R68)
      expect([animations.run.fps, animations.run.loop], name).toEqual([16, true]);
      expect(animations.run.frames.map((dir) => dir.length), name).toEqual([8, 8, 8, 8, 8, 8, 8, 8]);
    }
  });

  it("should give the mercenary and his looks his six clips alone: the parry kept, no walk_attack and no backpedal_attack (FS-JS7C8 § Change: The mercenary's sprint and trailing sword R107)", () => {
    const his = Object.keys(manifest.sheets).filter((name) => name.startsWith("char_mercenary_"));
    // and his looks' layered body sheets, both genders (FS-4X983 R1), on his clips
    expect(his.sort()).toEqual(["char_mercenary_base", "char_mercenary_duelist", "char_mercenary_sellsword", ...layeredBodies("mercenary", ["base", "duelist", "sellsword"])].sort());
    for (const name of his) {
      const { animations, scale, trimmed } = manifest.sheets[name];
      expect(Object.keys(animations), name).toEqual(["idle", "walk", "attack", "death", "parry", "run", "roll"]);
      expect([scale, trimmed], name).toEqual([1.5, true]);
      // the shared sprint: 8 frames looping at 16 fps, in the 8 facings (R94)
      expect([animations.run.fps, animations.run.loop], name).toEqual([16, true]);
      expect(animations.run.frames.map((dir) => dir.length), name).toEqual([8, 8, 8, 8, 8, 8, 8, 8]);
    }
  });

  it("should give the knight and his looks his five clips, the Berserker attack_offhand too: no walk_attack, no backpedal_attack (FS-JS7C8 § Change: The knight's sprint, and the attack-on-the-move clips retired R149)", () => {
    const his = Object.keys(manifest.sheets).filter((name) => name.startsWith("char_knight_") && !name.includes("_preview_"));
    // and his looks' layered body sheets, both genders (FS-4X983 R1), on his clips
    expect(his.sort()).toEqual(["char_knight_base", "char_knight_berserker", "char_knight_guardian", ...layeredBodies("knight", ["base", "guardian", "berserker"])].sort());
    for (const name of his) {
      const { animations, scale, trimmed } = manifest.sheets[name];
      const five = ["idle", "walk", "attack", "death", "run", "roll"];
      expect(Object.keys(animations), name).toEqual(name.startsWith("char_knight_berserker") ? [...five, "attack_offhand"] : five);
      expect([scale, trimmed], name).toEqual([1.5, true]);
      // the sprint's clip: 8 frames looping at 16 fps, in the 8 facings (R138)
      expect([animations.run.fps, animations.run.loop], name).toEqual([16, true]);
      expect(animations.run.frames.map((dir) => dir.length), name).toEqual([8, 8, 8, 8, 8, 8, 8, 8]);
    }
  });

  // FS-7P736 R15: each class's own roll, baked from its rig, one whole turn in the roll's 2/3 s (about 0.67 s)
  it("should give every class sheet and look its roll: 8 frames once at 12 fps, the roll's time, in the 8 facings (FS-7P736 R15)", () => {
    expect(CLASS_OR_LOOK).toHaveLength(12);
    for (const name of CLASS_OR_LOOK) {
      const roll = manifest.sheets[name].animations.roll;
      expect([roll.fps, roll.loop], name).toEqual([12, false]);
      expect(roll.frames.map((dir) => dir.length), name).toEqual([8, 8, 8, 8, 8, 8, 8, 8]);
      expect((roll.frames[0].length / roll.fps) * 1000, name).toBe(ROLL_DURATION_MS);
    }
  });

  it("should give the wizard and her looks her five clips alone: no walk_attack and no backpedal_attack (FS-JS7C8 § Change: The wizard's sprint and pointed cast R131)", () => {
    const hers = Object.keys(manifest.sheets).filter((name) => name.startsWith("char_wizard_"));
    // and her looks' layered body sheets, both genders (FS-4X983 R1), on her clips
    expect(hers.sort()).toEqual(["char_wizard_base", "char_wizard_pyromancer", "char_wizard_spellwarden", ...layeredBodies("wizard", ["base", "spellwarden", "pyromancer"])].sort());
    for (const name of hers) {
      const { animations, scale, trimmed } = manifest.sheets[name];
      expect(Object.keys(animations), name).toEqual(["idle", "walk", "attack", "death", "run", "roll"]);
      expect([scale, trimmed], name).toEqual([1.5, true]);
      // the sprint's clip: 8 frames looping at 16 fps, in the 8 facings (R116)
      expect([animations.run.fps, animations.run.loop], name).toEqual([16, true]);
      expect(animations.run.frames.map((dir) => dir.length), name).toEqual([8, 8, 8, 8, 8, 8, 8, 8]);
    }
  });

  // the four classes at 1.5x since their run re-bakes (FS-HF0WW § Change: Class sheets at 1.5x
  // R34, R35)
  it.each([
    ["warrior", 1.5],
    ["mage", 1.5],
    ["archer", 1.5],
    ["mercenary", 1.5],
  ] as const)(
    "should bake %s at %sx, trimmed, its frame a whole number of screen px and its anchor on a whole px (FS-HF0WW, FS-3V7GC, ADR-0076)",
    (cls, scale) => {
      const sheet = manifest.sheets[characterSheet(cls)];
      expect(sheet.scale).toBe(scale);
      expect(sheet.trimmed).toBe(true);
      expect(Number.isInteger(sheet.frameWidth / scale)).toBe(true);
      expect(Number.isInteger(sheet.frameHeight / scale)).toBe(true);
      expect(sheet.anchor.x * sheet.frameWidth).toBeCloseTo(Math.round(sheet.anchor.x * sheet.frameWidth), 9);
      expect(sheet.anchor.y * sheet.frameHeight).toBeCloseTo(Math.round(sheet.anchor.y * sheet.frameHeight), 9);
    },
  );

  // the encounter cast is trimmed too, at 1x, for its on-demand group's memory (FS-4EC7Z §H R36,
  // ADR-0071 Consequences)
  it("should bake the four classes and their spec looks alone at 2x, and trim only them and the encounter cast (FS-3V7GC)", () => {
    // and the Road's bandits, cut from the encounter cast's rig (FS-W7RM2 §G R34)
    const encounterCast = ["npc_pilgrim", "npc_captive", "npc_cutthroat", "npc_hooded_duelist", "npc_debtor_knight", "npc_bandit_cutthroat", "npc_bandit_archer", "npc_bandit_brute"];
    for (const [name, sheet] of Object.entries(manifest.sheets))
      // a layered player figure keeps its class's scale and trim (FS-4X983 R8)
      if (sheet.layer) expect([sheet.scale, sheet.trimmed], name).toEqual([1.5, true]);
      else if (!CLASS_OR_LOOK.includes(name)) {
        expect(sheet.scale, name).toBeUndefined();
        expect(sheet.trimmed, name).toBe(encounterCast.includes(name) ? true : undefined);
      }
  });

  it("should pack each class into its own atlas pages, shared with no other sheet (FS-3V7GC)", () => {
    const pages = (sheet: (typeof manifest.sheets)[string]) =>
      new Set([sheet.atlas, ...Object.values(sheet.animations).map((a) => a.atlas)].filter(Boolean));
    for (const name of CLASS_SHEETS) {
      const own = pages(manifest.sheets[name]);
      expect(own.size, name).toBeGreaterThan(0);
      for (const [other, sheet] of Object.entries(manifest.sheets))
        if (other !== name) for (const page of pages(sheet)) expect(own.has(page), `${other} on ${name}'s ${page}`).toBe(false);
    }
    expect(Object.keys(manifest.atlases).filter((k) => k.startsWith("characters-"))).toEqual([]);
  });

  // the client picks the off hand by attack_offhand, the one off-hand clip now that no sheet
  // attacks on the move (FS-JS7C8 § Change: The knight's sprint, and the attack-on-the-move clips
  // retired R149), matched to the right hand's
  it("should give the off-hand attack to the Berserker alone, as long as the right hand's (FS-1J1CB R28)", () => {
    const withOffhand = Object.keys(manifest.sheets).filter((name) => manifest.sheets[name].animations.attack_offhand);
    // his whole figure, and his layered figure's bodies and heads (FS-4X983 R1)
    expect(withOffhand.every((name) => /^(char|head)_knight_berserker(_|$)/.test(name))).toBe(true);
    expect(withOffhand).toContain("char_knight_berserker");
    const { attack, attack_offhand: left } = manifest.sheets.char_knight_berserker.animations;
    expect(left?.frames).toHaveLength(8);
    expect(left.fps).toBe(attack.fps);
    expect(left.frames[0].length).toBe(attack.frames[0].length);
    expect(left.loop).toBe(false);
  });

  it("should give the mercenary alone the parry clip: raised once, its last frame held (FS-MAMHR §G.35)", () => {
    const merc = manifest.sheets[characterSheet("mercenary")];
    expect(merc.animations.parry?.loop).toBe(false);
    expect(merc.animations.parry?.frames).toHaveLength(8);
    // raised inside the server's 0.25 s window (§C.11)
    const { frames, fps } = merc.animations.parry;
    expect(((frames[0].length - 1) / fps) * 1000).toBeLessThan(250);
    for (const cls of ["warrior", "mage", "archer"])
      expect(manifest.sheets[characterSheet(cls)].animations.parry, cls).toBeUndefined();
  });
});

// keeps the table honest: every facing the selector can return has a frame list
it("should only return facings in DIRECTION_ORDER", () => {
  const facings: Facing8[] = ["n", "ne", "e", "se", "s", "sw", "w", "nw"];
  for (const facing of facings)
    expect(selectAnimation(state({ facing })).direction).toBeGreaterThanOrEqual(0);
});
