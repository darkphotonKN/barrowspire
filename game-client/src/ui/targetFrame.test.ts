import { describe, expect, it } from "vitest";
import { MARKER_BAR } from "@/render/markers";
import { CHIP_DRAIN_MS, CHIP_HOLD_MS } from "@/render/markers/healthBar";
import type { MonsterState } from "@/types/gameState";
import {
  TARGET_FADE_IN_MS,
  TARGET_BOSS_FRAME,
  TARGET_FADE_OUT_MS,
  TARGET_FRAME,
  TargetFrame,
  targetFrameRect,
  type TargetFrameStage,
} from "./targetFrame";

// FS-48CTQ §C.4, §C.8, §E.14–17 (I-48CTQ-1): the target frame at the top centre.
// §D.12, §E.14 (I-48CTQ-2): the boss's wider frame.

const monster = (fields: Partial<MonsterState> = {}): MonsterState => ({
  entity_id: "m1",
  archetype: "ghoul",
  name: "Ghoul",
  level: 14,
  elite: false,
  boss: false,
  position: { x: 0, y: 0 },
  facing: { x: 1, y: 0 },
  action: "idle",
  current_health: 30,
  max_health: 120,
  ...fields,
});

/** A stand-in for the scene's factory: records each text and graphics, as they were left. */
function fakeStage() {
  const texts: ReturnType<typeof fakeText>[] = [];
  const graphics: ReturnType<typeof fakeGraphics>[] = [];
  const stage: TargetFrameStage = {
    text: (content, style) => {
      const t = fakeText(content, style);
      texts.push(t);
      return t;
    },
    graphics: () => {
      const g = fakeGraphics();
      graphics.push(g);
      return g;
    },
  };
  return { stage, texts, graphics };
}

function fakeText(
  content: string,
  style: { color: string; fontFamily: string },
) {
  const t = {
    content,
    style,
    x: 0,
    y: 0,
    alpha: 1,
    visible: true,
    depth: 0,
    scrollFactor: 1,
    destroyed: false,
    /** Roughly what a 15 px glyph sets at. */
    get width() {
      return t.content.length * 8;
    },
    setText(s: string) {
      t.content = s;
      return t;
    },
    setPosition(x: number, y: number) {
      t.x = x;
      t.y = y;
      return t;
    },
    setOrigin() {
      return t;
    },
    setAlpha(a: number) {
      t.alpha = a;
      return t;
    },
    setVisible(v: boolean) {
      t.visible = v;
      return t;
    },
    setDepth(d: number) {
      t.depth = d;
      return t;
    },
    setScrollFactor(f: number) {
      t.scrollFactor = f;
      return t;
    },
    destroy() {
      t.destroyed = true;
    },
  };
  return t;
}

function fakeGraphics() {
  let colour = 0;
  const g = {
    fills: [] as {
      colour: number;
      x: number;
      y: number;
      w: number;
      h: number;
    }[],
    strokes: [] as {
      colour: number;
      x: number;
      y: number;
      w: number;
      h: number;
    }[],
    lineColour: 0,
    /** How many times it has been drawn: each draw starts with a clear. */
    draws: 0,
    alpha: 1,
    visible: true,
    depth: 0,
    scrollFactor: 1,
    destroyed: false,
    clear() {
      g.fills = [];
      g.strokes = [];
      g.draws += 1;
      return g;
    },
    fillStyle(c: number) {
      colour = c;
      return g;
    },
    fillRect(x: number, y: number, w: number, h: number) {
      g.fills.push({ colour, x, y, w, h });
      return g;
    },
    lineStyle(_w: number, c: number) {
      g.lineColour = c;
      return g;
    },
    strokeRect(x: number, y: number, w: number, h: number) {
      g.strokes.push({ colour: g.lineColour, x, y, w, h });
      return g;
    },
    setAlpha(a: number) {
      g.alpha = a;
      return g;
    },
    setVisible(v: boolean) {
      g.visible = v;
      return g;
    },
    setDepth(d: number) {
      g.depth = d;
      return g;
    },
    setScrollFactor(f: number) {
      g.scrollFactor = f;
      return g;
    },
    destroy() {
      g.destroyed = true;
    },
  };
  return g;
}

/** A frame shown at full alpha on `target`, centred on `centreX`. */
function shownFrame(target: MonsterState, centreX = 540) {
  const parts = fakeStage();
  const frame = new TargetFrame(parts.stage, () => centreX);
  frame.update(TARGET_FADE_IN_MS, target, false);
  const live = () => parts.texts.filter((t) => t.visible && t.content !== "");
  return { ...parts, frame, live };
}

describe("TargetFrame (FS-48CTQ §C.4, §E.17)", () => {
  it.each([
    ["above its maximum", 150, 120, 1],
    ["with no maximum", 5, 0, 1],
    ["below zero", -4, 120, 0],
  ])("should clamp the bar to 0–1 with health %s", (_, hp, max, ratio) => {
    const { graphics } = shownFrame(
      monster({ current_health: hp, max_health: max }),
    );
    const fills = graphics.flatMap((g) => g.fills);
    const backing = fills.find((f) => f.colour === MARKER_BAR.trough)!;
    const fill = fills.filter((f) => f.colour === MARKER_BAR.hp);
    expect(fill.reduce((w, f) => w + f.w, 0)).toBeCloseTo(backing.w * ratio, 0);
  });

  it.each([
    [1, 71],
    [1.5, 106 / 1.5],
    [2, 71],
  ])(
    "should round the bar's fill to whole backing px at render scale %s, as the overhead bar does (review T1)",
    (scale, want) => {
      const parts = fakeStage();
      const frame = new TargetFrame(
        parts.stage,
        () => 540,
        () => scale,
      );
      // 30% of the 236-unit bar is 70.8 logical units: 70.8, 106.2 and 141.6 backing px
      frame.update(16, monster({ current_health: 36, max_health: 120 }), false);
      const hp = parts.graphics
        .flatMap((g) => g.fills)
        .find((f) => f.colour === MARKER_BAR.hp)!;
      expect(hp.w).toBeCloseTo(want, 6);
      expect(Number.isInteger(Math.round(hp.w * scale * 1e6) / 1e6)).toBe(true);
    },
  );

  it("should follow the monster's health every update", () => {
    const parts = fakeStage();
    const frame = new TargetFrame(parts.stage, () => 540);
    frame.update(16, monster({ current_health: 120 }), false);
    frame.update(16, monster({ current_health: 60 }), false);
    const fills = parts.graphics.flatMap((g) => g.fills);
    const backing = fills.find((f) => f.colour === MARKER_BAR.trough)!;
    const hp = fills.find((f) => f.colour === MARKER_BAR.hp)!;
    expect(hp.w).toBeCloseTo(backing.w / 2, 0);
  });
});

describe("TargetFrame fades and covers (FS-48CTQ §C.8, §E.15–16)", () => {
  it("should switch from one monster to another at once, with no fade", () => {
    const { frame, live } = shownFrame(monster());
    frame.update(
      16,
      monster({ entity_id: "m2", name: "Troll", archetype: "troll", level: 9 }),
      false,
    );
    expect(live().map((t) => [t.content, t.alpha])).toEqual([
      ["Troll · Lv 9", 1],
    ]);
  });

  it("should drop a common monster's line when it goes from an elite to it", () => {
    const { frame, live } = shownFrame(
      monster({ name: "Hollow Ghoul", elite: true }),
    );
    frame.update(16, monster({ entity_id: "m2" }), false);
    expect(live().map((t) => t.content)).toEqual(["Ghoul · Lv 14"]);
  });

  it("should hide at once while covered (the spectate HUD, the floor-change veil), and fade back after", () => {
    const { frame, texts, graphics } = shownFrame(monster());
    frame.update(16, monster(), true);
    expect([...texts, ...graphics].every((p) => !p.visible)).toBe(true);
    frame.update(60, monster(), false);
    expect(texts.find((t) => t.visible)?.alpha).toBeCloseTo(0.5);
  });

});

/** The bar's backing and the panel as drawn, the latest draw only. */
const drawnBar = (parts: ReturnType<typeof fakeStage>) => {
  const fills = parts.graphics.flatMap((g) => g.fills);
  return {
    panel: fills[0],
    backing: fills.find((f) => f.colour === MARKER_BAR.trough)!,
    hp: fills.find((f) => f.colour === MARKER_BAR.hp),
  };
};

const demon = (fields: Partial<MonsterState> = {}) =>
  monster({
    entity_id: "boss",
    archetype: "demon",
    name: "Demon",
    level: 12,
    boss: true,
    current_health: 600,
    max_health: 1200,
    ...fields,
  });

// FS-VHGE7 §C R28 (I-VHGE7-3): the blood demon takes the boss frame by `boss: true`, and is named
// by the server's plate, as the green demon is.
describe("the blood demon's frame (FS-VHGE7 §C R28)", () => {
  const bloodDemon = demon({
    entity_id: "blood",
    archetype: "blood_demon",
    name: "Blood Demon",
    level: 9,
  });

  it("should switch at once between the two bosses, naming each by its own plate", () => {
    const parts = fakeStage();
    const frame = new TargetFrame(parts.stage, () => 540);
    frame.update(TARGET_FADE_IN_MS, demon(), false);
    frame.update(16, bloodDemon, false);
    const live = parts.texts.filter((t) => t.visible && t.content !== "");
    expect(live.map((t) => t.content)).toEqual(["Blood Demon · Lv 9"]);
    expect(drawnBar(parts).panel.w).toBe(TARGET_BOSS_FRAME.width);
  });
});

// FS-C8VM7 §F R35: a champion, a variant sent with `boss: true`, wears the boss plate and frame,
// named by the server, as every boss is.
describe("the frame's damage chip (FS-48CTQ §F.22)", () => {
  const chipOf = (parts: ReturnType<typeof fakeStage>) =>
    parts.graphics.flatMap((g) => g.fills).find((f) => f.colour === MARKER_BAR.chip);

  it("should chip a hit on the monster it names, drain it and stop", () => {
    const parts = fakeStage();
    const frame = new TargetFrame(parts.stage, () => 540);
    frame.update(TARGET_FADE_IN_MS, monster({ current_health: 120 }), false);
    frame.update(16, monster({ current_health: 60 }), false);
    const trough = drawnBar(parts).backing;
    expect(chipOf(parts)!.w).toBeCloseTo(trough.w / 2, 0);
    for (let t = 0; t < CHIP_HOLD_MS + CHIP_DRAIN_MS + 32; t += 16)
      frame.update(16, monster({ current_health: 60 }), false);
    expect(chipOf(parts)).toBeUndefined();
    const settled = parts.graphics[0].draws;
    for (let i = 0; i < 20; i++) frame.update(16, monster({ current_health: 60 }), false);
    expect(parts.graphics[0].draws).toBe(settled);
  });

  it("should carry no chip from one monster to the next", () => {
    const parts = fakeStage();
    const frame = new TargetFrame(parts.stage, () => 540);
    frame.update(TARGET_FADE_IN_MS, monster({ current_health: 120 }), false);
    frame.update(16, monster({ current_health: 60 }), false);
    frame.update(16, monster({ entity_id: "m2", current_health: 30 }), false);
    expect(chipOf(parts)).toBeUndefined();
  });

  it("should draw the frame once while nothing it shows changes", () => {
    const parts = fakeStage();
    const frame = new TargetFrame(parts.stage, () => 540);
    for (let i = 0; i < 30; i++) frame.update(16, monster(), false);
    expect(parts.graphics[0].draws).toBe(1);
  });
});

// FS-56CKV §Change: Map name, E7: the map name and the dev readout give way to the frame where
// they meet, so the frame says where it stands while it is shown
describe("the frame's shown box (FS-56CKV §Change: Map name, E7)", () => {
  it("should have none before it names a monster", () => {
    const { stage } = fakeStage();
    expect(new TargetFrame(stage, () => 540).shownRect()).toBeNull();
  });

  it.each([
    [false, TARGET_FRAME],
    [true, TARGET_BOSS_FRAME],
  ])("should be its frame's own box while shown, a boss %s, and none once it has faded out or is covered", (boss, size) => {
    const { frame } = shownFrame(monster({ boss }), 640);
    expect(frame.shownRect()).toEqual(targetFrameRect(640, size));
    // fading out it still stands there
    frame.update(TARGET_FADE_OUT_MS / 2, null, false);
    expect(frame.shownRect()).toEqual(targetFrameRect(640, size));
    frame.update(TARGET_FADE_OUT_MS, null, false);
    expect(frame.shownRect()).toBeNull();
    frame.update(TARGET_FADE_IN_MS, monster({ boss }), false);
    frame.update(16, monster({ boss }), true);
    expect(frame.shownRect()).toBeNull();
  });
});
