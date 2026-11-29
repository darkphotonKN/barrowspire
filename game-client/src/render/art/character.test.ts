import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CharacterAnimator, CharacterMotion, figureLook, variantClip, type AnimatedSprite } from "./character";
import { RECOLOUR_SUBMITTER, type RecolourSprite } from "./recolour";
import { ArtLibrary, PLACEHOLDER_TEXTURE } from "./library";
import { CHARGE_MS } from "@/render/effects/charge";
import type { ArtAnimation, ArtManifest } from "./manifest";

const quiet = { warn: () => {} };

/** An 8-way clip of `count` frames at `fps`. */
const clip = (fps: number, loop: boolean, count: number): ArtAnimation => ({
  fps,
  loop,
  frames: Array.from({ length: 8 }, (_, d) =>
    Array.from({ length: count }, (_, i) => ({ x: i * 10, y: d * 10 })),
  ),
});

function manifest(): ArtManifest {
  return {
    version: 1,
    tile: { width: 64, height: 32 },
    facings: ["e", "se", "s", "sw", "w", "nw", "n", "ne"],
    atlases: {
      "characters-0": {
        image: "characters-0.png",
        width: 1024,
        height: 1024,
        sha256: "a".repeat(64),
      },
    },
    sheets: {
      char_knight_base: {
        atlas: "characters-0",
        frameWidth: 160,
        frameHeight: 146,
        anchor: { x: 0.45, y: 0.74 },
        directions: 8,
        animations: {
          idle: clip(5, true, 6),
          walk: clip(10, true, 8),
          attack: clip(12, false, 6), // 500 ms
          death: clip(9, false, 7),
        },
        crown: 83,
        source: "authored: tools/bake/page/characters/cast.js#knight",
        licence: "Barrowspire-original",
      },
      // the Mercenary's carries the parry clip besides the four (FS-MAMHR §G.35)
      char_mercenary_base: {
        atlas: "characters-0",
        frameWidth: 147,
        frameHeight: 138,
        anchor: { x: 0.45, y: 0.74 },
        directions: 8,
        animations: {
          idle: clip(5, true, 6),
          walk: clip(10, true, 8),
          attack: clip(12, false, 6),
          death: clip(9, false, 7),
          parry: clip(24, false, 4),
        },
        crown: 80,
        source: "authored: tools/bake/page/characters/cast.js#mercenary",
        licence: "Barrowspire-original",
      },
      // the Archer's (FS-HF0WW): baked at 2x
      char_archer_base: {
        atlas: "characters-0",
        frameWidth: 326,
        frameHeight: 288,
        scale: 2,
        anchor: { x: 0.423, y: 0.75 },
        directions: 8,
        animations: {
          idle: clip(5, true, 6),
          walk: clip(10, true, 8),
          attack: clip(12, false, 7),
          death: clip(9, false, 7),
        },
        crown: 78,
        source: "authored: tools/bake/page/characters/cast.js#archer",
        licence: "Barrowspire-original",
      },
      // a hub resident's build: its first palette plain, a second as a variant
      folk_resident_trousers: {
        atlas: "characters-0",
        frameWidth: 90,
        frameHeight: 110,
        anchor: { x: 0.4, y: 0.8 },
        directions: 8,
        animations: {
          idle: clip(4, true, 4),
          walk: clip(10, true, 8),
          idle_slate: clip(4, true, 4),
          walk_slate: clip(10, true, 8),
        },
        crown: 70,
        source: "authored: tools/bake/page/characters/folk.js#resident",
        licence: "Barrowspire-original",
      },
    },
  };
}

/** Records what a sprite was told; `play` behaves like Phaser's for the fields used. */
function fakeSprite(count = 8) {
  const frames = Array.from({ length: count }, (_, i) => ({ i }));
  const sprite = {
    texture: "",
    frame: undefined as string | number | undefined,
    origin: { x: 0.5, y: 0.5 },
    scale: 1,
    plays: [] as { key: string; startFrame?: number }[],
    anims: {
      currentAnim: null as { key: string; frames: unknown[] } | null,
      currentFrame: null as unknown,
      timeScale: 1,
    },
    setTexture(key: string, frame?: string | number) {
      sprite.texture = key;
      sprite.frame = frame;
    },
    setOrigin(x: number, y: number) {
      sprite.origin = { x, y };
    },
    setScale(x: number) {
      sprite.scale = x;
    },
    play(config: string | { key: string; startFrame?: number }) {
      const c = typeof config === "string" ? { key: config } : config;
      sprite.plays.push(c);
      sprite.anims.currentAnim = { key: c.key, frames };
      sprite.anims.currentFrame = frames[c.startFrame ?? 0];
    },
    /** Advances the current clip to frame `i`, as playback would. */
    at(i: number) {
      sprite.anims.currentFrame = frames[i];
    },
  };
  return sprite satisfies AnimatedSprite;
}

const FRAME = 1000 / 60;

/** Walks `motion` along `v` (world px/s) for `ms`, one 60 fps frame at a time. */
function walk(motion: CharacterMotion, v: { x: number; y: number }, ms: number, from = 0) {
  const pos = { x: 0, y: 0 };
  let choice = motion.step(pos, from, FRAME, false);
  for (let t = FRAME; t <= ms; t += FRAME) {
    pos.x += (v.x * FRAME) / 1000;
    pos.y += (v.y * FRAME) / 1000;
    choice = motion.step(pos, from + t, FRAME, false);
  }
  return choice;
}

describe("CharacterMotion", () => {
  it("should stand idle until the drawn position moves", () => {
    const motion = new CharacterMotion("sw");
    expect(motion.step({ x: 5, y: 5 }, 0, FRAME, false)).toMatchObject({
      animation: "idle",
      facing: "sw",
    });
  });

  it("should walk at the speed the body is drawn moving, facing that way", () => {
    const choice = walk(new CharacterMotion(), { x: 0, y: 200 }, 500);
    expect(choice.animation).toBe("walk");
    expect(choice.facing).toBe("s");
    expect(choice.timeScale).toBeCloseTo(200 / 74, 1);
  });

  it("should come to idle once the body stops, keeping its facing", () => {
    const motion = new CharacterMotion();
    walk(motion, { x: -200, y: 0 }, 300);
    let choice = motion.step({ x: -60, y: 0 }, 400, FRAME, false);
    for (let t = 400; t < 900; t += FRAME) choice = motion.step({ x: -60, y: 0 }, t, FRAME, false);
    expect(choice).toMatchObject({ animation: "idle", facing: "w" });
  });

  it("should attack toward the aim for the clip's length, then carry on", () => {
    const motion = new CharacterMotion("se", 500);
    motion.attack(1000, { x: 0, y: -40 });
    expect(motion.step({ x: 0, y: 0 }, 1000, FRAME, false)).toMatchObject({
      animation: "attack",
      facing: "n",
    });
    expect(motion.step({ x: 0, y: 0 }, 1499, FRAME, false).animation).toBe("attack");
    expect(motion.step({ x: 0, y: 0 }, 1500, FRAME, false)).toMatchObject({
      animation: "idle",
      facing: "n", // stays turned toward what it struck
    });
  });

  it("should restart the swing on a new attack, toward the new aim", () => {
    const motion = new CharacterMotion("se", 500);
    motion.attack(1000, { x: 0, y: -40 });
    motion.attack(1300, { x: 40, y: 0 });
    expect(motion.step({ x: 0, y: 0 }, 1300, FRAME, false).facing).toBe("e");
    expect(motion.step({ x: 0, y: 0 }, 1500, FRAME, false).animation).toBe("attack");
    expect(motion.step({ x: 0, y: 0 }, 1800, FRAME, false).animation).toBe("idle");
  });

  it("should hold the attack pose for a longer window when asked, even while the body is drawn moving fast", () => {
    // a charge: the server carries the body for longer than the swing lasts
    const motion = new CharacterMotion("se", 500);
    motion.step({ x: 0, y: 0 }, 1000, FRAME, false);
    motion.attack(1000, { x: 40, y: 0 }, { holdMs: 800 });
    const pos = { x: 0, y: 0 };
    let choice = motion.step(pos, 1000, FRAME, false);
    for (let t = 1000 + FRAME; t < 1799; t += FRAME) {
      pos.x += (450 * FRAME) / 1000;
      choice = motion.step(pos, t, FRAME, false);
      expect(choice.animation, `at ${t.toFixed(0)} ms`).toBe("attack");
    }
    expect(choice.facing).toBe("e");
    pos.x += (450 * FRAME) / 1000;
    expect(motion.step(pos, 1800, FRAME, false).animation).toBe("walk");
  });

  it("should keep the clip's length when the hold asked for is shorter", () => {
    const motion = new CharacterMotion("se", 500);
    motion.attack(1000, { x: 0, y: -40 }, { holdMs: 100 });
    expect(motion.step({ x: 0, y: 0 }, 1499, FRAME, false).animation).toBe("attack");
    expect(motion.step({ x: 0, y: 0 }, 1500, FRAME, false).animation).toBe("idle");
  });

  it("should stand idle turned to a held aim, following it each frame, and keep the facing once let go (FS-JTNPR req 10)", () => {
    const motion = new CharacterMotion("se");
    motion.holdAim({ x: 40, y: 0 });
    expect(motion.step({ x: 0, y: 0 }, 0, FRAME, false)).toMatchObject({ animation: "idle", facing: "e" });
    motion.holdAim({ x: 0, y: 40 });
    expect(motion.step({ x: 0, y: 0 }, FRAME, FRAME, false)).toMatchObject({ animation: "idle", facing: "s" });
    motion.holdAim(undefined);
    expect(motion.step({ x: 0, y: 0 }, 2 * FRAME, FRAME, false)).toMatchObject({ animation: "idle", facing: "s" });
  });

  it("should stay idle under a held aim while the body is still drawn moving", () => {
    const motion = new CharacterMotion("se");
    walk(motion, { x: 200, y: 0 }, 300);
    motion.holdAim({ x: -40, y: 0 });
    expect(motion.step({ x: 70, y: 0 }, 320, FRAME, false)).toMatchObject({ animation: "idle", facing: "w" });
  });

  it("should stand in the guard while the parry stance is up, and drop it when it closes (FS-MAMHR §G.35)", () => {
    const motion = new CharacterMotion("sw");
    expect(motion.guard(true, 0)).toBe(true);
    expect(motion.step({ x: 0, y: 0 }, 0, FRAME, false)).toMatchObject({ animation: "parry", facing: "sw" });
    expect(motion.guard(true, FRAME)).toBe(false);
    expect(motion.step({ x: 0, y: 0 }, FRAME, FRAME, false).animation).toBe("parry");
    motion.guard(false, 2 * FRAME);
    expect(motion.step({ x: 0, y: 0 }, 2 * FRAME, FRAME, false).animation).toBe("idle");
  });

  it("should hold the guard while walking, turned the way the body goes (the stance never roots: §C.13)", () => {
    const motion = new CharacterMotion("se");
    walk(motion, { x: 0, y: -200 }, 300);
    motion.guard(true, 300);
    expect(motion.step({ x: 0, y: -64 }, 300 + FRAME, FRAME, false)).toMatchObject({ animation: "parry", facing: "n" });
  });

  it("should cut a running swing short when the guard is raised, and play a swing begun inside it", () => {
    const motion = new CharacterMotion("se", 500);
    motion.attack(0, { x: 40, y: 0 });
    motion.guard(true, 100);
    expect(motion.step({ x: 0, y: 0 }, 100, FRAME, false).animation).toBe("parry");
    motion.attack(150, { x: 0, y: 40 });
    expect(motion.step({ x: 0, y: 0 }, 150, FRAME, false).animation).toBe("attack");
    expect(motion.step({ x: 0, y: 0 }, 650, FRAME, false).animation).toBe("parry");
  });

  describe("facing its movement (FS-JS7C8 §D R22, R24)", () => {
    it("should face the way it runs and keep that facing once it stops", () => {
      const motion = new CharacterMotion("se", 500, { run: true });
      expect(walk(motion, { x: -200, y: 0 }, 300)).toMatchObject({ animation: "run", facing: "w" });
      expect(motion.step({ x: -60, y: 0 }, 300 + FRAME, FRAME, false)).toMatchObject({ animation: "run", facing: "w" });
      let choice = motion.step({ x: -60, y: 0 }, 2000, 1000, false);
      expect(choice).toMatchObject({ animation: "idle", facing: "w" });
      choice = motion.step({ x: -60, y: 0 }, 2000 + FRAME, FRAME, false);
      expect(choice).toMatchObject({ animation: "idle", facing: "w" });
    });

    it("should never step backward when not attacking, whichever way it last faced (R45)", () => {
      const motion = new CharacterMotion("n", 500, { run: true });
      expect(walk(motion, { x: 0, y: 200 }, 300)).toMatchObject({ animation: "run", facing: "s" });
    });

    it("should play the standing attack while attacking away from the aim, turned to the aim (FS-JS7C8 § Change: The knight's sprint R155)", () => {
      const motion = new CharacterMotion("se", 583, { run: true });
      walk(motion, { x: 0, y: 90 }, 300);
      motion.attack(300, { x: 0, y: -40 });
      expect(motion.step({ x: 0, y: 28 }, 300 + FRAME, FRAME, false)).toMatchObject({
        animation: "attack",
        facing: "n",
        timeScale: 1,
      });
    });

    it("should keep the attack's facing standing after the swing, until it moves again (R24)", () => {
      const motion = new CharacterMotion("se", 500, { run: true });
      motion.attack(0, { x: 0, y: -40 });
      expect(motion.step({ x: 0, y: 0 }, 0, FRAME, false)).toMatchObject({ animation: "attack", facing: "n" });
      expect(motion.step({ x: 0, y: 0 }, 500, FRAME, false)).toMatchObject({ animation: "idle", facing: "n" });
    });

    it("should die facing where it fell, whichever way it was carried after (R24)", () => {
      const motion = new CharacterMotion("se", 500, { run: true });
      walk(motion, { x: 0, y: -200 }, 300);
      expect(motion.step({ x: 0, y: -60 }, 300 + FRAME, FRAME, true)).toMatchObject({ animation: "death", facing: "n" });
      expect(motion.step({ x: 60, y: -60 }, 300 + 2 * FRAME, FRAME, true)).toMatchObject({
        animation: "death",
        facing: "n",
      });
    });

    it("should have no way to be turned from outside: no pointer facing (R22, R47)", () => {
      expect("face" in CharacterMotion.prototype).toBe(false);
      expect("face" in CharacterAnimator.prototype).toBe(false);
      expect(existsSync(join(__dirname, "pointerFacing.ts"))).toBe(false);
      expect(existsSync(join(__dirname, "pointerFacing.test.ts"))).toBe(false);
    });
  });

  it("should die facing where it fell, whatever it was doing", () => {
    const motion = new CharacterMotion();
    walk(motion, { x: 200, y: 0 }, 300);
    motion.attack(300, { x: 0, y: 40 });
    expect(motion.step({ x: 70, y: 0 }, 310, FRAME, true)).toMatchObject({
      animation: "death",
      facing: "e",
    });
  });
});

describe("CharacterAnimator", () => {
  const art = () => new ArtLibrary(manifest(), quiet);

  it("should be baked only when its class sheet is in the manifest", () => {
    expect(new CharacterAnimator(art(), "warrior").baked).toBe(true);
    expect(new CharacterAnimator(art(), "mage").baked).toBe(false);
    expect(new CharacterAnimator(ArtLibrary.empty(quiet), "warrior").baked).toBe(false);
  });

  it("should know its head height from the sheet, and have none without one", () => {
    expect(new CharacterAnimator(art(), "warrior").crown).toBe(83);
    expect(new CharacterAnimator(art(), "mage").crown).toBeUndefined();
    const bare = manifest();
    delete bare.sheets.char_knight_base.crown;
    expect(
      new CharacterAnimator(new ArtLibrary(bare, quiet), "warrior").crown,
    ).toBeUndefined();
  });

  it("should stand the sprite on its footprint by the sheet's anchor", () => {
    const sprite = fakeSprite();
    new CharacterAnimator(art(), "warrior", "s").dress(sprite);
    expect(sprite.origin).toEqual({ x: 0.45, y: 0.74 });
    expect(sprite.texture).toBe("art:characters-0");
    expect(sprite.frame).toBe("char_knight_base/idle/2/0");
  });

  it("should play the chosen clip in its direction at the chosen rate", () => {
    const sprite = fakeSprite();
    const anim = new CharacterAnimator(art(), "warrior");
    anim.show(sprite, { animation: "walk", facing: "e", direction: 0, timeScale: 2.7 });
    expect(sprite.plays).toEqual([{ key: "char_knight_base/walk/0", startFrame: 0 }]);
    expect(sprite.anims.timeScale).toBe(2.7);
  });

  it("should not replay a finished death: it holds the last frame", () => {
    const sprite = fakeSprite();
    const anim = new CharacterAnimator(art(), "warrior");
    const death = { animation: "death", facing: "w", direction: 4, timeScale: 1 } as const;
    anim.show(sprite, death);
    sprite.at(6);
    anim.show(sprite, death);
    anim.show(sprite, death);
    expect(sprite.plays).toHaveLength(1);
  });

  it("should keep a stride's place in the cycle when it turns", () => {
    const sprite = fakeSprite();
    const anim = new CharacterAnimator(art(), "warrior");
    anim.show(sprite, { animation: "walk", facing: "e", direction: 0, timeScale: 1 });
    sprite.at(5);
    anim.show(sprite, { animation: "walk", facing: "se", direction: 1, timeScale: 1 });
    expect(sprite.plays[1]).toEqual({ key: "char_knight_base/walk/1", startFrame: 5 });
  });

  it("should restart a one-shot clip that turns, on the same sheet", () => {
    const sprite = fakeSprite();
    const anim = new CharacterAnimator(art(), "warrior");
    anim.show(sprite, { animation: "attack", facing: "e", direction: 0, timeScale: 1 });
    sprite.at(3);
    anim.show(sprite, { animation: "attack", facing: "se", direction: 1, timeScale: 1 });
    expect(sprite.plays[1]).toEqual({ key: "char_knight_base/attack/1", startFrame: 0 });
  });

  it("should carry a clip's place onto a new sheet, a one-shot too (FS-VHGE7 §F R48)", () => {
    const sprite = fakeSprite();
    new CharacterAnimator(art(), "warrior").show(sprite, {
      animation: "attack",
      facing: "e",
      direction: 0,
      timeScale: 1,
    });
    sprite.at(3);
    new CharacterAnimator(art(), "mercenary").show(sprite, {
      animation: "attack",
      facing: "e",
      direction: 0,
      timeScale: 1,
    });
    expect(sprite.plays[1]).toEqual({ key: "char_mercenary_base/attack/0", startFrame: 3 });
  });

  it("should start an attack from its first frame, even mid-stride", () => {
    const sprite = fakeSprite();
    const anim = new CharacterAnimator(art(), "warrior");
    anim.show(sprite, { animation: "walk", facing: "e", direction: 0, timeScale: 1 });
    sprite.at(5);
    anim.show(sprite, { animation: "attack", facing: "e", direction: 0, timeScale: 1 });
    expect(sprite.plays[1]).toEqual({ key: "char_knight_base/attack/0", startFrame: 0 });
  });

  it("should replay a second attack from its first frame, even in the same direction", () => {
    const sprite = fakeSprite();
    const anim = new CharacterAnimator(art(), "warrior");
    const swing = { animation: "attack", facing: "e", direction: 0, timeScale: 1 } as const;
    anim.attack(0);
    anim.show(sprite, swing);
    sprite.at(4);
    anim.show(sprite, swing);
    expect(sprite.plays).toHaveLength(1);
    anim.attack(300);
    anim.show(sprite, swing);
    expect(sprite.plays).toHaveLength(2);
    expect(sprite.plays[1]).toEqual({ key: "char_knight_base/attack/0", startFrame: 0 });
  });

  it("should hold a charge's pose past the clip on its last frame, without replaying the swing", () => {
    const sprite = fakeSprite();
    const anim = new CharacterAnimator(art(), "warrior");
    anim.attack(0, { x: 40, y: 0 }, { holdMs: 700 });
    const swing = anim.step({ x: 0, y: 0 }, 0, FRAME, false);
    anim.show(sprite, swing);
    sprite.at(6);
    const held = anim.step({ x: 0, y: 0 }, 650, FRAME, false);
    expect(held.animation).toBe("attack");
    anim.show(sprite, held);
    expect(sprite.plays).toHaveLength(1);
    expect(anim.step({ x: 0, y: 0 }, 700, FRAME, false).animation).toBe("idle");
  });

  it("should raise the merc's guard from its first frame and hold its last, not replaying it", () => {
    const sprite = fakeSprite();
    const anim = new CharacterAnimator(art(), "mercenary");
    anim.show(sprite, anim.step({ x: 0, y: 0 }, 0, FRAME, false));
    anim.guard(true, FRAME);
    anim.show(sprite, anim.step({ x: 0, y: 0 }, FRAME, FRAME, false));
    expect(sprite.plays[1]).toEqual({ key: "char_mercenary_base/parry/1", startFrame: 0 });
    sprite.at(3);
    anim.guard(true, 2 * FRAME);
    anim.show(sprite, anim.step({ x: 0, y: 0 }, 2 * FRAME, FRAME, false));
    expect(sprite.plays).toHaveLength(2);
    anim.guard(false, 3 * FRAME);
    anim.show(sprite, anim.step({ x: 0, y: 0 }, 3 * FRAME, FRAME, false));
    expect(sprite.plays[2]).toMatchObject({ key: "char_mercenary_base/idle/1" });
  });

  it("should raise the guard afresh on the next stance, even facing the same way", () => {
    const sprite = fakeSprite();
    const anim = new CharacterAnimator(art(), "mercenary");
    const guard = { animation: "parry", facing: "se", direction: 1, timeScale: 1 } as const;
    anim.guard(true, 0);
    anim.show(sprite, guard);
    anim.guard(false, 300);
    anim.guard(true, 600);
    anim.show(sprite, guard);
    expect(sprite.plays).toEqual([
      { key: "char_mercenary_base/parry/1", startFrame: 0 },
      { key: "char_mercenary_base/parry/1", startFrame: 0 },
    ]);
  });

  it("should never guard on a sheet without the parry clip", () => {
    const anim = new CharacterAnimator(art(), "warrior");
    anim.guard(true, 0);
    expect(anim.step({ x: 0, y: 0 }, 0, FRAME, false).animation).toBe("idle");
  });

  it("should time the attack window by the sheet's attack clip", () => {
    const anim = new CharacterAnimator(art(), "warrior");
    anim.attack(0);
    expect(anim.step({ x: 0, y: 0 }, 499, FRAME, false).animation).toBe("attack");
    expect(anim.step({ x: 0, y: 0 }, 500, FRAME, false).animation).toBe("idle");
  });

  describe("a sheet baked at 2x (FS-HF0WW)", () => {
    it("should draw it at half scale, so it stands exactly as large as a 1x sheet", () => {
      const archer = new CharacterAnimator(art(), "archer");
      const knight = new CharacterAnimator(art(), "warrior");
      expect(archer.artScale).toBe(0.5);
      expect(knight.artScale).toBe(1);
      const a = fakeSprite();
      const k = fakeSprite();
      archer.dress(a);
      knight.dress(k);
      expect(a.scale).toBe(0.5);
      expect(k.scale).toBe(1);
      // the anchor is a fraction of the frame: the feet land on the world position either way
      expect(a.origin).toEqual({ x: 0.423, y: 0.75 });
    });

    it("should compose a size with the art scale: a menu's 1.5 is 0.75 on a 2x sheet", () => {
      const sprite = fakeSprite();
      new CharacterAnimator(art(), "archer").dress(sprite, 1.5);
      expect(sprite.scale).toBe(0.75);
      new CharacterAnimator(art(), "warrior").dress(sprite, 1.5);
      expect(sprite.scale).toBe(1.5);
    });

    it("should keep its head height in screen px, not the frame's px", () => {
      expect(new CharacterAnimator(art(), "archer").crown).toBe(78);
    });

    it("should have no art scale without a baked sheet", () => {
      expect(new CharacterAnimator(ArtLibrary.empty(quiet), "archer").artScale).toBe(1);
    });
  });

  describe("a sheet baked at 1.5x (ADR-0076, FS-HF0WW § Change: Class sheets at 1.5x R33)", () => {
    /** The archer at 1.5x: its 164 x 144 screen px frame, 1.5 times the px each way. */
    const at1p5 = () => {
      const m = manifest();
      m.sheets.char_archer_base = { ...m.sheets.char_archer_base, frameWidth: 246, frameHeight: 216, scale: 1.5 };
      return new ArtLibrary(m, quiet);
    };

    it("should draw it at two thirds, so it stands exactly as large as a 1x sheet", () => {
      const archer = new CharacterAnimator(at1p5(), "archer");
      expect(archer.artScale).toBeCloseTo(2 / 3, 15);
      const sprite = fakeSprite();
      archer.dress(sprite);
      // the frame drawn at its true size: 164 x 144 screen px
      expect(246 * sprite.scale).toBeCloseTo(164, 9);
      expect(216 * sprite.scale).toBeCloseTo(144, 9);
      expect(sprite.origin).toEqual({ x: 0.423, y: 0.75 });
    });

    it("should compose a size with the art scale: the menu hero's 1.3 and a menu's 1.5", () => {
      const sprite = fakeSprite();
      new CharacterAnimator(at1p5(), "archer").dress(sprite, 1.3);
      expect(sprite.scale * 1.5).toBeCloseTo(1.3, 12);
      new CharacterAnimator(at1p5(), "archer").dress(sprite, 1.5);
      expect(sprite.scale).toBeCloseTo(1, 12);
    });

    it("should keep its head height in screen px", () => {
      expect(new CharacterAnimator(at1p5(), "archer").crown).toBe(78);
    });
  });

  describe("attacking on the move: the standing attack, turned to the aim (FS-JS7C8 § Change: The knight's sprint R155)", () => {
    /** An archer drawn walking east at the server's pace, then loosing at `aim`. */
    function shootingWhileWalking(aim: { x: number; y: number }) {
      const anim = new CharacterAnimator(art(), "archer");
      const pos = { x: 0, y: 0 };
      for (let t = 0; t <= 300; t += FRAME) {
        pos.x += (200 * FRAME) / 1000;
        anim.step(pos, t, FRAME, false);
      }
      anim.attack(300, aim);
      pos.x += (200 * FRAME) / 1000;
      return { anim, choice: anim.step(pos, 300 + FRAME, FRAME, false), pos };
    }

    it("should play the archer's standing attack while she shoots on the move, turned to the aim", () => {
      const { choice } = shootingWhileWalking({ x: 0, y: -40 });
      expect(choice).toMatchObject({ animation: "attack", facing: "n", timeScale: 1 });
    });

    it("should shoot standing still with the whole-body attack", () => {
      const anim = new CharacterAnimator(art(), "archer");
      anim.attack(0, { x: 40, y: 0 });
      expect(anim.step({ x: 0, y: 0 }, 0, FRAME, false).animation).toBe("attack");
    });

    it("should play the knight's standing attack on the move, as every sheet does", () => {
      const anim = new CharacterAnimator(art(), "warrior");
      const pos = { x: 0, y: 0 };
      for (let t = 0; t <= 300; t += FRAME) {
        pos.x += (200 * FRAME) / 1000;
        anim.step(pos, t, FRAME, false);
      }
      anim.attack(300, { x: 0, y: -40 });
      pos.x += (200 * FRAME) / 1000;
      expect(anim.step(pos, 300 + FRAME, FRAME, false).animation).toBe("attack");
    });

    it("should end with the attack window, which the attack clip times (583 ms)", () => {
      const { anim, pos } = shootingWhileWalking({ x: 40, y: 0 });
      pos.x += 3;
      expect(anim.step(pos, 300 + 583, FRAME, false).animation).toBe("attack");
      pos.x += 3;
      expect(anim.step(pos, 300 + 584, FRAME, false).animation).toBe("walk");
    });

    it("should still start a walk from its first frame when the shot ends", () => {
      const sprite = fakeSprite();
      const anim = new CharacterAnimator(art(), "archer");
      anim.attack(0);
      anim.show(sprite, { animation: "attack", facing: "e", direction: 0, timeScale: 1 });
      sprite.at(6);
      anim.show(sprite, { animation: "walk", facing: "e", direction: 0, timeScale: 2.7 });
      expect(sprite.plays[1]).toEqual({ key: "char_archer_base/walk/0", startFrame: 0 });
    });

    it("should hold the warrior's real charge (CHARGE_MS) for the attack's own length on a class sheet whose attack outlasts it", () => {
      // every class's attack is 7 frames at 12 fps, 583 ms: longer than the charge's 470 ms, so
      // the hold changes nothing and the window is the swing's
      const attackMs = (7 / 12) * 1000;
      expect(CHARGE_MS).toBeLessThan(attackMs);
      const motion = new CharacterMotion("se", attackMs, { run: true });
      motion.step({ x: 0, y: 0 }, 1000, FRAME, false);
      motion.attack(1000, { x: 40, y: 0 }, { holdMs: CHARGE_MS });
      const pos = { x: 0, y: 0 };
      for (let t = 1000 + FRAME; t < 1000 + attackMs; t += FRAME) {
        pos.x += (450 * FRAME) / 1000;
        expect(motion.step(pos, t, FRAME, false).animation, `at ${(t - 1000).toFixed(0)} ms`).toBe("attack");
      }
      pos.x += (200 * FRAME) / 1000;
      expect(motion.step(pos, 1000 + attackMs, FRAME, false).animation).toBe("run");
    });

    /** Walks the character east at the server's pace for 300 ms; returns where it got. */
    function walking(anim: CharacterAnimator) {
      const pos = { x: 0, y: 0 };
      for (let t = 0; t <= 300; t += FRAME) {
        pos.x += (200 * FRAME) / 1000;
        anim.step(pos, t, FRAME, false);
      }
      return pos;
    }

    it("should play a melee class's standing attack while it swings on the move, turned to its target", () => {
      const anim = new CharacterAnimator(art(), "mercenary");
      const pos = walking(anim);
      anim.attack(300, { x: -30, y: 30 });
      pos.x += (200 * FRAME) / 1000;
      expect(anim.step(pos, 300 + FRAME, FRAME, false)).toMatchObject({ animation: "attack", facing: "sw" });
    });

    it("should leave the mercenary's parry on the move whole-body, and play a cut inside it on the move as the standing attack", () => {
      const anim = new CharacterAnimator(art(), "mercenary");
      const pos = walking(anim);
      anim.guard(true, 300);
      pos.x += (200 * FRAME) / 1000;
      expect(anim.step(pos, 300 + FRAME, FRAME, false).animation).toBe("parry");
      anim.attack(300 + FRAME, { x: 40, y: 0 });
      pos.x += (200 * FRAME) / 1000;
      expect(anim.step(pos, 300 + 2 * FRAME, FRAME, false).animation).toBe("attack");
    });
  });

  describe("the run (FS-JS7C8 §A)", () => {
    /** The test manifest with the archer re-baked with `run`. */
    function rebaked() {
      const m = manifest();
      m.sheets.char_archer_base.animations.run = clip(14, true, 8);
      return new ArtLibrary(m, quiet);
    }

    /** Moves `anim` along `v` (world px/s) for 300 ms; returns where it got and the last choice. */
    function moving(anim: CharacterAnimator, v: { x: number; y: number }) {
      const pos = { x: 0, y: 0 };
      let choice = anim.step(pos, 0, FRAME, false);
      for (let t = FRAME; t <= 300; t += FRAME) {
        pos.x += (v.x * FRAME) / 1000;
        pos.y += (v.y * FRAME) / 1000;
        choice = anim.step(pos, t, FRAME, false);
      }
      return { pos, choice };
    }

    /** Moves `anim` along `v`, then looses at `aim` and steps on one frame. */
    function shooting(anim: CharacterAnimator, v: { x: number; y: number }, aim: { x: number; y: number }) {
      const { pos } = moving(anim, v);
      anim.attack(300, aim);
      pos.x += (v.x * FRAME) / 1000;
      pos.y += (v.y * FRAME) / 1000;
      return anim.step(pos, 300 + FRAME, FRAME, false);
    }

    it("should run turned to its movement on a sheet with run (R4)", () => {
      const anim = new CharacterAnimator(rebaked(), "archer");
      expect(moving(anim, { x: 0, y: 200 }).choice).toMatchObject({ animation: "run", facing: "s" });
    });

    it("should never choose a standalone backpedal, even on a sheet that still carries one (R45)", () => {
      const m = manifest();
      m.sheets.char_archer_base.animations.run = clip(14, true, 8);
      m.sheets.char_archer_base.animations.backpedal = clip(18, true, 8);
      const anim = new CharacterAnimator(new ArtLibrary(m, quiet), "archer");
      anim.step({ x: 0, y: 0 }, 0, FRAME, false);
      for (const v of [{ x: 0, y: 200 }, { x: 0, y: -200 }, { x: 200, y: 0 }, { x: -200, y: 0 }])
        expect(moving(anim, v).choice.animation).toBe("run");
      expect(shooting(anim, { x: 0, y: 90 }, { x: 0, y: -40 }).animation).toBe("attack");
    });

    it("should walk turned to its movement on a sheet without run, as today", () => {
      const anim = new CharacterAnimator(art(), "warrior");
      expect(moving(anim, { x: 0, y: 200 }).choice).toMatchObject({ animation: "walk", facing: "s" });
    });

    it("should never run a look that lacks the clip (hub folk)", () => {
      const anim = new CharacterAnimator(rebaked(), { sheet: "folk_resident_trousers", variant: "slate" });
      expect(moving(anim, { x: 0, y: 200 }).choice.animation).toBe("walk");
    });

  });

  describe("drawing a look rather than a class (hub folk, FS-2325V §G)", () => {
    const slate = { sheet: "folk_resident_trousers", variant: "slate" };

    it("should be baked when the look's sheet is in the manifest", () => {
      expect(new CharacterAnimator(art(), slate).baked).toBe(true);
      expect(new CharacterAnimator(art(), { sheet: "folk_nobody" }).baked).toBe(false);
    });

    it("should dress the sprite in the variant's idle", () => {
      const sprite = fakeSprite();
      new CharacterAnimator(art(), slate, "s").dress(sprite);
      expect(sprite.frame).toBe("folk_resident_trousers/idle_slate/2/0");
      expect(sprite.origin).toEqual({ x: 0.4, y: 0.8 });
    });

    it("should play the variant's clips, and the plain ones without a variant", () => {
      const sprite = fakeSprite();
      new CharacterAnimator(art(), slate).show(sprite, {
        animation: "walk",
        facing: "e",
        direction: 0,
        timeScale: 1,
      });
      new CharacterAnimator(art(), { sheet: "folk_resident_trousers" }).show(sprite, {
        animation: "idle",
        facing: "e",
        direction: 0,
        timeScale: 1,
      });
      expect(sprite.plays.map((p) => p.key)).toEqual([
        "folk_resident_trousers/walk_slate/0",
        "folk_resident_trousers/idle/0",
      ]);
    });

    it("should keep a variant's stride in the cycle when it turns", () => {
      const sprite = fakeSprite();
      const anim = new CharacterAnimator(art(), slate);
      anim.show(sprite, { animation: "walk", facing: "e", direction: 0, timeScale: 1 });
      sprite.at(5);
      anim.show(sprite, { animation: "walk", facing: "se", direction: 1, timeScale: 1 });
      expect(sprite.plays[1]).toEqual({
        key: "folk_resident_trousers/walk_slate/1",
        startFrame: 5,
      });
    });
  });
});

// FS-1J1CB R21-R22: a body re-dressed in its spec look, on its own sprite, between two frames.
describe("CharacterAnimator.wearing", () => {
  const STRIDE = 200; // world px/s, a brisk walk (the server's full-pace DefaultSpeed)
  const art = () => new ArtLibrary(manifest(), quiet);

  /** Walks `anim` east on `sprite` for `ms`, showing each frame as a scene does. */
  function walkEast(anim: CharacterAnimator, sprite: ReturnType<typeof fakeSprite>, ms: number) {
    const pos = { x: 0, y: 0 };
    let t = 0;
    for (; t <= ms; t += FRAME) {
      pos.x += (STRIDE * FRAME) / 1000;
      anim.show(sprite, anim.step(pos, t, FRAME, false));
    }
    return { pos, t };
  }

  it("should be a new animator for the look's sheet, turned the way the old one was", () => {
    const anim = new CharacterAnimator(art(), "warrior", "nw");
    const next = anim.wearing({ sheet: "char_mercenary_base" });
    expect(next).not.toBe(anim);
    expect(next.sheet).toBe("char_mercenary_base");
    expect(next.baked).toBe(true);
    expect(next.facing).toBe("nw");
    expect(anim.sheet).toBe("char_knight_base");
  });

  it("should carry the stride on at its place on the same sprite, never drawing it without a texture", () => {
    const sprite = fakeSprite();
    const anim = new CharacterAnimator(art(), "warrior");
    const { pos, t } = walkEast(anim, sprite, 500);
    sprite.at(5);
    const plays = sprite.plays.length;

    const next = anim.wearing({ sheet: "char_mercenary_base" });
    next.redress(sprite);

    expect(sprite.plays.slice(plays)).toEqual([{ key: "char_mercenary_base/walk/0", startFrame: 5 }]);
    expect(sprite.texture).not.toBe("");
    expect(sprite.texture).not.toBe(PLACEHOLDER_TEXTURE);
    // its pace carried too: the next frame still walks rather than standing for a beat
    pos.x += (STRIDE * FRAME) / 1000;
    expect(next.step(pos, t + FRAME, FRAME, false).animation).toBe("walk");
  });

  it("should keep a swing under way swinging, to its end", () => {
    const sprite = fakeSprite();
    const anim = new CharacterAnimator(art(), "warrior");
    const at = { x: 0, y: 0 };
    anim.attack(0, { x: 1, y: 0 });
    anim.show(sprite, anim.step(at, 0, FRAME, false));
    sprite.at(2);

    const next = anim.wearing({ sheet: "char_mercenary_base" });
    next.redress(sprite);

    expect(sprite.plays.at(-1)).toEqual({ key: "char_mercenary_base/attack/0", startFrame: 2 });
    expect(next.step(at, 300, FRAME, false).animation).toBe("attack");
    expect(next.step(at, 600, FRAME, false).animation).toBe("idle");
  });

  it("should only dress a body that has not stepped yet", () => {
    const sprite = fakeSprite();
    new CharacterAnimator(art(), "warrior").wearing({ sheet: "char_mercenary_base" }).redress(sprite);
    expect(sprite.frame).toBe("char_mercenary_base/idle/1/0");
    expect(sprite.plays).toEqual([]);
  });
});

// FS-1J1CB §D R29-R30: a Berserker's successive swings take the other hand, from his sheet's
// off-hand clips; every other sheet swings as it always has.
describe("CharacterAnimator: the Berserker's alternate hands (FS-1J1CB §D)", () => {
  const BERSERKER = "char_knight_berserker";
  /** The test manifest with the Berserker's sheet: the knight's clips, the run, and the off-hand attack. */
  function berserkerArt() {
    const m = manifest();
    m.sheets[BERSERKER] = {
      ...m.sheets.char_knight_base,
      animations: {
        ...m.sheets.char_knight_base.animations,
        run: clip(14, true, 8),
        attack_offhand: clip(12, false, 6),
      },
    };
    return new ArtLibrary(m, quiet);
  }
  const berserker = () => new CharacterAnimator(berserkerArt(), { sheet: BERSERKER });
  const still = { x: 0, y: 0 };
  const east = { x: 1, y: 0 };

  /** Swings `anim` at each time in `at`, standing, and returns the clip each one shows. */
  function swings(anim: CharacterAnimator, at: number[], swing = (_i: number) => ({})) {
    const sprite = fakeSprite();
    return at.map((t, i) => {
      anim.attack(t, east, swing(i));
      anim.show(sprite, anim.step(still, t, FRAME, false));
      return sprite.plays.at(-1);
    });
  }

  it("should play attack, attack_offhand, attack for three successive swings, right hand first (R29)", () => {
    expect(swings(berserker(), [0, 500, 1000])).toEqual([
      { key: `${BERSERKER}/attack/0`, startFrame: 0 },
      { key: `${BERSERKER}/attack_offhand/0`, startFrame: 0 },
      { key: `${BERSERKER}/attack/0`, startFrame: 0 },
    ]);
  });

  it("should still take the other hand when a swing is cut short by the next (Edge States)", () => {
    expect(swings(berserker(), [0, 100, 200]).map((p) => p?.key)).toEqual([
      `${BERSERKER}/attack/0`,
      `${BERSERKER}/attack_offhand/0`,
      `${BERSERKER}/attack/0`,
    ]);
  });

  it("should alternate a charge with the slashes around it (R29)", () => {
    const charge = (i: number) => (i === 1 ? { holdMs: CHARGE_MS } : {});
    expect(swings(berserker(), [0, 1000, 2000], charge).map((p) => p?.key)).toEqual([
      `${BERSERKER}/attack/0`,
      `${BERSERKER}/attack_offhand/0`,
      `${BERSERKER}/attack/0`,
    ]);
  });

  /** Moves `anim` along `v` (world px/s) for 300 ms, then swings at `aim`; the clip the swing plays. */
  function onTheMove(anim: CharacterAnimator, v: { x: number; y: number }, aim: { x: number; y: number }, at = 0) {
    const pos = { x: 0, y: 0 };
    anim.step(pos, at, FRAME, false);
    for (let t = FRAME; t <= 300; t += FRAME) {
      pos.x += (v.x * FRAME) / 1000;
      pos.y += (v.y * FRAME) / 1000;
      anim.step(pos, at + t, FRAME, false);
    }
    anim.attack(at + 300, aim);
    pos.x += (v.x * FRAME) / 1000;
    pos.y += (v.y * FRAME) / 1000;
    return anim.step(pos, at + 300 + FRAME, FRAME, false).animation;
  }

  it("should play attack every time on a sheet without the off-hand clip (R29)", () => {
    const anim = new CharacterAnimator(berserkerArt(), "warrior");
    expect(swings(anim, [0, 500, 1000]).map((p) => p?.key)).toEqual([
      "char_knight_base/attack/0",
      "char_knight_base/attack/0",
      "char_knight_base/attack/0",
    ]);
  });

  it("should play attack and attack_offhand on the move, turned to the aim, even on a sheet from an older bake that still carries the attacks on the move (FS-JS7C8 § Change: The knight's sprint R155, Edge States)", () => {
    const m = manifest();
    m.sheets[BERSERKER] = {
      ...m.sheets.char_knight_base,
      animations: {
        ...m.sheets.char_knight_base.animations,
        run: clip(14, true, 8),
        attack_offhand: clip(12, false, 6),
        walk_attack: clip(12, false, 6),
        backpedal_attack: clip(12, false, 6),
        walk_attack_offhand: clip(12, false, 6),
        backpedal_attack_offhand: clip(12, false, 6),
      },
    };
    const anim = new CharacterAnimator(new ArtLibrary(m, quiet), { sheet: BERSERKER });
    const toward = { x: 0, y: -200 };
    const away = { x: 0, y: 200 };
    const aim = { x: 0, y: -40 };
    expect(onTheMove(anim, toward, aim, 0)).toBe("attack");
    expect(onTheMove(anim, toward, aim, 1000)).toBe("attack_offhand");
    expect(onTheMove(anim, away, aim, 2000)).toBe("attack");
    expect(onTheMove(anim, away, aim, 3000)).toBe("attack_offhand");
  });

  it("should carry an off-hand swing on as the new sheet's attack, at the same point, when the body is re-dressed mid-swing (FS-1J1CB R21, R30)", () => {
    const sprite = fakeSprite(6); // as many frames as the fixture's swing clips
    const anim = berserker();
    const at = { x: 0, y: 0 };
    anim.attack(0, east);
    anim.show(sprite, anim.step(at, 0, FRAME, false));
    anim.attack(500, east);
    anim.show(sprite, anim.step(at, 500, FRAME, false));
    expect(sprite.plays.at(-1)).toEqual({ key: `${BERSERKER}/attack_offhand/0`, startFrame: 0 });
    sprite.at(3);

    // the base sheet has no off-hand clips, and the new motion's hand is the right (R30)
    const next = anim.wearing({ sheet: "char_knight_base" });
    next.redress(sprite);
    next.show(sprite, next.step(at, 500 + FRAME, FRAME, false));
    expect(sprite.plays.at(-1)).toEqual({ key: "char_knight_base/attack/0", startFrame: 3 });
  });

  it("should start a body re-dressed as a Berserker on the right hand (R30, Edge States: seen mid-session)", () => {
    const base = new CharacterAnimator(berserkerArt(), "warrior");
    swings(base, [0]);
    const next = base.wearing({ sheet: BERSERKER });
    expect(swings(next, [1000, 2000]).map((p) => p?.key)).toEqual([
      `${BERSERKER}/attack/0`,
      `${BERSERKER}/attack_offhand/0`,
    ]);
  });
});

// FS-7P736 R15: a rolling body plays its class's baked roll when the sheet has it, else strides its walk
// under the in-code tumble; nothing breaks with no roll clip baked
describe("a rolling body (FS-7P736 R15)", () => {
  /** The test manifest with the knight's sheet carrying an 8-frame roll at 12 fps (2/3 s, about 0.67 s). */
  const rollArt = () => {
    const m = manifest();
    m.sheets.char_knight_base.animations.roll = clip(12, false, 8);
    return new ArtLibrary(m, quiet);
  };
  const art = () => new ArtLibrary(manifest(), quiet);
  const west = { x: -1, y: 0 };
  const at = { x: 0, y: 0 };

  it("should know whether its sheet carries the roll clip", () => {
    expect(new CharacterAnimator(rollArt(), "warrior").rolls).toBe(true);
    expect(new CharacterAnimator(rollArt(), "mercenary").rolls).toBe(false);
    expect(new CharacterAnimator(ArtLibrary.empty(quiet), "warrior").rolls).toBe(false);
  });

  it("should play the baked roll from its first frame, turned to the roll, and not replay it while it rolls", () => {
    const sprite = fakeSprite();
    const anim = new CharacterAnimator(rollArt(), "warrior");
    anim.show(sprite, anim.step(at, 0, FRAME, false));
    anim.roll(west, FRAME);
    anim.show(sprite, anim.step(at, FRAME, FRAME, false));
    expect(sprite.plays.at(-1)).toEqual({ key: "char_knight_base/roll/4", startFrame: 0 });
    sprite.at(5);
    anim.roll(west, 2 * FRAME);
    anim.show(sprite, anim.step(at, 2 * FRAME, FRAME, false));
    expect(sprite.plays).toHaveLength(2);
    expect(sprite.anims.timeScale).toBe(1);
  });

  it("should roll afresh on the next roll, even the same way", () => {
    const sprite = fakeSprite();
    const anim = new CharacterAnimator(rollArt(), "warrior");
    anim.roll(west, 0);
    anim.show(sprite, anim.step(at, 0, FRAME, false));
    anim.roll(undefined, 667);
    anim.show(sprite, anim.step(at, 667, FRAME, false));
    anim.roll(west, 3400);
    anim.show(sprite, anim.step(at, 3400, FRAME, false));
    expect(sprite.plays.filter((p) => p.key.includes("/roll/"))).toEqual([
      { key: "char_knight_base/roll/4", startFrame: 0 },
      { key: "char_knight_base/roll/4", startFrame: 0 },
    ]);
  });

  it("should stride its walk turned to the roll on a sheet with no roll clip: nothing breaks", () => {
    const sprite = fakeSprite();
    const anim = new CharacterAnimator(art(), "warrior");
    anim.roll({ x: 0, y: 1 }, 0);
    anim.show(sprite, anim.step(at, 0, FRAME, false));
    expect(sprite.plays.at(-1)).toEqual({ key: "char_knight_base/walk/2", startFrame: 0 });
    expect(sprite.anims.timeScale).toBe(1);
  });

  it("should cut a swing short for the roll, and go back to what the body does once it ends", () => {
    const motion = new CharacterMotion("se", 500, { roll: true });
    motion.attack(0, { x: 0, y: -40 });
    expect(motion.step(at, 0, FRAME, false).animation).toBe("attack");
    motion.roll(west, 100);
    expect(motion.step(at, 100, FRAME, false)).toMatchObject({ animation: "roll", facing: "w" });
    motion.roll(undefined, 300);
    // the swing's window was cut short by the roll: it does not come back
    expect(motion.step(at, 300, FRAME, false)).toMatchObject({ animation: "idle", facing: "w" });
  });

  it("should carry a roll under way onto a re-dressed sheet without restarting it", () => {
    const sprite = fakeSprite();
    const anim = new CharacterAnimator(rollArt(), "warrior");
    anim.roll(west, 0);
    anim.show(sprite, anim.step(at, 0, FRAME, false));
    sprite.at(3);
    const next = anim.wearing({ sheet: "char_knight_base" });
    next.roll(west, FRAME);
    next.show(sprite, next.step(at, FRAME, FRAME, false));
    expect(sprite.plays).toHaveLength(1);
  });

  it("should never roll a dead body", () => {
    const anim = new CharacterAnimator(rollArt(), "warrior");
    anim.roll(west, 0);
    expect(anim.step(at, 0, FRAME, true).animation).toBe("death");
  });
});

// FS-4EC7Z §G R29, R32: one name for a clip under a palette variant, for every reader of a sheet's clips
describe("variantClip", () => {
  it("should name a variant's clip `<clip>_<variant>`, and the plain clip with none", () => {
    expect(variantClip("death", "b")).toBe("death_b");
    expect(variantClip("idle", undefined)).toBe("idle");
    expect(variantClip("idle", "")).toBe("idle");
  });
});

// FS-4X983 §D R19, R20, R23: a body sheet and its head layer driven as one figure
describe("CharacterAnimator: a layered figure (FS-4X983 §D)", () => {
  const BODY = "char_mercenary_base_m";
  const HEAD = "head_mercenary_base_m_human_tied";
  const LOOK = { sheet: BODY, head: HEAD };
  function layeredArt() {
    const m = manifest();
    m.atlases["characters-1"] = { image: "characters-1.png", width: 1024, height: 1024, sha256: "b".repeat(64) };
    const body = { ...m.sheets.char_mercenary_base, layer: "body" as const, masked: true as const, crown: 68 };
    m.sheets[BODY] = body;
    m.sheets[HEAD] = { ...body, atlas: "characters-1", layer: "head", body: BODY, crown: 75 };
    return new ArtLibrary(m, quiet);
  }

  /** A sprite that draws: the animator's slice, plus the display state a head copies off its body. */
  function fakeLayer() {
    const sprite = Object.assign(fakeSprite(), {
      x: 0,
      y: 0,
      originX: 0.5,
      originY: 0.5,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      flipX: false,
      flipY: false,
      alpha: 1,
      visible: true,
      depth: 0,
      tintTopLeft: 0xffffff,
      tintTopRight: 0xffffff,
      tintBottomLeft: 0xffffff,
      tintBottomRight: 0xffffff,
      tintMode: 0,
    });
    return Object.assign(sprite, {
      setOrigin(x: number, y: number) {
        sprite.origin = { x, y };
        sprite.originX = x;
        sprite.originY = y;
      },
      setScale(x: number, y = x) {
        sprite.scale = x;
        sprite.scaleX = x;
        sprite.scaleY = y;
      },
      setPosition(x: number, y: number) {
        sprite.x = x;
        sprite.y = y;
      },
      setRotation(r: number) {
        sprite.rotation = r;
      },
      setFlip(x: boolean, y: boolean) {
        sprite.flipX = x;
        sprite.flipY = y;
      },
      setAlpha(a: number) {
        sprite.alpha = a;
      },
      setVisible(v: boolean) {
        sprite.visible = v;
      },
      setDepth(d: number) {
        sprite.depth = d;
      },
      setTint(tl: number, tr = tl, bl = tl, br = tl) {
        Object.assign(sprite, { tintTopLeft: tl, tintTopRight: tr, tintBottomLeft: bl, tintBottomRight: br });
      },
      setTintMode(mode: number) {
        sprite.tintMode = mode;
      },
    });
  }
  const pair = () => ({ body: fakeLayer(), head: fakeLayer() });
  const walkE = { animation: "walk", facing: "e", direction: 0, timeScale: 1.5 } as const;

  it("should dress the head over the body on its own frame, at the body's anchor and scale", () => {
    const { body, head } = pair();
    const anim = new CharacterAnimator(layeredArt(), LOOK, "s");
    anim.dress(body, 1.5, head);
    expect([body.texture, body.frame]).toEqual(["art:characters-0", `${BODY}/idle/2/0`]);
    expect([head.texture, head.frame]).toEqual(["art:characters-1", `${HEAD}/idle/2/0`]);
    expect(head.origin).toEqual(body.origin);
    expect(head.scaleX).toBe(body.scaleX);
    expect(head.visible).toBe(true);
  });

  it("should change both layers' frame together, the head following the body's clip", () => {
    const { body, head } = pair();
    const anim = new CharacterAnimator(layeredArt(), LOOK);
    anim.dress(body, 1, head);
    anim.show(body, walkE, head);
    expect(head.frame).toBe(`${HEAD}/walk/0/0`);
    for (const i of [3, 4, 7, 0]) {
      body.at(i);
      anim.show(body, walkE, head);
      expect(head.frame).toBe(`${HEAD}/walk/0/${i}`);
    }
    // the head is set to the body's frame, never played: one clock, the body's
    expect(head.plays).toEqual([]);
  });

  it("should give the head whatever the scene did to the body: tint, alpha, visibility, place, turn, scale and flip", () => {
    const { body, head } = pair();
    const anim = new CharacterAnimator(layeredArt(), LOOK);
    anim.dress(body, 1, head);
    body.setTint(0x993322);
    body.setTintMode(1);
    body.setAlpha(0.4);
    body.setPosition(120, 64);
    body.setDepth(173.5);
    body.setRotation(1.2);
    body.setScale(0.6, 0.4);
    body.setOrigin(0.4, 0.6);
    body.setFlip(true, false);
    anim.follow(body, head);
    for (const key of ["tintTopLeft", "tintBottomRight", "tintMode", "alpha", "x", "y", "depth", "rotation", "scaleX", "scaleY", "originX", "originY", "flipX", "flipY", "visible"] as const)
      expect(head[key], key).toBe(body[key]);
    body.setVisible(false);
    body.setTint(0xffffff);
    anim.follow(body, head);
    expect(head.visible).toBe(false);
    expect(head.tintTopLeft).toBe(0xffffff);
  });

  it("should stand its name marker on the higher crown, the head's or the body's", () => {
    expect(new CharacterAnimator(layeredArt(), LOOK).crown).toBe(75);
    expect(new CharacterAnimator(layeredArt(), { sheet: BODY }).crown).toBe(68);
  });

  it("should hide the head sprite on a look with no head layer, or one not in", () => {
    const { body, head } = pair();
    new CharacterAnimator(layeredArt(), "mercenary").dress(body, 1, head);
    expect(head.visible).toBe(false);
    const missing = new CharacterAnimator(layeredArt(), { sheet: BODY, head: "head_mercenary_base_m_orc_none" });
    expect(missing.head).toBeUndefined();
    missing.show(body, walkE, head);
    expect(head.visible).toBe(false);
  });

  it("should re-dress both layers between one frame and the next, the head carried on its body's place", () => {
    const { body, head } = pair();
    const whole = new CharacterAnimator(layeredArt(), "mercenary");
    whole.dress(body, 1, head);
    const pos = { x: 0, y: 0 };
    for (let t = 0; t <= 300; t += FRAME) {
      pos.x += (200 * FRAME) / 1000;
      whole.show(body, whole.step(pos, t, FRAME, false), head);
    }
    body.at(5);
    const next = whole.wearing(LOOK);
    next.redress(body, 1, head);
    expect(body.plays.at(-1)).toEqual({ key: `${BODY}/walk/0`, startFrame: 5 });
    expect([head.frame, head.visible]).toEqual([`${HEAD}/walk/0/5`, true]);
    // and back to a whole figure: the head goes with its layer
    next.wearing({ sheet: "char_mercenary_base" }).redress(body, 1, head);
    expect(head.visible).toBe(false);
  });

  describe("recoloured by mask (FS-4X983 §C R14)", () => {
    /** A layer that records the render node roles set on it, as Phaser 4's `RenderNodes` component keeps them. */
    const recolourable = () => {
      const layer = fakeLayer() as ReturnType<typeof fakeLayer> & {
        roles: Record<string, string>;
        renderNodeData: Record<string, unknown>;
        setRenderNodeRole: NonNullable<RecolourSprite["setRenderNodeRole"]>;
      };
      layer.roles = {};
      layer.renderNodeData = {};
      layer.setRenderNodeRole = (key, node, data) => {
        if (node === null) delete layer.roles[key];
        else {
          layer.roles[key] = node;
          layer.renderNodeData[node] = data ?? {};
        }
      };
      return layer;
    };
    const tones = (layer: { renderNodeData: Record<string, unknown> }) =>
      (layer.renderNodeData[RECOLOUR_SUBMITTER] as { recolour: unknown }).recolour;

    it("should draw two appearances on one layer from the same page, each with its own tones, and no copy", () => {
      const art = layeredArt();
      const textures = new Set<string>();
      const dressed = [0, 2].map((skinShade) => {
        const body = recolourable();
        const head = recolourable();
        const look = figureLook(art, { class: "mercenary", appearance: { skinShade } });
        new CharacterAnimator(art, look, "s").dress(body, 1, head);
        textures.add(body.texture).add(head.texture);
        return { body, head };
      });
      // one colour page per layer, so one mask per layer: the shader samples both at the frame's UV
      expect(dressed[0].body.texture).toBe(dressed[1].body.texture);
      expect(dressed[0].head.texture).toBe(dressed[1].head.texture);
      expect(textures.size).toBe(2);
      for (const { body, head } of dressed) expect([body.roles.Submitter, head.roles.Submitter]).toEqual([RECOLOUR_SUBMITTER, RECOLOUR_SUBMITTER]);
      expect(tones(dressed[0].body)).not.toEqual(tones(dressed[1].body));
      expect(tones(dressed[0].head)).not.toEqual(tones(dressed[1].head));
    });

    it("should draw a whole figure as baked, its recolour taken off on a re-dress", () => {
      const art = layeredArt();
      const { body, head } = { body: recolourable(), head: recolourable() };
      const layered = new CharacterAnimator(art, figureLook(art, { class: "mercenary" }));
      layered.dress(body, 1, head);
      expect(body.roles.Submitter).toBe(RECOLOUR_SUBMITTER);
      layered.wearing({ sheet: "char_mercenary_base" }).redress(body, 1, head);
      expect(body.roles).toEqual({});
    });
  });
});
