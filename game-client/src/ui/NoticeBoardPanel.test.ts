import { describe, expect, it, vi } from "vitest";
import { viewport } from "@/render/viewport";
import { palette, toCss } from "@/utils/canvasPalette";
import { mix } from "@/utils/canvasPalette";
import { NOTICE_BOARD_DEPTH, NoticeBoardPanel, STAIN_MOST, drawBoard, drawNotice } from "./NoticeBoardPanel";
import { noticeBoardFrame, paperIn } from "./noticeBoardLayout";
import {
  RARITY_WORD,
  rewardItem,
  type Notice,
  type NoticeBoardView,
  type NoticeDetails,
  type NoticeRarity,
  type NoticePaper,
  type NoticeState,
} from "./noticeBoardModel";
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
  kind: "text" | "graphics" | "zone" | "container" | "layer" | "sprite";
  words?: string;
  style?: { color?: string; stroke?: string; fontSize?: string };
  x: number;
  y: number;
  depth?: number;
  alpha?: number;
  angle?: number;
  /** A sprite's texture. */
  texture?: string;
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
        if (prop === "setY") return (y: number) => ((rec.y = y), self);
        if (prop === "setPosition") return (x: number, y: number) => ((rec.x = x), (rec.y = y), self);
        if (prop === "add")
          return (child: unknown) => {
            const c = recOf.get(child);
            if (c) rec.children.push(c);
            return self;
          };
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
      // no filters: the canvas renderer's branch of `maskInView`, a geometry mask
      layer: () => chain({ kind: "layer", ...base() }, { filters: null }),
      sprite: (x: number, y: number, texture: string) => chain({ kind: "sprite", ...base(), x, y, texture }, { width: 32, height: 32 }),
    },
    make: { graphics: () => chain({ kind: "graphics", ...base() }) },
    cameras: { main: { originX: 0, originY: 0 } },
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
  paper: "pale",
  ...over,
});

const RARITIES: NoticeRarity[] = ["common", "uncommon", "rare", "epic", "legendary"];
const PAPERS: NoticePaper[] = ["pale", "warm", "ashen"];
const paperTone = (paper: NoticePaper) =>
  ({ pale: palette.noticeBoard.paperPale, warm: palette.noticeBoard.paperWarm, ashen: palette.noticeBoard.paperAshen })[paper];
/** The paper's own fill: the outline filled in one of the three paper tones. */
const paperFill = (all: Call[]) =>
  all.find((c) => c.m === "fillPoints" && PAPERS.map(paperTone).includes(c.fill!))?.fill;
/** WCAG relative luminance and contrast, as the guideline's contrast floor measures them. */
const luminance = (c: number) => {
  const lin = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin((c >> 16) & 255) + 0.7152 * lin((c >> 8) & 255) + 0.0722 * lin(c & 255);
};
const contrast = (a: number, b: number) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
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
    // the border: an outline inside the paper stroked in it, its torn corner cut short
    expect(all.some((c) => c.m === "strokePoints" && c.line === colour)).toBe(true);
    // the name in it, with a dark ink stroke
    const name = text("The Cottar's Wolves")!;
    expect(name.style?.color).toBe(toCss(colour));
    expect(name.style?.stroke).toBe(toCss(palette.noticeBoard.ink));
  });

  it.each(RARITIES)("should never fill the paper of a %s notice with a rarity colour", (rarity) => {
    for (const paper of PAPERS) {
      const { all } = drawn({ rarity, paper });
      const areas = all.filter((c) => ["fillRect", "fillRoundedRect", "fillTriangle", "fillPoints"].includes(c.m));
      expect(areas.length).toBeGreaterThan(0);
      expect(areas.filter((c) => RARITY_COLOURS.has(c.fill!))).toEqual([]);
    }
  });

  it("should lay the paper in its own hue, as the notice says", () => {
    expect(PAPERS.map((paper) => paperFill(drawn({ paper }).all))).toEqual([
      palette.noticeBoard.paperPale,
      palette.noticeBoard.paperWarm,
      palette.noticeBoard.paperAshen,
    ]);
  });

  // owner, 2026-12-12: 「為什麼只有第一個任務是亮的 另外兩個比較暗」 — no paper may read dimmer than another
  it("should hold every paper in one brightness band, so none reads dimmer than another", () => {
    const lums = PAPERS.map((paper) => luminance(paperTone(paper)));
    expect(Math.max(...lums) / Math.min(...lums)).toBeLessThan(1.1);
  });

  it("should keep the summary's faded ink readable on every paper, a stain under it too (body text, 4.5:1)", () => {
    for (const paper of PAPERS) {
      const ground = paperTone(paper);
      expect(contrast(palette.noticeBoard.inkFaded, ground)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(palette.noticeBoard.inkFaded, mix(ground, palette.noticeBoard.paperStain, STAIN_MOST))).toBeGreaterThanOrEqual(4.5);
    }
  });

  // owner, 2026-12-12: 「任務紙張可以做的破舊一點 符合時代」 — old, torn, stained, creased paper, drawn in code
  it("should tear the paper's edges ragged, its outline many points, not a clean rect", () => {
    const { all } = drawn();
    const paper = all.find((c) => c.m === "fillPoints" && c.fill === palette.noticeBoard.paperPale)!;
    expect((paper.args[0] as unknown as { x: number; y: number }[]).length).toBeGreaterThan(16);
    expect(all.some((c) => c.m === "fillRect" && c.fill === palette.noticeBoard.paperPale)).toBe(false);
  });

  it("should stain, crease and age the paper in its stain and edge tones", () => {
    const { all } = drawn();
    expect(all.filter((c) => c.fill === palette.noticeBoard.paperStain || c.line === palette.noticeBoard.paperStain).length).toBeGreaterThanOrEqual(3);
    expect(all.some((c) => c.m === "lineBetween" && c.line === palette.noticeBoard.paperEdge)).toBe(true);
  });

  it("should wear each notice by its quest id: the same id the same wear on every redraw, another id another", () => {
    const wear = (id: string) => JSON.stringify(drawn({ id }).all);
    expect(wear("board_the_cottars_wolves")).toBe(wear("board_the_cottars_wolves"));
    expect(wear("board_the_cottars_wolves")).not.toBe(wear("board_a_marked_one"));
  });

  it("should write the summary under the name in ink, wrapped within the paper", () => {
    const { text } = drawn();
    const summary = text("Kill five wolves in the Gentle Meadows.")!;
    expect(summary.style?.color).toBe(toCss(palette.noticeBoard.inkFaded));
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

// owner, 2026-12-12: 「背景木頭感也是破舊髒一點」 — the board's wood older and dirtier, the same on every redraw
describe("the board's wood (FS-S7HGK W7)", () => {
  const board = { x: 10, y: 20, width: 580, height: 420 };
  const drawnBoard = () => {
    const s = stage();
    const g = s.scene.add.graphics();
    drawBoard(g as never, board);
    return s.calls(s.live().find((m) => m.kind === "graphics")!);
  };

  it("should be the same on every redraw", () => {
    expect(JSON.stringify(drawnBoard())).toBe(JSON.stringify(drawnBoard()));
  });

  it("should grime its edges, scratch its planks, and leave old nail holes, torn scraps and pin marks on it", () => {
    const all = drawnBoard();
    const ink = palette.noticeBoard;
    expect(all.filter((c) => c.line === ink.grime || c.fill === ink.grime).length).toBeGreaterThanOrEqual(10);
    expect(all.filter((c) => c.m === "lineBetween" && c.line === ink.woodLit).length).toBeGreaterThanOrEqual(8);
    // torn scraps of old notices: small ragged papers in the papers' tones, never a rarity colour
    const scraps = all.filter((c) => c.m === "fillPoints" && [ink.paperPale, ink.paperWarm, ink.paperAshen].includes(c.fill!));
    expect(scraps.length).toBeGreaterThanOrEqual(3);
    expect(all.filter((c) => RARITY_COLOURS.has(c.fill!) || RARITY_COLOURS.has(c.line!))).toEqual([]);
  });

  it("should draw everything inside the board", () => {
    for (const c of drawnBoard().filter((c) => c.m === "fillCircle")) {
      expect(c.args[0]).toBeGreaterThanOrEqual(board.x);
      expect(c.args[0]).toBeLessThanOrEqual(board.x + board.width);
      expect(c.args[1]).toBeGreaterThanOrEqual(board.y);
      expect(c.args[1]).toBeLessThanOrEqual(board.y + board.height);
    }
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

  it("should outline a chosen notice in brass, and one under the pointer faintly, never dimming the others", () => {
    const lit = (chosen: boolean) => drawn({}, chosen).all.filter((c) => c.m === "strokeRect" && c.line === palette.frameBright);
    expect(lit(true)).toHaveLength(1);
    expect(lit(false)).toHaveLength(0);
    // a clear frame: the bright line on a darker brass band round it
    expect(drawn({}, true).all.some((c) => c.m === "strokeRect" && c.line === palette.frame)).toBe(true);
    // no notice but a done one is faded, chosen or not
    expect(drawn({}, false).container.alpha).toBeUndefined();
    const { piece, container, calls } = drawn();
    piece.hover(true);
    expect(calls(container).filter((c) => c.line === palette.frameBright)).toHaveLength(1);
    piece.hover(false);
    expect(calls(container).filter((c) => c.line === palette.frameBright)).toHaveLength(0);
  });
});

/** The art a reward's icon is cut from: every sheet resolves to its own placeholder texture. */
const ART = { resolve: (name: string) => ({ placeholder: true, texture: name, anchor: { x: 0.5, y: 0.5 } }) } as never;

/** The chosen notice's pane, Notice 0's: an available common notice by default. */
const details = (over: Partial<NoticeDetails> = {}): NoticeDetails => ({
  id: "q0",
  name: "Notice 0",
  rarity: "common",
  rarityWord: "Common",
  postedBy: null,
  timeLeft: null,
  timeLeftUrgent: false,
  description: "A notice of the test.",
  objectives: [],
  gold: 0,
  experience: 0,
  items: [],
  action: null,
  refusal: null,
  ...over,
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
    countdownUrgent: false,
    notices: notices(4),
    empty: null,
    chosen: "q0",
    details: details(),
    ...over,
  });

  function opened(v: NoticeBoardView = view()) {
    const s = stage();
    const wiring: NoticeBoardWiring = { dismiss: vi.fn(), tab: vi.fn(), choose: vi.fn(), paged: vi.fn(), act: vi.fn(), hovered: vi.fn() };
    const panel = new NoticeBoardPanel(s.scene as never, () => ART, wiring);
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

  // owner, 2026-12-12: a time left turns red in its last 30 minutes
  it("should draw the countdown red in its last 30 minutes", () => {
    expect(opened().text("New notices in 3h 12m")?.style?.color).toBe(toCss(palette.hudLabel));
    const late = opened(view({ countdown: "New notices in 29m", countdownUrgent: true }));
    expect(late.text("New notices in 29m")?.style?.color).toBe(toCss(palette.timeLeftUrgent));
  });

  it("should pin the shown tab's notices in order on the board's cells", () => {
    const { live, frame } = opened();
    const pinned = live().filter((m) => m.kind === "container" && m.children.some((c) => c.style?.stroke && c.words?.startsWith("Notice ")));
    expect(pinned.map((m) => m.children.find((c) => c.style?.stroke)?.words)).toEqual(["Notice 0", "Notice 1", "Notice 2", "Notice 3"]);
    const first = paperIn(frame.cells[0]);
    expect([pinned[0].x, pinned[0].y]).toEqual([first.x + first.width / 2, first.y + first.height / 2]);
  });

  it("should show an empty tab's faint line and no notices", () => {
    const { text, texts } = opened(view({ notices: [], chosen: null, empty: "No notices today.", details: null }));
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
    const { texts, frame } = opened(view({ chosen: "q2", details: details({ id: "q2", name: "Notice 2", rarity: "rare", rarityWord: "Rare" }) }));
    const inPane = texts().filter((t) => t.x === frame.pane.x).slice(0, 2);
    expect(inPane.map((t) => t.words)).toEqual(["Notice 2", RARITY_WORD.rare.toUpperCase()]);
    for (const t of inPane) expect(t.style?.color).toBe(toCss(palette.rarity.rare));
  });

  it("should leave the details pane empty on an empty tab", () => {
    const { texts, frame } = opened(view({ notices: [], chosen: null, empty: "No notices today.", details: null }));
    expect(texts().filter((t) => t.x === frame.pane.x)).toEqual([]);
  });

  it("should take everything down as it closes", () => {
    const { panel, live } = opened();
    panel.close();
    expect(live().filter((m) => m.kind !== "graphics" || m.calls.length > 0).filter((m) => m.kind === "zone" || m.kind === "text")).toEqual([]);
    expect(panel.isOpen()).toBe(false);
  });
});

// FS-S7HGK §Change: The notice board window W14, W15 (I-S7HGK-20): the details pane's lines in a masked, scrolled
// Layer, its reward icons with their tips on hover, and its action with a refusal's words under it.
describe("the notice board window's details pane (FS-S7HGK W14, W15)", () => {
  const view = (over: Partial<NoticeDetails> = {}): NoticeBoardView => ({
    tab: "daily",
    tabs: [
      { tab: "daily", label: "Daily", chosen: true },
      { tab: "weekly", label: "Weekly", chosen: false },
    ],
    countdown: null,
    countdownUrgent: false,
    notices: [notice({ id: "q0", name: "Notice 0" }), notice({ id: "q1", name: "Notice 1" })],
    empty: null,
    chosen: "q0",
    details: details(over),
  });
  const HELD: Partial<NoticeDetails> = {
    rarity: "rare",
    rarityWord: "Rare",
    postedBy: "Posted by the Bellringer",
    timeLeft: "Daily · 3h 12m left",
    description: "The bell has not rung in a week.",
    objectives: [
      { label: "Hear the Bellringer out", progress: "1 / 1", met: true },
      { label: "Bell rope", progress: "1 / 3", met: false, source: "From the hanged on floor two." },
    ],
    gold: 400,
    items: [rewardItem({ template_id: "t", name: "Superior Heal Potion", quantity: 2 }), rewardItem({ template_id: "t", name: "Something Strange", quantity: 1 })],
  };

  function opened(v: NoticeBoardView) {
    const s = stage();
    const wiring: NoticeBoardWiring = { dismiss: vi.fn(), tab: vi.fn(), choose: vi.fn(), paged: vi.fn(), act: vi.fn(), hovered: vi.fn() };
    const panel = new NoticeBoardPanel(s.scene as never, () => ART, wiring);
    panel.show(v);
    panel.open();
    const frame = noticeBoardFrame(viewport);
    /** What the details' masked Layer holds, top to bottom. */
    const layer = () => s.live().find((m) => m.kind === "layer")!;
    const lines = () => layer().children.filter((m) => m.kind === "text" && !m.destroyed);
    const sprites = () => layer().children.filter((m) => m.kind === "sprite" && !m.destroyed);
    return { ...s, panel, wiring, frame, layer, lines, sprites };
  }

  it("should draw a held notice's lines in W14's order inside the masked details", () => {
    const { lines } = opened(view(HELD));
    expect(lines().map((t) => t.words)).toEqual([
      "Notice 0",
      "RARE",
      "Posted by the Bellringer",
      "Daily · 3h 12m left",
      "The bell has not rung in a week.",
      "1 / 1",
      "Hear the Bellringer out",
      "1 / 3",
      "Bell rope",
      "From the hanged on floor two.",
      "REWARDS",
      "400",
      "x2",
    ]);
    const ys = lines().map((t) => t.y);
    expect(ys.indexOf(Math.max(...ys))).toBeGreaterThan(9);
  });

  it("should draw a held notice's time left red in its last 30 minutes", () => {
    expect(opened(view(HELD)).text("Daily · 3h 12m left")?.style?.color).toBe(toCss(palette.hudLabel));
    const late = opened(view({ ...HELD, timeLeft: "Daily · <1m left", timeLeftUrgent: true }));
    expect(late.text("Daily · <1m left")?.style?.color).toBe(toCss(palette.timeLeftUrgent));
  });

  it("should draw a met objective's progress in the safe tone, an unmet one's in brass", () => {
    const { text } = opened(view(HELD));
    expect(text("1 / 1")?.style?.color).toBe(toCss(palette.safe));
    expect(text("1 / 3")?.style?.color).toBe(toCss(palette.frameBright));
  });

  it("should draw the gold beside the coins icon and each reward item's icon in its look", () => {
    const { sprites } = opened(view(HELD));
    expect(sprites().map((m) => m.texture)).toEqual(["icon_coins", "icon_potion_health", "icon_generic"]);
  });

  it("should show a reward's item tip on hover at the tips' depth, and take it down as the pointer leaves", () => {
    const { panel, sprites, text, live } = opened(view(HELD));
    const potion = sprites()[1];
    panel.pointerMove(potion.x, potion.y);
    expect(text("Superior Heal Potion")).toBeDefined();
    expect(text("HEALS")).toBeDefined();
    expect(text("50% of max health")).toBeDefined();
    const tip = live().find((m) => m.kind === "container" && m.depth === 2200);
    expect(tip).toBeDefined();
    const strange = sprites()[2];
    panel.pointerMove(strange.x, strange.y);
    expect(text("Superior Heal Potion")).toBeUndefined();
    expect(text("Something Strange")).toBeDefined();
    panel.pointerMove(0, 0);
    expect(text("Something Strange")).toBeUndefined();
  });

  it("should stand Accept under the details and hand its press to the wiring", () => {
    const { panel, wiring, frame, text } = opened(view({ action: { command: "accept_quest", label: "Accept", waiting: false } }));
    const accept = text("Accept")!;
    expect(accept.style?.color).toBe(toCss(palette.interactable));
    expect([accept.x, accept.y]).toEqual([frame.action.x + frame.action.width / 2, frame.action.y + frame.action.height / 2]);
    panel.pointerDown(accept.x, accept.y);
    expect(wiring.act).toHaveBeenCalledWith("accept_quest", "q0");
  });

  it("should sound a control's hover once as the pointer comes onto it, not again as the window redraws under it", () => {
    const accept = view({ action: { command: "accept_quest", label: "Accept", waiting: false } });
    const { panel, wiring, text } = opened(accept);
    const at = text("Accept")!;
    const [x, y] = [at.x, at.y];
    panel.pointerMove(x, y);
    expect(wiring.hovered).toHaveBeenCalledTimes(1);
    // the minute's countdown redraw, a refusal landing: the window built again with the pointer resting on Accept
    panel.show({ ...accept, countdown: "New notices in 3h 11m" });
    panel.show({ ...accept, details: { ...accept.details!, refusal: "Your quest log is full." } });
    expect(wiring.hovered).toHaveBeenCalledTimes(1);
    expect(text("Accept")?.style?.color).toBe(toCss(palette.interactableBright));
    // off it and back on: a new coming
    panel.pointerMove(0, 0);
    panel.pointerMove(x, y);
    expect(wiring.hovered).toHaveBeenCalledTimes(2);
  });

  it("should sound the hover again for the same control after the window closes and opens", () => {
    const accept = view({ action: { command: "accept_quest", label: "Accept", waiting: false } });
    const { panel, wiring, text } = opened(accept);
    const at = text("Accept")!;
    panel.pointerMove(at.x, at.y);
    panel.close();
    panel.open();
    panel.pointerMove(at.x, at.y);
    expect(wiring.hovered).toHaveBeenCalledTimes(2);
  });

  it("should draw the action inert while a command waits, taking no press", () => {
    const { panel, wiring, text } = opened(view({ action: { command: "turn_in_quest", label: "Turn in", waiting: true } }));
    const turnIn = text("Turn in")!;
    expect(turnIn.style?.color).toBe(toCss(palette.hudFaint));
    panel.pointerDown(turnIn.x, turnIn.y);
    expect(wiring.act).not.toHaveBeenCalled();
  });

  it("should stand no action in progress or done, and a refusal's words under the action", () => {
    expect(opened(view(HELD)).texts().some((t) => t.words === "Accept" || t.words === "Turn in")).toBe(false);
    const { text, frame } = opened(view({ action: { command: "turn_in_quest", label: "Turn in", waiting: false }, refusal: "Your bag is full." }));
    const words = text("Your bag is full.")!;
    expect([words.x, words.y]).toEqual([frame.refusal.x, frame.refusal.y]);
  });

  it("should scroll details longer than the pane under the wheel, kept to their ends, and back to the top on another notice", () => {
    const long = { ...HELD, description: Array.from({ length: 40 }, () => "The bell has not rung.").join("\n") };
    const { panel, frame, lines } = opened(view(long));
    const name = () => lines().find((t) => t.words === "Notice 0")!;
    const top = name().y;
    const mid = { x: frame.details.x + 20, y: frame.details.y + 20 };
    panel.pointerWheel(mid.x, mid.y, 1);
    expect(name().y).toBeLessThan(top);
    for (let i = 0; i < 100; i++) panel.pointerWheel(mid.x, mid.y, 1);
    const bottom = name().y;
    panel.pointerWheel(mid.x, mid.y, 1);
    expect(name().y).toBe(bottom);
    panel.show({ ...view(long), chosen: "q1", details: details({ ...long, id: "q1", name: "Notice 1" }) });
    expect(lines().find((t) => t.words === "Notice 1")!.y).toBe(top);
  });
});
