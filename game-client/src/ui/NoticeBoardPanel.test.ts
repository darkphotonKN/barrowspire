import { describe, expect, it, vi } from "vitest";
import { viewport } from "@/render/viewport";
import { palette, toCss } from "@/utils/canvasPalette";
import { NOTICE_BOARD_DEPTH, NoticeBoardPanel, drawNotice } from "./NoticeBoardPanel";
import { noticeBoardFrame, paperIn } from "./noticeBoardLayout";
import { RARITY_WORD, type Notice, type NoticeBoardView, type NoticeRarity, type NoticeState } from "./noticeBoardModel";
import type { NoticeBoardWiring } from "./uiSceneNoticeBoard";

// FS-S7HGK §Change: The notice board window W6–W13, W18 (I-S7HGK-19): the window on a recording stand-in for the
// UI scene, and each notice's drawing over a recording Graphics: its pin head, wax seal, border and name in its
// rarity's colour and the paper never; its Taken, ready and Done looks; the tabs, countdown, pages and ×.

interface Call {
  m: string;
  args: number[];
  fill?: number;
  line?: number;
}

interface Made {
  kind: "text" | "graphics" | "zone" | "container";
  words?: string;
  style?: { color?: string; stroke?: string; fontSize?: string };
  x: number;
  y: number;
  depth?: number;
  alpha?: number;
  angle?: number;
  interactive?: boolean;
  children: Made[];
  calls: Call[];
  destroyed: boolean;
}

/** Each text's measure: 7 px a letter at 14 px, scaled with its size; one line 14 px tall. */
const LINE = 14;

function stage() {
  const made: Made[] = [];
  const recOf = new Map<unknown, Made>();
  const chain = (rec: Made, extra: Record<string, unknown> = {}) => {
    let fill: number | undefined;
    let line: number | undefined;
    const self: Record<string, unknown> = new Proxy(extra, {
      get: (t, prop: string) => {
        if (prop in t) return t[prop];
        if (prop === "x") return rec.x;
        if (prop === "y") return rec.y;
        if (prop === "setDepth") return (d: number) => ((rec.depth = d), self);
        if (prop === "setAlpha") return (a: number) => ((rec.alpha = a), self);
        if (prop === "setAngle") return (a: number) => ((rec.angle = a), self);
        if (prop === "setInteractive") return () => ((rec.interactive = true), self);
        if (prop === "setColor") return (c: string) => ((rec.style = { ...rec.style, color: c }), self);
        if (prop === "setFontSize")
          return (px: number) => {
            rec.style = { ...rec.style, fontSize: `${px}px` };
            t.width = (rec.words ?? "").length * px * 0.5;
            return self;
          };
        if (prop === "setText")
          return (w: string) => {
            rec.words = w;
            t.width = w.length * parseFloat(rec.style?.fontSize ?? "14") * 0.5;
            return self;
          };
        if (prop === "destroy") {
          // a container takes its children down with it, all the way down, as Phaser's does
          const down = (m: Made): void => ((m.destroyed = true), m.children.forEach(down));
          return () => down(rec);
        }
        if (prop === "clear") return () => ((rec.calls = []), self);
        if (prop === "fillStyle") return (c: number) => ((fill = c), self);
        if (prop === "lineStyle") return (_w: number, c: number) => ((line = c), self);
        if (/^(fill|stroke)[A-Z]|^lineBetween$/.test(prop))
          return (...args: number[]) => (rec.calls.push({ m: prop, args, fill, line }), self);
        return () => self;
      },
    });
    recOf.set(self, rec);
    made.push(rec);
    return self;
  };
  const base = () => ({ x: 0, y: 0, children: [], calls: [], destroyed: false });
  const scene = {
    add: {
      graphics: () => chain({ kind: "graphics", ...base() }),
      text: (x: number, y: number, words: string, style: Made["style"] = {}) =>
        chain(
          { kind: "text", words, style, ...base(), x, y },
          { width: words.length * parseFloat(style.fontSize ?? "14") * 0.5, height: words.split("\n").length * LINE },
        ),
      zone: () => chain({ kind: "zone", ...base() }),
      container: (x: number, y: number, children: unknown[] = []) =>
        chain({ kind: "container", ...base(), x, y, children: children.map((c) => recOf.get(c)!).filter(Boolean) }),
    },
  };
  const live = () => made.filter((m) => !m.destroyed);
  const texts = () => live().filter((m) => m.kind === "text");
  const text = (words: string) => texts().find((m) => m.words === words);
  const calls = (rec: Made): Call[] => [...rec.calls, ...rec.children.flatMap(calls)];
  return { scene, made, live, texts, text, calls };
}

const notice = (over: Partial<Notice> = {}): Notice => ({
  id: "board_the_cottars_wolves",
  name: "The Cottar's Wolves",
  summary: "Kill five wolves in the Gentle Meadows.",
  rarity: "uncommon",
  state: "available",
  tilt: 2,
  paper: "fresh",
  ...over,
});

const RARITIES: NoticeRarity[] = ["common", "uncommon", "rare", "epic", "legendary"];
const RARITY_COLOURS = new Set<number>(Object.values(palette.rarity));
const SIZE = { width: 160, height: 176 };

function drawn(over: Partial<Notice> = {}, chosen = false) {
  const s = stage();
  const n = notice(over);
  const piece = drawNotice(s.scene as never, { x: 100, y: 100 }, SIZE, n, chosen);
  const container = s.live().find((m) => m.kind === "container" && m.x === 100)!;
  return { ...s, piece, container, all: s.calls(container) };
}

describe("a notice's drawing (FS-S7HGK W7, W8)", () => {
  it.each(RARITIES)("should draw a %s notice's pin head, wax seal, border and name in its rarity's colour", (rarity) => {
    const { all, text } = drawn({ rarity });
    const colour = palette.rarity[rarity];
    // the pin head and the seal: filled circles in the rarity's colour
    expect(all.filter((c) => c.m === "fillCircle" && c.fill === colour).length).toBeGreaterThanOrEqual(2);
    // the border: a rect stroked in it
    expect(all.some((c) => c.m === "strokeRect" && c.line === colour)).toBe(true);
    // the name in it, with a dark ink stroke
    const name = text("The Cottar's Wolves")!;
    expect(name.style?.color).toBe(toCss(colour));
    expect(name.style?.stroke).toBe(toCss(palette.noticeBoard.ink));
  });

  it.each(RARITIES)("should never fill the paper of a %s notice with a rarity colour", (rarity) => {
    for (const paper of ["fresh", "yellowed"] as const) {
      const { all } = drawn({ rarity, paper });
      const areas = all.filter((c) => ["fillRect", "fillRoundedRect", "fillTriangle", "fillPoints"].includes(c.m));
      expect(areas.length).toBeGreaterThan(0);
      expect(areas.filter((c) => RARITY_COLOURS.has(c.fill!))).toEqual([]);
    }
  });

  it("should lay the paper fresh or yellowed, as the notice says", () => {
    const paperFill = (paper: Notice["paper"]) =>
      drawn({ paper }).all.find((c) => c.m === "fillRect" && c.args[2] === SIZE.width && c.args[0] === -SIZE.width / 2)?.fill;
    expect(paperFill("fresh")).toBe(palette.noticeBoard.paperFresh);
    expect(paperFill("yellowed")).toBe(palette.noticeBoard.paperYellowed);
  });

  it("should write the summary under the name in ink, wrapped within the paper", () => {
    const { text } = drawn();
    const summary = text("Kill five wolves in the Gentle Meadows.")!;
    expect(summary.style?.color).toBe(toCss(palette.noticeBoard.ink));
    expect(summary.y).toBeGreaterThan(text("The Cottar's Wolves")!.y);
    expect((summary.style as { wordWrap?: { width: number } }).wordWrap?.width).toBeLessThan(SIZE.width);
  });

  it("should tilt the notice by its tilt, about the paper's middle", () => {
    expect(drawn({ tilt: -2.4 }).container.angle).toBe(-2.4);
  });

  it("should fit a long name to the paper: smaller type first, then cut", () => {
    const long = "The Very Long and Winding Commission of the Bellringer's Second Cousin";
    const { texts } = drawn({ name: long });
    const name = texts().find((m) => m.style?.stroke)!;
    expect(parseFloat(name.style!.fontSize!)).toBe(11);
    expect(name.words!.endsWith("…")).toBe(true);
    expect(name.words!.length * 11 * 0.5).toBeLessThanOrEqual(SIZE.width - 24);
  });
});

describe("a notice's state (FS-S7HGK W11)", () => {
  const states: NoticeState[] = ["available", "taken", "ready", "done"];

  it("should stamp a taken notice Taken in the stamps' ink, and nothing else", () => {
    const { text, container } = drawn({ state: "taken" });
    expect(text("TAKEN")?.style?.color).toBe(toCss(palette.noticeBoard.stamp));
    expect(text("DONE")).toBeUndefined();
    expect(text("?")).toBeUndefined();
    expect(container.alpha).toBeUndefined();
  });

  it("should glow round a ready notice and mark it ? in the quest marks' colour, never a rarity colour", () => {
    const { text, all } = drawn({ state: "ready", rarity: "rare" });
    expect(text("?")?.style?.color).toBe(toCss(palette.markerFunction));
    const glow = all.filter((c) => c.m === "strokeRect" && c.line === palette.markerFunction);
    expect(glow.length).toBeGreaterThanOrEqual(2);
    // the glow stands outside the paper
    for (const c of glow) expect(c.args[2]).toBeGreaterThan(SIZE.width);
    expect(RARITY_COLOURS.has(palette.markerFunction)).toBe(false);
  });

  it("should fade a done notice and stamp it Done", () => {
    const { text, container } = drawn({ state: "done" });
    expect(text("DONE")?.style?.color).toBe(toCss(palette.noticeBoard.stamp));
    expect(container.alpha).toBe(0.5);
  });

  it("should draw an available notice plain", () => {
    const { text, container, all } = drawn({ state: "available" });
    expect(["TAKEN", "DONE", "?"].map((w) => text(w))).toEqual([undefined, undefined, undefined]);
    expect(all.some((c) => c.line === palette.markerFunction)).toBe(false);
    expect(container.alpha).toBeUndefined();
  });

  it("should give each state its own look", () => {
    const looks = states.map((state) => {
      const { texts, container } = drawn({ state });
      return JSON.stringify([texts().map((t) => t.words), container.alpha]);
    });
    expect(new Set(looks).size).toBe(states.length);
  });

  it("should light a chosen notice with a brass frame, and one under the pointer faintly", () => {
    const lit = (chosen: boolean) => drawn({}, chosen).all.filter((c) => c.m === "strokeRect" && c.line === palette.frameBright);
    expect(lit(true)).toHaveLength(1);
    expect(lit(false)).toHaveLength(0);
    const { piece, container, calls } = drawn();
    piece.hover(true);
    expect(calls(container).filter((c) => c.line === palette.frameBright)).toHaveLength(1);
    piece.hover(false);
    expect(calls(container).filter((c) => c.line === palette.frameBright)).toHaveLength(0);
  });
});

describe("the notice board window (FS-S7HGK W6, W9, W10, W12, W13, W18)", () => {
  const notices = (n: number): Notice[] =>
    Array.from({ length: n }, (_, i) => notice({ id: `q${i}`, name: `Notice ${i}`, rarity: RARITIES[i % 5] }));
  const view = (over: Partial<NoticeBoardView> = {}): NoticeBoardView => ({
    tab: "daily",
    tabs: [
      { tab: "daily", label: "Daily", mark: "?", chosen: true },
      { tab: "weekly", label: "Weekly", mark: "!", chosen: false },
    ],
    countdown: "New notices in 3h 12m",
    notices: notices(4),
    empty: null,
    chosen: "q0",
    ...over,
  });

  function opened(v: NoticeBoardView = view()) {
    const s = stage();
    const wiring: NoticeBoardWiring = { dismiss: vi.fn(), tab: vi.fn(), choose: vi.fn(), paged: vi.fn(), hovered: vi.fn() };
    const panel = new NoticeBoardPanel(s.scene as never, wiring);
    panel.show(v);
    panel.open();
    const frame = noticeBoardFrame(viewport);
    const centre = (r: { x: number; y: number; width: number; height: number }) => [r.x + r.width / 2, r.y + r.height / 2] as const;
    return { ...s, panel, wiring, frame, centre };
  }

  it("should stand titled Notice Board over its own ground in the windows' band, with its ×", () => {
    const { text, live, panel } = opened();
    expect(text("NOTICE BOARD")).toBeDefined();
    expect(text("×")).toBeDefined();
    const ground = live().find((m) => m.kind === "zone")!;
    expect(ground.depth).toBe(NOTICE_BOARD_DEPTH);
    expect(ground.interactive).toBe(true);
    expect(NOTICE_BOARD_DEPTH).toBeGreaterThan(1400);
    expect(NOTICE_BOARD_DEPTH).toBeLessThan(1600);
    expect(panel.isOpen()).toBe(true);
  });

  it("should draw the tabs with their marks and the countdown beside them", () => {
    const { text, frame } = opened();
    expect(text("DAILY")?.style?.color).toBe(toCss(palette.frameBright));
    expect(text("WEEKLY")?.style?.color).toBe(toCss(palette.hudFaint));
    expect(text("?")?.style?.color).toBe(toCss(palette.markerFunction));
    expect(text("!")?.style?.color).toBe(toCss(palette.markerFunction));
    const countdown = text("New notices in 3h 12m")!;
    expect(countdown.y).toBe(frame.countdown.y);
    expect(opened(view({ countdown: null })).text("New notices in 3h 12m")).toBeUndefined();
  });

  it("should pin the shown tab's notices in order on the board's cells", () => {
    const { live, frame } = opened();
    const pinned = live().filter((m) => m.kind === "container" && m.children.some((c) => c.style?.stroke && c.words?.startsWith("Notice ")));
    expect(pinned.map((m) => m.children.find((c) => c.style?.stroke)?.words)).toEqual(["Notice 0", "Notice 1", "Notice 2", "Notice 3"]);
    const first = paperIn(frame.cells[0]);
    expect([pinned[0].x, pinned[0].y]).toEqual([first.x + first.width / 2, first.y + first.height / 2]);
  });

  it("should show an empty tab's faint line and no notices", () => {
    const { text, texts } = opened(view({ notices: [], chosen: null, empty: "No notices today." }));
    expect(text("No notices today.")?.style?.color).toBe(toCss(palette.hudFaint));
    expect(texts().some((t) => t.words?.startsWith("Notice "))).toBe(false);
  });

  it("should show six notices to a page and turn the rest on pages at the board's foot", () => {
    const { texts, text, panel, wiring, frame, centre } = opened(view({ notices: notices(8) }));
    const names = () => texts().filter((t) => t.style?.stroke && t.words?.startsWith("Notice ")).map((t) => t.words);
    expect(names()).toEqual(["Notice 0", "Notice 1", "Notice 2", "Notice 3", "Notice 4", "Notice 5"]);
    expect(text("1 / 2")).toBeDefined();
    panel.pointerDown(...centre(frame.next));
    expect(wiring.paged).toHaveBeenCalled();
    expect(names()).toEqual(["Notice 6", "Notice 7"]);
    expect(text("2 / 2")).toBeDefined();
  });

  it("should turn to the chosen notice's page as it is chosen beyond the first", () => {
    const { texts, panel } = opened(view({ notices: notices(8) }));
    panel.show(view({ notices: notices(8), chosen: "q7" }));
    expect(texts().filter((t) => t.style?.stroke && t.words?.startsWith("Notice ")).map((t) => t.words)).toEqual(["Notice 6", "Notice 7"]);
  });

  it("should hand a press on a notice, a tab and its × to its wiring", () => {
    const { panel, wiring, frame, centre } = opened();
    panel.pointerDown(...centre(frame.cells[2]));
    expect(wiring.choose).toHaveBeenCalledWith("q2");
    panel.pointerDown(frame.tabs.x + 80, frame.tabs.y + frame.tabs.height / 2);
    expect(wiring.tab).toHaveBeenCalledWith("weekly");
    const close = { x: frame.panel.x + frame.panel.width - 24, y: frame.panel.y + 24 };
    panel.pointerDown(close.x, close.y);
    expect(wiring.dismiss).toHaveBeenCalled();
  });

  it("should take every press and wheel on its panel, and none off it", () => {
    const { panel, frame } = opened();
    expect(panel.pointerDown(frame.panel.x + 4, frame.panel.y + frame.panel.height - 4)).toBe(true);
    expect(panel.pointerWheel(frame.panel.x + 4, frame.panel.y + 60)).toBe(true);
    expect(panel.pointerDown(frame.panel.x - 10, frame.panel.y)).toBe(false);
  });

  it("should name the chosen notice in the details pane, its rarity in words, both in its rarity's colour", () => {
    const { texts, frame } = opened(view({ chosen: "q2" }));
    const inPane = texts().filter((t) => t.x === frame.pane.x);
    expect(inPane.map((t) => t.words)).toEqual(["Notice 2", RARITY_WORD.rare.toUpperCase()]);
    for (const t of inPane) expect(t.style?.color).toBe(toCss(palette.rarity.rare));
  });

  it("should leave the details pane empty on an empty tab", () => {
    const { texts, frame } = opened(view({ notices: [], chosen: null, empty: "No notices today." }));
    expect(texts().filter((t) => t.x === frame.pane.x)).toEqual([]);
  });

  it("should take everything down as it closes", () => {
    const { panel, live } = opened();
    panel.close();
    expect(live().filter((m) => m.kind !== "graphics" || m.calls.length > 0).filter((m) => m.kind === "zone" || m.kind === "text")).toEqual([]);
    expect(panel.isOpen()).toBe(false);
  });
});
