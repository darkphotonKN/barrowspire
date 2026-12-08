import { afterEach, describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";
import { viewport } from "@/render/viewport";
import { palette } from "@/utils/canvasPalette";
import { HudCorner, cornerPicture, type CornerIconSpec } from "./HudCorner";
import { cornerIconFrame } from "./hudCornerLayout";
import { GLYPH_LINE_W, envelopeKnockout } from "./MailboxEnvelope";
import { CLASPED_BOOK } from "./knockoutClaspedBook";

// FS-3EBCA §A R3–R5, §B R6–R11. I-3EBCA-1: the corner row as a scene draws it, on a recording stand-in
// for the Phaser scene. The glyph and silhouette geometry is not pinned here: presses, covers, labels,
// the knockout's texture lifecycle, the line fallback and the sounds are.

interface FakeZone {
  x: number;
  y: number;
  width: number;
  height: number;
  depth?: number;
  handCursor?: boolean;
  handlers: Record<string, () => void>;
  destroyed: boolean;
}
interface FakeGraphics {
  strokes: number[];
  /** Every drawing call, by name, since the last clear. */
  calls: string[];
  /** Every drawing call with its arguments, since the last clear. */
  ops: { m: string; args: number[] }[];
  depth?: number;
  destroyed: boolean;
}
/** A render texture, as the knockout made it (FS-3EBCA § Change: … a bronze knockout rucksack). */
interface FakeTexture {
  x: number;
  y: number;
  width: number;
  height: number;
  scale?: number;
  tints?: number[];
  alpha?: number;
  /** What was done to it, in order: each `draw` and `erase` with the graphics it took, and `render`. */
  log: { m: "draw" | "erase" | "render"; g?: FakeGraphics }[];
  destroyed: boolean;
}
/** An image made with `add.image`: a knockout's shadow, on its texture's own texture (FS-S8Z2Y R1). */
interface FakeImage {
  x: number;
  y: number;
  /** The render texture whose texture it shows. */
  of?: FakeTexture;
  tints?: number[];
  destroyed: boolean;
}
/**
 * What the stand-in can make: `none` is the plain stand-in (no `make`, no `add.renderTexture`),
 * `ok` adds both, recording what they are given, and `throws` adds both with an
 * `add.renderTexture` that throws.
 */
type TextureMode = "none" | "ok" | "throws";
interface FakeText {
  words: string;
  x: number;
  y: number;
  depth?: number;
  destroyed: boolean;
}

function fakeScene(texture: TextureMode = "none") {
  const zones: FakeZone[] = [];
  const graphics: FakeGraphics[] = [];
  /** The graphics made off the display list (`make.graphics`), and whether each was to be added. */
  const made: FakeGraphics[] = [];
  const madeAdded: (boolean | undefined)[] = [];
  const textures: FakeTexture[] = [];
  const images: FakeImage[] = [];
  const attempts = { renderTexture: 0 };
  const texts: FakeText[] = [];
  const recordOf = new Map<unknown, FakeGraphics>();
  /** The textures and images in drawing order, as Phaser's display list keeps them. */
  const list: unknown[] = [];
  const objectOf = new Map<unknown, unknown>();
  const onList = <T>(self: T, rec: unknown) => (list.push(self), objectOf.set(self, rec), self);
  const offList = (self: unknown) => list.includes(self) && list.splice(list.indexOf(self), 1);
  const textureOf = new Map<unknown, FakeTexture>();
  const newGraphics = (into: FakeGraphics[]) => {
    const rec: FakeGraphics = { strokes: [], calls: [], ops: [], destroyed: false };
    into.push(rec);
    const self: Record<string, unknown> = {};
    recordOf.set(self, rec);
    for (const m of [
      "setScrollFactor",
      "fillStyle",
      "fillRect",
      "fillRoundedRect",
      "strokeRoundedRect",
      "strokeRect",
      "lineBetween",
      "fillCircle",
      "strokeCircle",
      "beginPath",
      "arc",
      "closePath",
      "strokePath",
      "fillPath",
      "fillTriangle",
      "fillGradientStyle",
      "moveTo",
      "lineTo",
      "fillPoints",
      "strokePoints",
      "fillEllipse",
      "strokeEllipse",
      "setAlpha",
    ])
      self[m] = (...args: number[]) => (rec.calls.push(m), rec.ops.push({ m, args }), self);
    self.clear = () => ((rec.strokes = []), (rec.calls = []), (rec.ops = []), self);
    self.lineStyle = (w: number, colour: number, alpha: number) => (
      rec.strokes.push(colour), rec.ops.push({ m: "lineStyle", args: [w, colour, alpha] }), self
    );
    self.setDepth = (d: number) => ((rec.depth = d), self);
    self.setScale = () => self;
    self.setPosition = () => self;
    self.destroy = () => void (rec.destroyed = true);
    return self;
  };
  const renderTexture = (x: number, y: number, width: number, height: number) => {
    attempts.renderTexture++;
    if (texture === "throws") throw new Error("stand-in: no framebuffer");
    const t: FakeTexture = { x, y, width, height, log: [], destroyed: false };
    textures.push(t);
    const own = {};
    textureOf.set(own, t);
    const self: Record<string, unknown> = {
      width,
      height,
      texture: own,
      setScrollFactor: () => self,
      setDepth: () => self,
      setScale: (sc: number) => ((t.scale = sc), self),
      setPosition: (nx: number, ny: number) => ((t.x = nx), (t.y = ny), self),
      setTint: (...c: number[]) => ((t.tints = c.length === 1 ? [c[0], c[0], c[0], c[0]] : c), self),
      setAlpha: (a: number) => ((t.alpha = a), self),
      draw: (e: unknown) => (t.log.push({ m: "draw", g: recordOf.get(e) }), self),
      erase: (e: unknown) => (t.log.push({ m: "erase", g: recordOf.get(e) }), self),
      render: () => (t.log.push({ m: "render" }), self),
      destroy: () => void ((t.destroyed = true), offList(self)),
    };
    return onList(self, t);
  };
  const image = (x: number, y: number, of: unknown) => {
    const i: FakeImage = { x, y, of: textureOf.get(of), destroyed: false };
    images.push(i);
    const self: Record<string, unknown> = {
      setScrollFactor: () => self,
      setDepth: () => self,
      setScale: () => self,
      setPosition: (nx: number, ny: number) => ((i.x = nx), (i.y = ny), self),
      setTint: (...c: number[]) => ((i.tints = c.length === 1 ? [c[0], c[0], c[0], c[0]] : c), self),
      setTintMode: () => self,
      setAlpha: () => self,
      destroy: () => void ((i.destroyed = true), offList(self)),
    };
    return onList(self, i);
  };
  // Phaser's List.moveBelow (src/utils/array/MoveBelow.js): child1 to just under child2, if above it
  const children = {
    list,
    moveBelow: (child1: unknown, child2: unknown) => {
      const [at, base] = [list.indexOf(child1), list.indexOf(child2)];
      if (at < 0 || base < 0) throw new Error("Supplied items must be elements of the same array");
      if (at > base) list.splice(base, 0, ...list.splice(at, 1));
    },
  };
  const add = {
    graphics: () => newGraphics(graphics),
    ...(texture === "none" ? {} : { renderTexture, image }),
    zone: (x: number, y: number, width: number, height: number) => {
      const z: FakeZone = { x, y, width, height, handlers: {}, destroyed: false };
      zones.push(z);
      const self: Record<string, unknown> = {
        setOrigin: () => self,
        setScrollFactor: () => self,
        setDepth: (d: number) => ((z.depth = d), self),
        setInteractive: (o?: { useHandCursor?: boolean }) => ((z.handCursor = !!o?.useHandCursor), self),
        setPosition: (nx: number, ny: number) => ((z.x = nx), (z.y = ny), self),
        on: (event: string, fn: () => void) => ((z.handlers[event] = fn), self),
        destroy: () => void (z.destroyed = true),
      };
      return self;
    },
    text: (x: number, y: number, words: string) => {
      const t: FakeText = { words, x, y, destroyed: false };
      texts.push(t);
      const self: Record<string, unknown> = {
        width: words.length * 6,
        setOrigin: () => self,
        setScrollFactor: () => self,
        setDepth: (d: number) => ((t.depth = d), self),
        setPosition: (nx: number, ny: number) => ((t.x = nx), (t.y = ny), self),
        destroy: () => void (t.destroyed = true),
      };
      return self;
    },
  };
  const make = {
    graphics: (_config: object, addToScene?: boolean) => (madeAdded.push(addToScene), newGraphics(made)),
  };
  const scene = (texture === "none" ? { add } : { add, make, children }) as unknown as Phaser.Scene;
  const liveTexts = () => texts.filter((t) => !t.destroyed);
  /** The display list's records, in drawing order. */
  const order = () => list.map((o) => objectOf.get(o));
  return { scene, zones, graphics, made, madeAdded, textures, images, attempts, liveTexts, order };
}

function setup(icons?: CornerIconSpec[], texture: TextureMode = "none") {
  const stage = fakeScene(texture);
  const press = { menu: vi.fn(), inventory: vi.fn(), character: vi.fn(), party: vi.fn() };
  const corner = new HudCorner(stage.scene, {
    icons: icons ?? [
      { icon: "menu", press: press.menu },
      { icon: "inventory", press: press.inventory },
      { icon: "character", press: press.character },
      { icon: "party", press: press.party },
    ],
  });
  const zoneAt = (icon: "menu" | "inventory" | "character" | "party" | "mail") => {
    const f = cornerIconFrame(icon, viewport);
    return stage.zones.find((z) => !z.destroyed && z.x === f.x && z.y === f.y)!;
  };
  return { ...stage, press, corner, zoneAt };
}

/** The live texture standing on an icon's slot. */
const slotOf = (icon: "menu" | "inventory" | "character" | "party" | "mail") => {
  const f = cornerIconFrame(icon, viewport);
  return { f, cx: f.x + f.width / 2, cy: f.y + f.height / 2 };
};
const textureOn = (env: ReturnType<typeof setup>, icon: "menu" | "inventory" | "character" | "party" | "mail") => {
  const { cx, cy } = slotOf(icon);
  const on = env.textures.filter((t) => !t.destroyed && t.x === cx && t.y === cy);
  expect(on).toHaveLength(1);
  return on[0];
};
const SHADOW_OF = (env: ReturnType<typeof setup>, t: FakeTexture) => {
  const on = env.images.filter((i) => i.of === t);
  expect(on).toHaveLength(1);
  return on[0];
};
const FULL_ROW = (): CornerIconSpec[] => [
  { icon: "menu" },
  { icon: "inventory" },
  { icon: "character" },
  { icon: "party" },
  { icon: "mail", greyed: true },
];
const TOWN_ROW = (): CornerIconSpec[] => [
  { icon: "menu", press: vi.fn() },
  { icon: "inventory", press: vi.fn() },
  { icon: "character", press: vi.fn() },
  { icon: "party", press: vi.fn() },
];
const ICONS = ["menu", "inventory", "character", "party", "mail"] as const;
/** The fills a graphics lays down: a knockout's silhouette must be the only one made in a texture. */
const FILLS = ["fillStyle", "fillRect", "fillRoundedRect", "fillCircle", "fillPath", "fillTriangle", "fillGradientStyle"];

describe("HudCorner (FS-3EBCA R2–R4: the plates)", () => {
  afterEach(() => viewport.set({ width: 1080, height: 720, renderScale: 1 }));

  // the owner, 2026-11-14: 「所有hover鼠標都要維持骨手」 (FS-KYPQ9 § Change: Every hover keeps the bone hand)
  it("should give each icon a pressable plate with the bone hand over it", () => {
    const env = setup();
    for (const icon of ["menu", "inventory", "character", "party"] as const) {
      const z = env.zoneAt(icon);
      expect(z).toBeDefined();
      expect(z.handCursor).toBe(false);
    }
  });

  it("should move every plate to the corner when the view widens (FS-ZAJMH R13)", () => {
    const env = setup();
    viewport.set({ width: 1280, height: 720, renderScale: 1 });
    env.corner.relayout();
    expect(env.corner.covers(1230, 680)).toBe(true);
    // left of the leftmost plate drawn (Party at 1280)
    expect(env.corner.covers(1000, 680)).toBe(false);
  });
});

describe("HudCorner (FS-3EBCA R5: hover labels)", () => {
  it.each([
    ["menu", "Menu (Esc)"],
    ["inventory", "Inventory (I)"],
    ["character", "Character (C)"],
    ["party", "Party (T)"],
  ] as const)("should name %s under the pointer, and take the label down on leaving", (icon, words) => {
    const env = setup();
    env.zoneAt(icon).handlers.pointerover();
    expect(env.liveTexts().find((t) => t.words === words)).toBeDefined();
    env.zoneAt(icon).handlers.pointerout();
    expect(env.liveTexts().find((t) => t.words === words)).toBeUndefined();
  });
});

describe("HudCorner (FS-3EBCA R6–R8, R11: presses)", () => {
  it("should call each icon's press", () => {
    const env = setup();
    env.zoneAt("menu").handlers.pointerdown();
    env.zoneAt("inventory").handlers.pointerdown();
    env.zoneAt("character").handlers.pointerdown();
    env.zoneAt("party").handlers.pointerdown();
    expect(env.press.menu).toHaveBeenCalledTimes(1);
    expect(env.press.inventory).toHaveBeenCalledTimes(1);
    expect(env.press.character).toHaveBeenCalledTimes(1);
    expect(env.press.party).toHaveBeenCalledTimes(1);
  });

  it("should say which points it covers, for the world's press to leave alone (R10)", () => {
    const env = setup();
    expect(env.corner.covers(1030, 680)).toBe(true);
    expect(env.corner.covers(800, 680)).toBe(false);
  });

  // FS-3EBCA R18 (owner 2026-11-12: "menu無法再按一次icon關閉"): the open menu's blocker lets the
  // Menu plate alone through, so the row says which points are that one plate's.
  it("should say which points one icon's plate covers, and no other's", () => {
    const env = setup();
    expect(env.corner.covers(1030, 680, "menu")).toBe(true);
    expect(env.corner.covers(1010, 658, "menu")).toBe(true);
    expect(env.corner.covers(969, 680, "menu")).toBe(false);
    expect(env.corner.covers(1002, 680, "menu")).toBe(false);
    expect(env.corner.covers(969, 680, "inventory")).toBe(true);
  });

  it("should take everything down on destroy", () => {
    const env = setup();
    env.zoneAt("party").handlers.pointerover();
    env.corner.destroy();
    expect(env.zones.every((z) => z.destroyed)).toBe(true);
    expect(env.graphics.every((g) => g.destroyed)).toBe(true);
    expect(env.liveTexts()).toHaveLength(0);
  });
});

describe("HudCorner (FS-3EBCA R9: the Mailbox greyed outside the town)", () => {
  function greyed() {
    const press = vi.fn();
    return { ...setup([{ icon: "mail", greyed: true, press }]), mailPress: press };
  }

  it("should give the envelope no hand cursor", () => {
    const env = greyed();
    expect(env.zoneAt("mail").handCursor).toBe(false);
  });

  it("should name itself \"Mailbox · town only\" under the pointer", () => {
    const env = greyed();
    env.zoneAt("mail").handlers.pointerover();
    expect(env.liveTexts().map((t) => t.words)).toContain("Mailbox · town only");
  });

  it("should answer no press", () => {
    const env = greyed();
    env.zoneAt("mail").handlers.pointerdown();
    expect(env.mailPress).not.toHaveBeenCalled();
  });
});

// FS-J1672 (the owner, 2026-11-13: "把ui右下角的功能icon移除外匡"): the corner row's glyphs stand bare
// over the world, with no plate under them and nothing filled. I-J1672-1.
describe("HudCorner (FS-J1672 R1–R3, R7: bare glyphs)", () => {
  afterEach(() => viewport.set({ width: 1080, height: 720, renderScale: 1 }));

  const row = (): CornerIconSpec[] => [
    { icon: "menu" },
    { icon: "inventory" },
    { icon: "character" },
    { icon: "party" },
    { icon: "mail", greyed: true },
  ];

  it("should draw no plate and fill nothing under any icon, idle or under the pointer, on a stand-in with no texture (R1, R3)", () => {
    const env = setup(row());
    for (const icon of ICONS) {
      env.zoneAt(icon).handlers.pointerover();
      env.zoneAt(icon).handlers.pointerout();
    }
    env.zoneAt("party").handlers.pointerover();
    for (const g of env.graphics) {
      expect(g.calls.filter((m) => FILLS.includes(m))).toEqual([]);
    }
  });

  // FS-3EBCA § Change: The inventory icon is a bronze knockout rucksack, then FS-7TQN4 R1, R12 (the
  // whole row is knockout): each icon's silhouette is filled in its own texture and nowhere on the
  // row's graphics.
  it("should fill nothing on any icon's graphics where the row is knockout (R3; FS-7TQN4 R12)", () => {
    const env = setup(row(), "ok");
    for (const icon of ICONS) {
      env.zoneAt(icon).handlers.pointerover();
      env.zoneAt(icon).handlers.pointerout();
    }
    for (const g of env.graphics) expect(g.calls.filter((m) => FILLS.includes(m))).toEqual([]);
    const solids = env.textures.map((t) => t.log.find((e) => e.m === "draw")!.g!);
    expect(env.textures).toHaveLength(5);
    for (const g of solids) expect(g.calls.some((m) => FILLS.includes(m))).toBe(true);
    expect(new Set(solids).size).toBe(5);
  });

  it("should leave the greyed Mailbox as it was under the pointer (R2)", () => {
    const env = setup(row());
    const mail = env.graphics[4];
    const idleMail = [...mail.ops];
    env.zoneAt("mail").handlers.pointerover();
    expect(mail.ops).toEqual(idleMail);
  });
});

// FS-3EBCA § Change: The inventory icon is a bronze knockout rucksack, R1–R8. The silhouette's
// geometry is not pinned here: what is kept is the texture procedure and its lifecycle.
describe("HudCorner (FS-3EBCA § Change: The inventory icon is a bronze knockout rucksack, R1–R8)", () => {
  afterEach(() => viewport.set({ width: 1080, height: 720, renderScale: 1 }));

  const knockout = (icons: CornerIconSpec[] = [{ icon: "inventory" }]) => {
    const env = setup(icons, "ok");
    const inventory = env.graphics[icons.findIndex((i) => i.icon === "inventory")];
    return { ...env, inventory };
  };

  it.each([1, 1.5, 2])(
    "should make Inventory's texture, one of the field row's five (FS-7TQN4 R12), at render scale %s, with the icon's own graphics drawing nothing",
    (renderScale) => {
      viewport.set({ width: 1080, height: 720, renderScale });
      const env = knockout(FULL_ROW());
      expect(env.textures).toHaveLength(5);
      expect(env.inventory.ops).toEqual([]);
    },
  );

  it("should fill the silhouette, then erase its cuts, then render it once, and destroy what it drew with (R3, R4, R6)", () => {
    const env = knockout();
    const [t] = env.textures;
    expect(t.log.map(({ m }) => m)).toEqual(["draw", "erase", "render"]);
    // drawn off the display list, and gone once the texture is rendered
    expect(env.made).toHaveLength(2);
    expect(env.madeAdded).toEqual([false, false]);
    expect(env.made.every((g) => g.destroyed)).toBe(true);
  });

  it("should build no new texture on hover, and show its label (R3, R5)", () => {
    const env = knockout([{ icon: "inventory", press: vi.fn() }]);
    env.zoneAt("inventory").handlers.pointerover();
    expect(env.liveTexts().map((x) => x.words)).toEqual(["Inventory (I)"]);
    env.zoneAt("inventory").handlers.pointerout();
    expect(env.textures).toHaveLength(1);
    expect(env.textures[0].log).toHaveLength(3);
    expect(env.made).toHaveLength(2);
    expect(env.inventory.ops).toEqual([]);
  });

  it("should build no new texture on a relayout to 1280: a width change builds nothing (R2, R7)", () => {
    const env = knockout();
    viewport.set({ width: 1280, height: 720, renderScale: 1 });
    env.corner.relayout();
    expect(env.textures).toHaveLength(1);
    expect(env.textures[0].destroyed).toBe(false);
    expect(env.made).toHaveLength(2);
  });

  it("should build anew when the render scale goes from 1 to 2, destroying the old, and keep the label (R7)", () => {
    const env = knockout();
    env.zoneAt("inventory").handlers.pointerover();
    viewport.set({ width: 1080, height: 720, renderScale: 2 });
    expect(env.textures).toHaveLength(2);
    const [old, now] = env.textures;
    expect(old.destroyed).toBe(true);
    expect(now.log.map(({ m }) => m)).toEqual(["draw", "erase", "render"]);
    expect(env.made.every((g) => g.destroyed)).toBe(true);
    expect(env.liveTexts().map((x) => x.words)).toEqual(["Inventory (I)"]);
  });

  it("should take the texture down with the row and stop watching the view: a later render-scale change builds nothing (R8)", () => {
    const env = knockout();
    env.corner.destroy();
    expect(env.textures[0].destroyed).toBe(true);
    expect(() => viewport.set({ width: 1080, height: 720, renderScale: 2 })).not.toThrow();
    expect(env.textures).toHaveLength(1);
    expect(env.attempts.renderTexture).toBe(1);
  });
});

describe("HudCorner (FS-3EBCA § Change: The inventory icon is a bronze knockout rucksack, R9: the fallback in lines)", () => {
  afterEach(() => {
    viewport.set({ width: 1080, height: 720, renderScale: 1 });
    vi.restoreAllMocks();
  });

  const lines = (texture: "none" | "throws") => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const env = setup([{ icon: "inventory", press: vi.fn() }], texture);
    return { ...env, g: env.graphics[0], warn };
  };

  it.each(["none", "throws"] as const)("should stroke the rucksack in the row's lines alone, with no fill (texture: %s)", (texture) => {
    const { g, zoneAt, textures } = lines(texture);
    expect(textures).toEqual([]);
    expect(g.calls.filter((m) => FILLS.includes(m))).toEqual([]);
    const idle = g.ops.filter(({ m }) => m !== "lineStyle");
    zoneAt("inventory").handlers.pointerover();
    expect(g.ops.filter(({ m }) => m !== "lineStyle")).toEqual(idle);
  });

  it("should try the texture once where making it throws, say so, and keep the lines on a later render-scale change", () => {
    const { g, attempts, warn } = lines("throws");
    expect(attempts.renderTexture).toBe(1);
    expect(warn).toHaveBeenCalledTimes(1);
    viewport.set({ width: 1080, height: 720, renderScale: 2 });
    expect(attempts.renderTexture).toBe(1);
    expect(g.strokes.length).toBeGreaterThan(0);
    expect(g.calls.filter((m) => FILLS.includes(m))).toEqual([]);
  });
});

describe("HudCorner (FS-3EBCA § Change: The inventory icon is a bronze knockout rucksack, R11, R12: the rest stays)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // FS-7TQN4 (the whole row is knockout) replaces R11 here: the four are knockouts too where the
  // scene can make their textures, and today's line glyphs where it cannot (R15).
  it("should draw Menu, Character, Party and the greyed Mailbox the same, op for op, where no texture can be made or making one throws (FS-7TQN4 R15)", () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const plain = setup(FULL_ROW(), "none");
    const thrown = setup(FULL_ROW(), "throws");
    for (const i of [0, 2, 3, 4]) {
      expect(thrown.graphics[i].ops).toEqual(plain.graphics[i].ops);
      expect(thrown.graphics[i].ops.length).toBeGreaterThan(0);
    }
  });

  it.each(["none", "ok", "throws"] as const)(
    "should keep the Inventory zone, the bone hand over it, covers, press and label, and take everything down with destroy (texture: %s)",
    (texture) => {
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const press = vi.fn();
      const env = setup([{ icon: "inventory", press }], texture);
      const f = cornerIconFrame("inventory", viewport);
      const z = env.zoneAt("inventory");
      expect(z.handCursor).toBe(false);
      expect(env.corner.covers(f.x + 1, f.y + 1, "inventory")).toBe(true);
      expect(env.corner.covers(f.x + f.width - 1, f.y + f.height - 1, "inventory")).toBe(true);
      z.handlers.pointerdown();
      expect(press).toHaveBeenCalledTimes(1);
      z.handlers.pointerover();
      expect(env.liveTexts().map((t) => t.words)).toEqual(["Inventory (I)"]);
      env.corner.destroy();
      expect(env.graphics.every((g) => g.destroyed)).toBe(true);
      expect(env.zones.every((zz) => zz.destroyed)).toBe(true);
      expect(env.textures.every((t) => t.destroyed)).toBe(true);
      expect(env.liveTexts()).toHaveLength(0);
    },
  );
});

// FS-QHN87 (the owner, 2026-11-13: 「icon感覺有點空 不是指背包是所有icon」): richer glyphs in one sturdier
// line. I-QHN87-1.
describe("HudCorner (FS-QHN87 R1: one line width)", () => {
  it("should stroke every glyph of the row, the greyed Mailbox's and the Inventory's line fallback included, at GLYPH_LINE_W alone, idle and hovered", () => {
    const env = setup([
      { icon: "menu" },
      { icon: "inventory" },
      { icon: "character" },
      { icon: "party" },
      { icon: "mail", greyed: true },
    ]);
    const widths = () =>
      env.graphics.map((g) => new Set(g.ops.filter(({ m }) => m === "lineStyle").map(({ args }) => args[0])));
    for (const w of widths()) expect(w).toEqual(new Set([GLYPH_LINE_W]));
    for (const icon of ICONS) env.zoneAt(icon).handlers.pointerover();
    for (const w of widths()) expect(w).toEqual(new Set([GLYPH_LINE_W]));
  });
});

describe("HudCorner (FS-7TQN4 R1, R2, R12: every icon in its own texture)", () => {
  afterEach(() => viewport.set({ width: 1080, height: 720, renderScale: 1 }));

  it.each([1, 1.5, 2])(
    "should make four textures for a town row and five for a field row at render scale %s, each on its slot, the icons' graphics drawing nothing",
    (renderScale) => {
      viewport.set({ width: 1080, height: 720, renderScale });
      expect(setup(TOWN_ROW(), "ok").textures).toHaveLength(4);
      const env = setup(FULL_ROW(), "ok");
      expect(env.textures).toHaveLength(5);
      for (const icon of ICONS) textureOn(env, icon);
      for (const g of env.graphics) expect(g.ops).toEqual([]);
    },
  );

  it.each([1, 1.5, 2])(
    "should fill each white, then erase its cuts, then render, at render scale %s",
    (renderScale) => {
      viewport.set({ width: 1080, height: 720, renderScale });
      const env = setup(FULL_ROW(), "ok");
      for (const t of env.textures) expect(t.log.map(({ m }) => m)).toEqual(["draw", "erase", "render"]);
      expect(env.made).toHaveLength(10);
      expect(env.made.every((g) => g.destroyed)).toBe(true);
      expect(env.madeAdded.every((a) => a === false)).toBe(true);
    },
  );
});

describe("HudCorner (FS-7TQN4 R9, R10: bronze, lifted under the pointer; the greyed Mailbox never)", () => {
  it("should build nothing on hover and leave, for Menu, Inventory, Character and Party", () => {
    const env = setup(FULL_ROW(), "ok");
    for (const icon of ["menu", "inventory", "character", "party"] as const) {
      textureOn(env, icon);
      env.zoneAt(icon).handlers.pointerover();
      env.zoneAt(icon).handlers.pointerout();
    }
    expect(env.textures).toHaveLength(5);
    expect(env.made).toHaveLength(10);
    for (const t of env.textures) expect(t.log).toHaveLength(3);
    for (const g of env.graphics) expect(g.ops).toEqual([]);
  });

  it("should name the greyed Mailbox \"Mailbox · town only\" on hover, with no new texture", () => {
    const env = setup(FULL_ROW(), "ok");
    textureOn(env, "mail");
    env.zoneAt("mail").handlers.pointerover();
    expect(env.liveTexts().map((x) => x.words)).toEqual(["Mailbox · town only"]);
    env.zoneAt("mail").handlers.pointerout();
    expect(env.textures).toHaveLength(5);
  });
});

describe("HudCorner (FS-7TQN4 R11, R13, R14: relayout, a new render scale, destroy)", () => {
  afterEach(() => viewport.set({ width: 1080, height: 720, renderScale: 1 }));

  it("should keep every icon's texture on its slot after a relayout to 1280, building nothing", () => {
    const env = setup(FULL_ROW(), "ok");
    viewport.set({ width: 1280, height: 720, renderScale: 1 });
    env.corner.relayout();
    expect(env.textures).toHaveLength(5);
    for (const icon of ICONS) textureOn(env, icon);
    expect(env.made).toHaveLength(10);
  });

  it("should build each knockout anew when the render scale goes 1 → 2, destroying each old one, and build nothing on a width change alone", () => {
    const env = setup(FULL_ROW(), "ok");
    env.zoneAt("party").handlers.pointerover();
    viewport.set({ width: 1080, height: 720, renderScale: 2 });
    expect(env.textures).toHaveLength(10);
    expect(env.textures.slice(0, 5).every((t) => t.destroyed)).toBe(true);
    for (const icon of ICONS) {
      const t = textureOn(env, icon);
      expect(t.log.map(({ m }) => m)).toEqual(["draw", "erase", "render"]);
    }
    viewport.set({ width: 1280, height: 720, renderScale: 2 });
    expect(env.textures).toHaveLength(10);
  });

  it("should destroy every image and stop watching on destroy: a later render-scale change makes nothing and throws nothing", () => {
    const env = setup(FULL_ROW(), "ok");
    env.corner.destroy();
    expect(env.textures.every((t) => t.destroyed)).toBe(true);
    expect(() => viewport.set({ width: 1080, height: 720, renderScale: 2 })).not.toThrow();
    expect(env.attempts.renderTexture).toBe(5);
  });
});

describe("HudCorner (FS-7TQN4 R15, R18: the fallback, and the rest stays)", () => {
  afterEach(() => {
    viewport.set({ width: 1080, height: 720, renderScale: 1 });
    vi.restoreAllMocks();
  });

  it.each(["none", "throws"] as const)("should draw every icon in today's lines, no slot empty (texture: %s)", (texture) => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const env = setup(FULL_ROW(), texture);
    expect(env.textures).toEqual([]);
    for (const g of env.graphics) {
      expect(g.ops.length).toBeGreaterThan(0);
      expect(g.calls.filter((m) => FILLS.includes(m))).toEqual([]);
    }
  });

  it("should try once where making a texture throws, and keep the lines on a later render-scale change", () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const env = setup(FULL_ROW(), "throws");
    const before = env.graphics.map((g) => [...g.ops]);
    viewport.set({ width: 1080, height: 720, renderScale: 2 });
    expect(env.graphics.map((g) => g.ops)).toEqual(before);
    expect(env.attempts.renderTexture).toBe(5);
  });

  it.each(["none", "ok", "throws"] as const)(
    "should keep every zone, the bone hand over it, covers, press and label, and take everything down with destroy (texture: %s)",
    (texture) => {
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const env = setup(TOWN_ROW(), texture);
      const words = { menu: "Menu (Esc)", inventory: "Inventory (I)", character: "Character (C)", party: "Party (T)" };
      for (const icon of ["menu", "inventory", "character", "party"] as const) {
        const { f } = slotOf(icon);
        const z = env.zoneAt(icon);
        expect(z.handCursor).toBe(false);
        expect(env.corner.covers(f.x + 1, f.y + 1, icon)).toBe(true);
        z.handlers.pointerover();
        expect(env.liveTexts().map((t) => t.words)).toEqual([words[icon]]);
        z.handlers.pointerout();
      }
      env.corner.destroy();
      expect(env.textures.every((t) => t.destroyed)).toBe(true);
      expect(env.graphics.every((g) => g.destroyed)).toBe(true);
    },
  );
});

// FS-S8Z2Y (the owner, 2026-11-13: 「icon可以加一點浮凸的陰影或漸層嗎」, 「加上浮凸漸層」): every knockout of
// the row on a drop shadow. I-S8Z2Y-1.
describe("HudCorner (FS-S8Z2Y R1–R3: a drop shadow under every knockout)", () => {
  afterEach(() => viewport.set({ width: 1080, height: 720, renderScale: 1 }));

  it.each([1, 1.5, 2])("should lay a shadow under each of a town row's four and a field row's five at render scale %s, just under its knockout", (renderScale) => {
    viewport.set({ width: 1080, height: 720, renderScale });
    expect(setup(TOWN_ROW(), "ok").images).toHaveLength(4);
    const env = setup(FULL_ROW(), "ok");
    expect(env.images).toHaveLength(5);
    expect(env.textures).toHaveLength(5);
    for (const icon of ICONS) {
      const t = textureOn(env, icon);
      const shadow = SHADOW_OF(env, t);
      const order = env.order();
      expect(order.indexOf(shadow)).toBe(order.indexOf(t) - 1);
    }
  });

  it("should leave every shadow as it was on hover and leave, making nothing", () => {
    const env = setup(FULL_ROW(), "ok");
    const was = env.images.map((i) => ({ ...i, tints: [...i.tints!] }));
    for (const icon of ICONS) {
      env.zoneAt(icon).handlers.pointerover();
      env.zoneAt(icon).handlers.pointerout();
    }
    expect(env.images).toEqual(was);
  });

  it("should keep one shadow per knockout on a relayout to 1280, making none", () => {
    const env = setup(FULL_ROW(), "ok");
    viewport.set({ width: 1280, height: 720, renderScale: 1 });
    env.corner.relayout();
    expect(env.images).toHaveLength(5);
    for (const icon of ICONS) expect(SHADOW_OF(env, textureOn(env, icon)).destroyed).toBe(false);
  });

  it("should make a new shadow on each new texture when the render scale goes 1 → 2, destroying the old, and take them all down on destroy", () => {
    const env = setup(FULL_ROW(), "ok");
    viewport.set({ width: 1080, height: 720, renderScale: 2 });
    expect(env.images).toHaveLength(10);
    expect(env.images.slice(0, 5).every((i) => i.destroyed)).toBe(true);
    env.corner.destroy();
    expect(env.images.every((i) => i.destroyed)).toBe(true);
    viewport.set({ width: 1080, height: 720, renderScale: 1 });
    expect(env.images).toHaveLength(10);
  });

  it.each(["none", "throws"] as const)("should make no shadow for the line glyphs (texture: %s)", (texture) => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const env = setup(FULL_ROW(), texture);
    expect(env.images).toEqual([]);
    for (const g of env.graphics) expect(g.ops.length).toBeGreaterThan(0);
    vi.restoreAllMocks();
  });
});

describe("HudCorner's hover and refusal for the interface sounds (FS-WDM0X § Change: Menu, dialog and notice sounds, M5, M10)", () => {
  it("should tell an icon's hovered as the pointer comes onto it, once until it leaves", () => {
    const hovered = vi.fn();
    const env = setup([{ icon: "party", press: vi.fn(), hovered }]);

    env.zoneAt("party").handlers.pointerover();
    env.zoneAt("party").handlers.pointerover();
    env.zoneAt("party").handlers.pointerout();
    env.zoneAt("party").handlers.pointerover();

    expect(hovered).toHaveBeenCalledTimes(2);
  });

  it("should tell the greyed Mailbox's refused on a press, and never its hovered", () => {
    const hovered = vi.fn();
    const refused = vi.fn();
    const press = vi.fn();
    const env = setup([{ icon: "mail", greyed: true, press, hovered, refused }]);

    env.zoneAt("mail").handlers.pointerover();
    env.zoneAt("mail").handlers.pointerdown();

    expect(refused).toHaveBeenCalledTimes(1);
    expect(hovered).not.toHaveBeenCalled();
    expect(press).not.toHaveBeenCalled();
  });

  it("should tell no refused for a press on an icon that answers", () => {
    const refused = vi.fn();
    const press = vi.fn();
    const env = setup([{ icon: "menu", press, refused }]);

    env.zoneAt("menu").handlers.pointerdown();

    expect(press).toHaveBeenCalledTimes(1);
    expect(refused).not.toHaveBeenCalled();
  });
});

// FS-8RZ51 R32, R33, R40 (I-8RZ51-7): the sixth icon, the passive tree, a bronze knockout oak with its
// lines as the fallback, named with its key; its ember marker set on the standing row, no numeral
describe("HudCorner (FS-8RZ51 R32, R33: the Tree icon and its marker)", () => {
  afterEach(() => viewport.set({ width: 1080, height: 720, renderScale: 1 }));
  const treeRow = (): CornerIconSpec[] => [{ icon: "menu" }, { icon: "tree", press: () => {} }];
  const treeZone = (env: ReturnType<typeof setup>) => {
    const f = cornerIconFrame("tree", viewport);
    return env.zones.find((z) => !z.destroyed && z.x === f.x && z.y === f.y)!;
  };

  it("should name the Tree with its key under the pointer", () => {
    const env = setup(treeRow());
    const z = treeZone(env);
    z.handlers.pointerover();
    expect(env.liveTexts().map((t) => t.words)).toContain("Tree (P)");
  });

  it("should draw the Tree in lines where the scene makes no knockout, and as a knockout where it does", () => {
    const lines = setup(treeRow());
    expect(lines.graphics[1].calls).toContain("strokePath");
    const solid = setup(treeRow(), "ok");
    expect(solid.textures).toHaveLength(2);
  });

  it("should show the ember marker in lines while marked, and take it off at none", () => {
    const env = setup(treeRow());
    const tree = env.graphics[1];
    expect(tree.strokes).not.toContain(palette.ember);
    env.corner.mark(true);
    expect(tree.strokes).toContain(palette.ember);
    env.corner.mark(false);
    expect(tree.strokes).not.toContain(palette.ember);
  });

  it("should draw the marker through the knockout renderer, and take it down when unmarked", () => {
    const env = setup(treeRow(), "ok");
    env.corner.mark(true);
    const marker = env.textures[2];
    expect(marker).toBeDefined();
    env.corner.mark(false);
    expect(marker.destroyed).toBe(true);
  });

  it("should keep the marker through a relayout and take it down with the row", () => {
    const env = setup(treeRow());
    env.corner.mark(true);
    env.corner.relayout();
    expect(env.graphics[1].strokes).toContain(palette.ember);
    env.corner.destroy();
    expect(env.graphics.every((g) => g.destroyed)).toBe(true);
  });
});

// FS-X2CMM §G R36 (I-X2CMM-10): the class book's icon at the row's left end, a bronze knockout of a clasped
// book; greyed outside a run as the Mailbox is outside the town, its own picture greyed, never the envelope.
describe("HudCorner (FS-X2CMM R36: the Book icon)", () => {
  const bookZone = (env: ReturnType<typeof setup>) => {
    const f = cornerIconFrame("book", viewport);
    return env.zones.find((z) => !z.destroyed && z.x === f.x && z.y === f.y)!;
  };

  it("should be the clasped book as a knockout, greyed or not, and the greyed Mailbox still the envelope", () => {
    const f = cornerIconFrame("book", viewport);
    expect(cornerPicture({ icon: "book" }, f)).toBe(CLASPED_BOOK);
    expect(cornerPicture({ icon: "book", greyed: true }, f)).toBe(CLASPED_BOOK);
    const mail = cornerIconFrame("mail", viewport);
    expect(cornerPicture({ icon: "mail", greyed: true }, mail)).toEqual(envelopeKnockout(mail));
  });

  it("should press the Book in a run", () => {
    const press = vi.fn();
    const env = setup([{ icon: "book", press }]);
    bookZone(env).handlers.pointerdown();
    expect(press).toHaveBeenCalledOnce();
  });

  it("should name itself \"Book (K)\" where it stands and \"Book · shut in town\" greyed, which answers its refusal alone", () => {
    const live = setup([{ icon: "book", press: () => {} }]);
    bookZone(live).handlers.pointerover();
    expect(live.liveTexts().map((t) => t.words)).toContain("Book (K)");

    const press = vi.fn();
    const refused = vi.fn();
    const env = setup([{ icon: "book", greyed: true, press, refused }]);
    bookZone(env).handlers.pointerover();
    expect(env.liveTexts().map((t) => t.words)).toContain("Book · shut in town");
    bookZone(env).handlers.pointerdown();
    expect(press).not.toHaveBeenCalled();
    expect(refused).toHaveBeenCalledOnce();
  });
});
