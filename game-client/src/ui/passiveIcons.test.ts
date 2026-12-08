import { describe, expect, it, vi } from "vitest";
import { ABILITY_ICONS, ABILITY_ICON_SLOT, type AbilityIconPen } from "./abilityIcons";
import { Knockout, TREE_INK, type Pt } from "./knockout";
import {
  LOCK_ICON,
  PASSIVE_ICONS,
  PASSIVE_ICON_KEYS,
  PICTURE_MARGIN,
  drawPassiveIconLines,
  fitIcon,
  nodeIcon,
  type PassiveIconKey,
} from "./passiveIcons";

// FS-8RZ51 §G R40 (I-8RZ51-10, I-8RZ51-11) and §Change: Tree v2 V29 (I-8RZ51-19): the passive tree's
// four traversal pictures and every class's six each, knockouts for the one renderer (ADR-0080) with
// their line glyphs, in the ability bar's shape (`AbilityIcon`) and its 30 px box, each fitted to its
// plate; and the lock mark's padlock.

const TRAVERSAL = ["vitality", "might", "haste", "fleetness"] as const;

const EVERY = [
  ...TRAVERSAL,
  "heavy_hand",
  "thick_skin",
  "long_wind",
  "bull_rush",
  "guardian",
  "berserker",
  "kindling",
  "deep_well",
  "wide_volley",
  "searing",
  "spellwarden",
  "pyromancer",
  "quick_draw",
  "fleet_foot",
  "eagle_eye",
  "hunters_breath",
  "hunter",
  "shadow_ranger",
  "keen_edge",
  "practiced_guard",
  "bloodied_riposte",
  "steady_hand",
  "duelist",
  "sellsword",
] as const;

const HALF = ABILITY_ICON_SLOT / 2;
const inSlot = ([x, y]: Pt) => Math.abs(x) <= HALF && Math.abs(y) <= HALF;

/** A recording pen: lines only, as the fallback's graphics. */
function pen() {
  const calls: { m: string; args: number[] }[] = [];
  const rec =
    (m: string) =>
    (...args: number[]) => {
      calls.push({ m, args });
      return g;
    };
  const g = {
    lineStyle: rec("lineStyle"),
    beginPath: rec("beginPath"),
    moveTo: rec("moveTo"),
    lineTo: rec("lineTo"),
    closePath: rec("closePath"),
    strokePath: rec("strokePath"),
    strokeCircle: rec("strokeCircle"),
  };
  return { g: g as unknown as AbilityIconPen, calls };
}

/**
 * A scene that can make textures, as the game's does: every call chains, and the render texture and
 * its shadow record their tint and alpha.
 */
function texturingScene() {
  const images: { tints: number[]; alpha?: number }[] = [];
  const chain = (rec: { tints: number[]; alpha?: number }, extra: Record<string, unknown> = {}): unknown => {
    const self: unknown = new Proxy(extra, {
      get: (t, prop: string) => {
        if (prop in t) return t[prop];
        if (prop === "setTint") return (...tints: number[]) => ((rec.tints = tints), self);
        if (prop === "setAlpha") return (a: number) => ((rec.alpha = a), self);
        return () => self;
      },
    });
    return self;
  };
  const scene = {
    make: { graphics: () => chain({ tints: [] }) },
    add: {
      renderTexture: (_x: number, _y: number, width: number, height: number) => {
        const rec = { tints: [] as number[] };
        images.push(rec);
        return chain(rec, { width, height, texture: {} });
      },
      image: () => chain({ tints: [] }),
    },
    children: { moveBelow: () => {} },
  };
  return { scene: scene as never, images };
}

/** Every point a picture puts down: its silhouette, its cuts, its holes' and rings' reach, its lines. */
function reach(icon: { picture: { silhouette: readonly (readonly Pt[])[]; cuts: readonly ({ path: readonly Pt[] } | { ring: { x: number; y: number; r: number } })[]; holes?: readonly { x: number; y: number; r: number }[] } }): Pt[] {
  const ring = ({ x, y, r }: { x: number; y: number; r: number }): Pt[] => [
    [x - r, y - r],
    [x + r, y + r],
  ];
  return [
    ...icon.picture.silhouette.flat(),
    ...icon.picture.cuts.flatMap((c) => ("ring" in c ? ring(c.ring) : c.path)),
    ...(icon.picture.holes ?? []).flatMap(ring),
  ];
}

describe("passiveIcons (FS-8RZ51 R40, V29: the traversal four, and six per class)", () => {
  it("should give every listed key its picture", () => {
    for (const key of PASSIVE_ICON_KEYS) expect(PASSIVE_ICONS[key], key).toBeDefined();
  });

  it("should give each traversal picture its own silhouette, unlike every other picture's", () => {
    const sig = (key: PassiveIconKey) => JSON.stringify(PASSIVE_ICONS[key].picture.silhouette);
    for (const key of TRAVERSAL) for (const other of EVERY) if (other !== key) expect(sig(key)).not.toBe(sig(other));
  });

  it("should hand a node its picture by key: the tree's own, or the tree ability's from the ability bar itself", () => {
    expect(nodeIcon("guardian")).toBe(PASSIVE_ICONS.guardian);
    expect(nodeIcon("earthbreaker")).toBe(ABILITY_ICONS.earthbreaker);
  });

  it.each(EVERY)("should give %s a silhouette and its points, cuts and holes inside the 30 px box", (key) => {
    const { picture } = PASSIVE_ICONS[key];
    expect(picture.silhouette.length).toBeGreaterThan(0);
    for (const shape of picture.silhouette) {
      expect(shape.length, `${key}: a closed shape has at least three points`).toBeGreaterThanOrEqual(3);
      for (const p of shape) expect(inSlot(p), `${key} silhouette point ${p}`).toBe(true);
    }
    for (const cut of picture.cuts) {
      if ("ring" in cut) {
        const { x, y, r } = cut.ring;
        expect(Math.abs(x) + r <= HALF && Math.abs(y) + r <= HALF, `${key} ring`).toBe(true);
      } else {
        expect(cut.path.length, `${key}: a cut runs through two points at least`).toBeGreaterThanOrEqual(2);
        for (const p of cut.path) expect(inSlot(p), `${key} cut point ${p}`).toBe(true);
      }
    }
    for (const { x, y, r } of picture.holes ?? []) {
      expect(Math.abs(x) + r <= HALF && Math.abs(y) + r <= HALF, `${key} hole`).toBe(true);
    }
  });
});

describe("a picture fitted to its plate (V23, V29)", () => {
  it("should keep a picture inside its plate less the margin, about its centre", () => {
    const size = 32;
    const icon = fitIcon(PASSIVE_ICONS.guardian, size);
    const room = size / 2 - PICTURE_MARGIN;
    for (const [x, y] of reach(icon)) expect(Math.max(Math.abs(x), Math.abs(y))).toBeLessThanOrEqual(room + 0.01);
    for (const line of icon.lines) if (!("ring" in line)) for (const [x, y] of line.path) expect(Math.max(Math.abs(x), Math.abs(y))).toBeLessThanOrEqual(room + 0.01);
  });
});

describe("the lock mark's padlock (V25, V29)", () => {
  it("should be a padlock inside the box, with a keyhole and lines", () => {
    expect(LOCK_ICON.picture.silhouette.length).toBeGreaterThanOrEqual(2);
    expect(LOCK_ICON.picture.holes?.length).toBeGreaterThan(0);
    for (const p of reach(LOCK_ICON)) expect(inSlot(p)).toBe(true);
    expect(LOCK_ICON.lines.length).toBeGreaterThan(0);
  });
});

describe("passiveIcons through the one renderer (ADR-0080)", () => {
  it("should draw a picture as a knockout on a scene that makes textures, without falling back", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { scene, images } = texturingScene();
    const lost = vi.fn();
    const knockout = new Knockout({ scene, depth: 1105, picture: PASSIVE_ICONS.guardian.picture, ink: TREE_INK, lost });
    expect(knockout.show({ x: 100, y: 100, width: 36, height: 36 }, false)).toBe(true);
    expect(images).toHaveLength(1);
    expect(lost).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    knockout.destroy();
    vi.restoreAllMocks();
  });
});

describe("passiveIcons (ADR-0080 fallback: a line glyph where no texture can be made)", () => {
  it.each(EVERY)("should give %s a non-empty line glyph inside the box", (key) => {
    const { lines } = PASSIVE_ICONS[key];
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      if ("ring" in line) expect(line.ring.r).toBeGreaterThan(0);
      else {
        expect(line.path.length).toBeGreaterThanOrEqual(2);
        for (const p of line.path) expect(inSlot(p), `${key} line point ${p}`).toBe(true);
      }
    }
  });

  it("should stroke a glyph's lines about the box's centre and fill nothing", () => {
    const { g, calls } = pen();
    drawPassiveIconLines(g, "guardian", 100, 50, 7, 0.6);
    const strokes = calls.filter((c) => c.m === "strokePath" || c.m === "strokeCircle");
    expect(strokes.length).toBe(PASSIVE_ICONS.guardian.lines.length);
    for (const c of calls.filter((c) => c.m === "moveTo" || c.m === "lineTo" || c.m === "strokeCircle")) {
      expect(Math.abs(c.args[0] - 100)).toBeLessThanOrEqual(HALF);
      expect(Math.abs(c.args[1] - 50)).toBeLessThanOrEqual(HALF);
    }
    expect(calls.some((c) => c.m.startsWith("fill"))).toBe(false);
  });
});
