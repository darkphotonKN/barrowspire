import { afterEach, describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";
import { viewport } from "@/render/viewport";
import { createMailboxStore, type MailboxApi } from "@/stores/mailboxStore";
import { palette } from "@/utils/canvasPalette";
import { envelopeFrame } from "./letterPanelLayout";
import { MailboxEnvelope, drawEnvelopeLines } from "./MailboxEnvelope";

// FS-J1672 R1, R7–R10 (the owner, 2026-11-13: "信箱icon中間的圈圈有點怪拿掉"): the town envelope stands
// bare, with no plate and no seal; the count of letters waiting rides an ember badge at its
// top-right corner. I-J1672-1. Drawn on a recording stand-in for the Phaser scene.

interface Op {
  m: string;
  args: number[];
}
interface FakeGraphics {
  ops: Op[];
  /** The fill colour, line width and line colour each op was drawn with. */
  styled: { m: string; args: number[]; fill?: [number, number]; line?: [number, number, number] }[];
  alpha: number;
  scale?: number;
  x?: number;
  y?: number;
  destroyed: boolean;
}
interface FakeText {
  words: string;
  x: number;
  y: number;
  origin?: number;
  style?: { fontSize?: string; fontStyle?: string; color?: string };
  width: number;
  destroyed: boolean;
}

/** A character's width in the fake text: wide enough that "99" must move left to stay in the rect. */
const CHAR_W = 8;

/** A render texture, as the knockout made it (FS-7TQN4 R12). */
interface FakeTexture {
  x: number;
  y: number;
  width: number;
  height: number;
  depth?: number;
  scrollFactor?: number;
  scale?: number;
  /** The top-left corner's tint, and all four corners' as `setTint` left them (one sets all four). */
  tint?: number;
  tints?: number[];
  alpha?: number;
  log: { m: "draw" | "erase" | "render"; g?: FakeGraphics }[];
  destroyed: boolean;
}
/** An image made with `add.image`: the envelope's shadow, on its texture's own texture (FS-S8Z2Y R1). */
interface FakeImage {
  x: number;
  y: number;
  of?: FakeTexture;
  depth?: number;
  scrollFactor?: number;
  scale?: number;
  tints?: number[];
  tintMode?: number;
  alpha?: number;
  destroyed: boolean;
}

/**
 * What the stand-in can make: `none` is the plain stand-in (no `make`, no `add.renderTexture`),
 * `ok` adds both, recording what they are given, and `throws` adds both with an
 * `add.renderTexture` that throws (FS-7TQN4 R15).
 */
type TextureMode = "none" | "ok" | "throws";

function fakeScene(charW = CHAR_W, texture: TextureMode = "none") {
  const graphics: FakeGraphics[] = [];
  const made: FakeGraphics[] = [];
  const textures: FakeTexture[] = [];
  const images: FakeImage[] = [];
  const textureOf = new Map<unknown, FakeTexture>();
  const attempts = { renderTexture: 0 };
  const recordOf = new Map<unknown, FakeGraphics>();
  /** The scene's display list, in drawing order: what `add` made, as Phaser's DisplayList keeps it. */
  const list: unknown[] = [];
  /** Each display-list object's record, to read the order by. */
  const objectOf = new Map<unknown, unknown>();
  const texts: FakeText[] = [];
  const zones: { x: number; y: number; handlers: Record<string, () => void> }[] = [];
  const tweens: Record<string, unknown>[] = [];
  const onList = (self: unknown, rec: unknown) => (list.push(self), objectOf.set(self, rec), self);
  const offList = (self: unknown) => list.includes(self) && list.splice(list.indexOf(self), 1);
  const newGraphics = (into: FakeGraphics[]) => {
    const rec: FakeGraphics = { ops: [], styled: [], alpha: 1, destroyed: false };
    into.push(rec);
    let fill: [number, number] | undefined;
    let line: [number, number, number] | undefined;
    const self: Record<string, unknown> = {};
    for (const m of [
      "fillRect",
      "fillRoundedRect",
      "strokeRoundedRect",
      "strokeRect",
      "lineBetween",
      "fillCircle",
      "strokeCircle",
      "beginPath",
      "moveTo",
      "lineTo",
      "arc",
      "closePath",
      "strokePath",
      "fillPath",
      "fillTriangle",
    ])
      self[m] = (...args: number[]) => (
        rec.ops.push({ m, args }), rec.styled.push({ m, args, fill, line }), self
      );
    self.fillStyle = (c: number, a = 1) => ((fill = [c, a]), rec.ops.push({ m: "fillStyle", args: [c, a] }), self);
    self.lineStyle = (w: number, c: number, a = 1) => (
      (line = [w, c, a]), rec.ops.push({ m: "lineStyle", args: [w, c, a] }), self
    );
    self.clear = () => ((rec.ops = []), (rec.styled = []), self);
    self.setScrollFactor = () => self;
    self.setDepth = () => self;
    self.setAlpha = (a: number) => ((rec.alpha = a), self);
    self.setScale = (sc: number) => ((rec.scale = sc), self);
    self.setPosition = (x: number, y: number) => ((rec.x = x), (rec.y = y), self);
    self.destroy = () => void ((rec.destroyed = true), offList(self));
    recordOf.set(self, rec);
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
      setScrollFactor: (sf: number) => ((t.scrollFactor = sf), self),
      setDepth: (d: number) => ((t.depth = d), self),
      setScale: (sc: number) => ((t.scale = sc), self),
      setPosition: (nx: number, ny: number) => ((t.x = nx), (t.y = ny), self),
      setTint: (...c: number[]) => ((t.tint = c[0]), (t.tints = c.length === 1 ? [c[0], c[0], c[0], c[0]] : c), self),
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
      setScrollFactor: (sf: number) => ((i.scrollFactor = sf), self),
      setDepth: (d: number) => ((i.depth = d), self),
      setScale: (sc: number) => ((i.scale = sc), self),
      setPosition: (nx: number, ny: number) => ((i.x = nx), (i.y = ny), self),
      setTint: (...c: number[]) => ((i.tints = c.length === 1 ? [c[0], c[0], c[0], c[0]] : c), self),
      setTintMode: (v: number) => ((i.tintMode = v), self),
      setAlpha: (a: number) => ((i.alpha = a), self),
      destroy: () => void ((i.destroyed = true), offList(self)),
    };
    return onList(self, i);
  };
  const add = {
    graphics: () => {
      const self = newGraphics(graphics);
      return onList(self, recordOf.get(self));
    },
    ...(texture === "none" ? {} : { renderTexture, image }),
    text: (x: number, y: number, words: string, style?: FakeText["style"]) => {
      const t: FakeText = { words, x, y, style, width: words.length * charW, destroyed: false };
      texts.push(t);
      const self: Record<string, unknown> = {
        width: t.width,
        setOrigin: (o: number) => ((t.origin = o), self),
        setScrollFactor: () => self,
        setDepth: () => self,
        setPosition: (nx: number, ny: number) => ((t.x = nx), (t.y = ny), self),
        destroy: () => void ((t.destroyed = true), offList(self)),
      };
      return onList(self, t);
    },
    zone: (x: number, y: number) => {
      const z = { x, y, handlers: {} as Record<string, () => void> };
      zones.push(z);
      const self: Record<string, unknown> = {
        setOrigin: () => self,
        setScrollFactor: () => self,
        setDepth: () => self,
        setInteractive: () => self,
        setPosition: (nx: number, ny: number) => ((z.x = nx), (z.y = ny), self),
        on: (event: string, fn: () => void) => ((z.handlers[event] = fn), self),
        destroy: () => undefined,
      };
      return self;
    },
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
  const make = { graphics: () => newGraphics(made) };
  const scene = {
    add,
    ...(texture === "none" ? {} : { make, children }),
    tweens: { add: (config: Record<string, unknown>) => (tweens.push(config), { stop: () => undefined }) },
  } as unknown as Phaser.Scene;
  /** The drawing order of display-list objects, by their records. */
  const order = () => list.map((o) => objectOf.get(o));
  return { scene, graphics, made, textures, images, attempts, texts, zones, tweens, order };
}

function setup(charW?: number, texture: TextureMode = "none") {
  const api = {
    summary: vi.fn(async () => ({ unreadCount: 0, unclaimedCount: 0, waitingCount: 0 })),
    letters: vi.fn(async () => []),
    markRead: vi.fn(async () => undefined),
    claim: vi.fn(async (letterId: string) => ({ letterId, claimState: "claimed" as const, itemIds: [], gold: 0 })),
    delete: vi.fn(async () => undefined),
  } satisfies MailboxApi;
  const store = createMailboxStore({ api, storage: () => null, memberId: () => "me" });
  const stage = fakeScene(charW, texture);
  const envelope = new MailboxEnvelope(stage.scene, { store, blocked: () => false });
  const waiting = (waitingCount: number) =>
    store.setState({ summary: { unreadCount: waitingCount, unclaimedCount: 0, waitingCount } });
  const live = () => stage.texts.filter((t) => !t.destroyed);
  /** The torch glow: the graphics whose fills are all the torch's. */
  const glow = () =>
    stage.graphics.find((g) => g.styled.length > 0 && g.styled.every((s) => s.fill?.[0] === palette.torch))!;
  const drawn = () => stage.graphics.filter((g) => g !== glow());
  /** The badge's ember ground, if one is drawn. */
  const badge = () =>
    drawn()
      .flatMap((g) => g.styled)
      .filter((s) => s.m === "fillRoundedRect" && s.fill?.[0] === palette.ember);
  /** The badge's graphics: the one its ember ground is drawn on. */
  const badgeGraphics = () => drawn().find((g) => g.styled.some((s) => s.fill?.[0] === palette.ember));
  /** The badge's rim: its outlines in the rim's bright line, and the box round their points. */
  const rim = () => {
    const ops = (badgeGraphics()?.styled ?? []).filter((s) => s.line?.[1] === palette.interactableBright);
    const paths = outlines(ops);
    const all = paths.flat();
    const xs = all.map((p) => p.x);
    const ys = all.map((p) => p.y);
    const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
    return { ops, paths, box, lines: new Set(ops.map((s) => JSON.stringify(s.line))) };
  };
  return { ...stage, store, envelope, waiting, live, glow, drawn, badge, badgeGraphics, rim };
}

type Pt = { x: number; y: number };


/**
 * The outlines a graphics' stroked paths make, point by point, as Phaser 4.2.1's
 * GraphicsWebGLRenderer builds them before its DrawLine strokes each segment between two points
 * (Commands.ARC: an arc opening a path starts it at the arc's start, and one after it adds its start
 * too, joining the last point; LINE_TO adds a point; CLOSE_PATH adds the first point again;
 * strokeCircle is an arc from 0 to TAU, and strokeRoundedRect the commands Graphics.js gives it).
 * Unlike the renderer, no repeated point is dropped, so a segment of no length shows as two equal
 * points in a row.
 */
function outlines(ops: { m: string; args: number[] }[]): Pt[][] {
  const stroked: Pt[][] = [];
  let open: Pt[][] = [];
  let last: Pt[] | null = null;
  const arc = (x: number, y: number, r: number, start: number, end: number, anticlockwise = false) => {
    let sweep = end - start;
    if (anticlockwise) sweep = sweep < -2 * Math.PI ? -2 * Math.PI : sweep > 0 ? -2 * Math.PI + (sweep % (2 * Math.PI)) : sweep;
    else sweep = sweep > 2 * Math.PI ? 2 * Math.PI : sweep < 0 ? 2 * Math.PI + (sweep % (2 * Math.PI)) : sweep;
    const at = (a: number) => ({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r });
    let iteration = 0;
    if (last === null) {
      last = [at(start)];
      open.push(last);
      iteration += 0.01;
    }
    for (; iteration < 1; iteration += 0.01) last.push(at(sweep * iteration + start));
    last.push(at(sweep + start));
  };
  const roundedRect = ([x, y, w, h, radius = 20]: number[]) => {
    const r = Math.min(radius, Math.min(w, h) / 2);
    const q = Math.PI / 2;
    return [
      { m: "beginPath", args: [] },
      { m: "moveTo", args: [x + r, y] },
      { m: "lineTo", args: [x + w - r, y] },
      { m: "moveTo", args: [x + w - r, y] },
      { m: "arc", args: [x + w - r, y + r, r, -q, 0] },
      { m: "lineTo", args: [x + w, y + h - r] },
      { m: "moveTo", args: [x + w, y + h - r] },
      { m: "arc", args: [x + w - r, y + h - r, r, 0, q] },
      { m: "lineTo", args: [x + r, y + h] },
      { m: "moveTo", args: [x + r, y + h] },
      { m: "arc", args: [x + r, y + h - r, r, q, Math.PI] },
      { m: "lineTo", args: [x, y + r] },
      { m: "moveTo", args: [x, y + r] },
      { m: "arc", args: [x + r, y + r, r, -Math.PI, -q] },
      { m: "strokePath", args: [] },
    ];
  };
  for (const { m, args } of ops.flatMap((o) => (o.m === "strokeRoundedRect" ? roundedRect(o.args) : [o]))) {
    if (m === "beginPath") (open = []), (last = null);
    else if (m === "moveTo") open.push((last = [{ x: args[0], y: args[1] }]));
    else if (m === "lineTo") {
      if (last) last.push({ x: args[0], y: args[1] });
      else open.push((last = [{ x: args[0], y: args[1] }]));
    } else if (m === "arc") arc(args[0], args[1], args[2], args[3], args[4], Boolean(args[5]));
    else if (m === "closePath") last?.push(last[0]);
    else if (m === "strokePath") stroked.push(...open);
    else if (m === "strokeCircle") {
      open = [];
      last = null;
      arc(args[0], args[1], args[2], 0, 2 * Math.PI);
      stroked.push(...open);
    }
  }
  return stroked;
}

const SEAL_PARTS = ["fillCircle", "strokeCircle"];

describe("MailboxEnvelope (FS-J1672 R1, R7: bare, with no seal)", () => {
  it.each([0, 3])("should draw no plate and no seal with %s waiting: only its lines, and the badge", (n) => {
    const env = setup();
    env.waiting(n);
    const ops = env.drawn().flatMap((g) => g.styled);
    expect(ops.filter((s) => SEAL_PARTS.includes(s.m))).toEqual([]);
    // no ground but the badge's: the plate's grounds were umber and charcoal rounded rects
    expect(ops.filter((s) => s.m.startsWith("fill") && s.fill?.[0] !== palette.ember)).toEqual([]);
    // no brass rule: every line is the envelope's amber or the badge's rim
    const lines = new Set(ops.filter((s) => s.line).map((s) => s.line![1]));
    for (const colour of lines) expect([palette.interactable, palette.interactableBright]).toContain(colour);
  });

});

describe("MailboxEnvelope (FS-J1672 R8, R9: the count badge)", () => {
  afterEach(() => viewport.set({ width: 1080, height: 720, renderScale: 1 }));

  const centreOf = ([x, y, w, h]: number[]) => ({ x: x + w / 2, y: y + h / 2 });

  it("should show no badge and no count while nothing waits", () => {
    const env = setup();
    expect(env.badge()).toEqual([]);
    expect(env.live()).toEqual([]);
  });

  it("should read 99 for more, and move left just far enough to keep the badge, rim included, in the rect", () => {
    const env = setup();
    env.waiting(120);
    const [count] = env.live();
    expect(count.words).toBe("99");
    // the ember ground's box, and the rim's widened by half its 1 px line
    const [rx, ry, rw, rh] = env.rim().box;
    const parts = [...env.badge().map((s) => s.args), [rx - 0.5, ry - 0.5, rw + 1, rh + 1]];
    const right = Math.max(...parts.map(([x, , w]) => x + w));
    for (const [x, y, w, h] of parts) {
      expect(x).toBeGreaterThanOrEqual(786);
      expect(y).toBeGreaterThanOrEqual(658);
      expect(x + w).toBeLessThanOrEqual(786 + 54);
      expect(y + h).toBeLessThanOrEqual(658 + 46);
    }
    // just far enough: its right edge on the rect's
    expect(right).toBe(786 + 54);
    expect(count.x).toBe(centreOf(env.badge()[0].args).x);
  });

  it("should follow a lowered count at once, and go at 0", () => {
    const env = setup();
    env.waiting(3);
    env.waiting(1);
    expect(env.live().map((t) => t.words)).toEqual(["1"]);
    expect(env.badge()).toHaveLength(1);
    env.waiting(0);
    expect(env.live()).toEqual([]);
    expect(env.badge()).toEqual([]);
  });
});

describe("MailboxEnvelope (FS-J1672 R9: the badge's rim strokes no line of no length)", () => {
  // The rim's radius is half its 11 px height, and with one digit half its width too: Phaser
  // 4.2.1's strokeRoundedRect then puts lines of no length in its path, and DrawLine divides by a
  // segment's length. A circle or a pill of two arcs has none.
  const segments = (paths: Pt[][]) =>
    paths.flatMap((p) => p.slice(1).map((b, i) => Math.hypot(b.x - p[i].x, b.y - p[i].y)));

  it.each([
    ["one digit, as square as the badge goes", 6, 3],
    ["one wide digit", CHAR_W, 3],
    ["two digits", CHAR_W, 42],
  ])("should stroke the rim for %s with every segment of some length", (_, charW, n) => {
    const env = setup(charW);
    env.waiting(n);
    const rim = env.rim();
    expect(Math.min(...segments(rim.paths))).toBeGreaterThan(1e-6);
    // one unbroken outline
    expect(rim.paths).toHaveLength(1);
  });
});

describe("MailboxEnvelope (FS-QHN87 round 1: back to the plain envelope, in the row's line)", () => {
  // The owner, 2026-11-13: 「信箱有點怪 還是回到上一版好了」. The lines as at f779a9b0, at GLYPH_LINE_W,
  // the flap one path so its point is joined (R2).
  it("should draw its lines with only the stroke methods the letter panel's stand-in knows (R11)", () => {
    const called = new Set<string>();
    const g: object = new Proxy({}, { get: (_, m: string) => () => (called.add(m), g) });
    drawEnvelopeLines(g as never, envelopeFrame(viewport), palette.interactable, 0.85);
    const allowed = ["lineStyle", "strokeRoundedRect", "strokeRect", "lineBetween", "beginPath", "moveTo", "lineTo", "arc", "closePath", "strokePath"];
    for (const m of called) expect(allowed).toContain(m);
  });
});

describe("MailboxEnvelope (FS-7TQN4 R8: the badge over the knockout, the glow under it)", () => {
  afterEach(() => viewport.set({ width: 1080, height: 720, renderScale: 1 }));

  /** Whether the live image stands over the glow and under the badge's graphics and its count. */
  const ordered = (env: ReturnType<typeof setup>) => {
    const order = env.order();
    const image = env.textures.find((t) => !t.destroyed)!;
    const at = order.indexOf(image);
    expect(at).toBeGreaterThan(order.indexOf(env.glow()));
    expect(at).toBeLessThan(order.indexOf(env.badgeGraphics() ?? env.graphics[2]));
    for (const t of env.live()) expect(at).toBeLessThan(order.indexOf(t));
  };

  it("should stand the image between the glow and the badge after building, with letters waiting", () => {
    const env = setup(undefined, "ok");
    env.waiting(3);
    ordered(env);
  });

  it("should stand it there after the count goes from 0 to 3", () => {
    const env = setup(undefined, "ok");
    env.waiting(0);
    ordered(env);
    env.waiting(3);
    expect(env.live().map((t) => t.words)).toEqual(["3"]);
    ordered(env);
  });

  it("should stand it there after a rebuild at a new render scale, with no scene relayout", () => {
    const env = setup(undefined, "ok");
    env.waiting(3);
    viewport.set({ width: 1080, height: 720, renderScale: 2 });
    expect(env.textures).toHaveLength(2);
    ordered(env);
  });
});

describe("MailboxEnvelope (FS-7TQN4 R11, R13, R14: relayout, a new render scale, destroy)", () => {
  afterEach(() => viewport.set({ width: 1080, height: 720, renderScale: 1 }));

  it("should build anew when the render scale goes 1 → 2, destroying the old, and build nothing on a width change alone", () => {
    const env = setup(undefined, "ok");
    viewport.set({ width: 1080, height: 720, renderScale: 2 });
    expect(env.textures).toHaveLength(2);
    const [old] = env.textures;
    expect(old.destroyed).toBe(true);
    viewport.set({ width: 1280, height: 720, renderScale: 2 });
    expect(env.textures).toHaveLength(2);
  });

  it("should destroy its image and stop watching on destroy: a later render-scale change makes nothing and throws nothing", () => {
    const env = setup(undefined, "ok");
    env.envelope.destroy();
    expect(env.textures[0].destroyed).toBe(true);
    expect(() => viewport.set({ width: 1080, height: 720, renderScale: 2 })).not.toThrow();
    expect(env.attempts.renderTexture).toBe(1);
  });
});

describe("MailboxEnvelope (FS-7TQN4 R15, R16: the fallback)", () => {
  afterEach(() => {
    viewport.set({ width: 1080, height: 720, renderScale: 1 });
    vi.restoreAllMocks();
  });

  it("should draw today's lines where making the texture throws, op for op as with no texture, and keep them on a later render-scale change", () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const plain = setup();
    const thrown = setup(undefined, "throws");
    expect(thrown.textures).toEqual([]);
    const body = (env: ReturnType<typeof setup>) => env.graphics[1];
    expect(body(thrown).ops.length).toBeGreaterThan(0);
    expect(body(thrown).ops).toEqual(body(plain).ops);
    thrown.zones[0].handlers.pointerover();
    plain.zones[0].handlers.pointerover();
    expect(body(thrown).ops).toEqual(body(plain).ops);
    viewport.set({ width: 1080, height: 720, renderScale: 2 });
    expect(thrown.attempts.renderTexture).toBe(1);
    expect(body(thrown).ops).toEqual(body(plain).ops);
  });

  it.each(["none", "ok", "throws"] as const)("should keep the zone, the label and the press toggle (texture: %s)", (texture) => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const env = setup(undefined, texture);
    const f = envelopeFrame(viewport);
    expect(env.zones[0]).toMatchObject({ x: f.x, y: f.y });
    env.zones[0].handlers.pointerover();
    expect(env.live().map((t) => t.words)).toEqual(["Mailbox"]);
    env.zones[0].handlers.pointerdown();
    expect(env.store.getState().panelOpen).toBe(true);
    env.zones[0].handlers.pointerdown();
    expect(env.store.getState().panelOpen).toBe(false);
  });
});

// FS-S8Z2Y (the owner, 2026-11-13: 「icon可以加一點浮凸的陰影或漸層嗎」, 「加上浮凸漸層」): the town envelope
// on its drop shadow, lit from above, the badge over both and the glow under both. I-S8Z2Y-1.

describe("MailboxEnvelope (FS-S8Z2Y R1–R3, R8: the shadow, between the glow and the envelope)", () => {
  afterEach(() => viewport.set({ width: 1080, height: 720, renderScale: 1 }));
  it.each(["none", "throws"] as const)("should lay no shadow under the line envelope (texture: %s)", (texture) => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const env = setup(undefined, texture);
    expect(env.images).toEqual([]);
    vi.restoreAllMocks();
  });
});

describe("MailboxEnvelope's sounds (FS-WDM0X § Change: Menu, dialog and notice sounds, M5, M10, M16)", () => {
  /** The envelope with a recording play, refused while `blocked` says so. */
  function heardEnvelope() {
    const api = {
      summary: vi.fn(async () => ({ unreadCount: 0, unclaimedCount: 0, waitingCount: 0 })),
      letters: vi.fn(async () => []),
      markRead: vi.fn(async () => undefined),
      claim: vi.fn(async (letterId: string) => ({ letterId, claimState: "claimed" as const, itemIds: [], gold: 0 })),
      delete: vi.fn(async () => undefined),
    } satisfies MailboxApi;
    const store = createMailboxStore({ api, storage: () => null, memberId: () => "me" });
    const stage = fakeScene();
    const heard: string[] = [];
    const state = { blocked: false };
    new MailboxEnvelope(stage.scene, { store, blocked: () => state.blocked, play: (effect) => void heard.push(effect) });
    return { store, zone: stage.zones[0], heard, state };
  }

  it("should play menu_hover as the pointer comes onto it", () => {
    const t = heardEnvelope();

    t.zone.handlers.pointerover();
    t.zone.handlers.pointerout();
    t.zone.handlers.pointerover();

    expect(t.heard).toEqual(["menu_hover", "menu_hover"]);
  });

  it("should play menu_error for a press while a dialogue holds the screen, and nothing of its own for a press that opens", () => {
    const t = heardEnvelope();
    t.state.blocked = true;
    t.zone.handlers.pointerdown();
    expect(t.store.getState().panelOpen).toBe(false);
    expect(t.heard).toEqual(["menu_error"]);

    t.state.blocked = false;
    t.zone.handlers.pointerdown();
    expect(t.store.getState().panelOpen).toBe(true);
    expect(t.heard).toEqual(["menu_error"]);
  });

  it("should play notify as it glows for a newer letter", () => {
    const t = heardEnvelope();

    t.store.setState({ pulses: 1 });

    expect(t.heard).toEqual(["notify"]);
  });
});
