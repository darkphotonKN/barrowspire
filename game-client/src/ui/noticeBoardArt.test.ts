import { describe, expect, it } from "vitest";
import {
  BORDER_IN,
  PARCHMENT_PAD,
  TOOTH_MOST,
  boardPlan,
  finish,
  paintParchment,
  paintWood,
  paperCuts,
  parchmentSteps,
  wearInk,
  woodSteps,
  type Painted,
} from "./noticeBoardArt";
import { parchmentOf } from "./noticeBoardTextures";
import { INK_LEAST } from "./noticeHand";
import { palette } from "@/utils/canvasPalette";
import type { NoticePaper } from "./noticeBoardModel";

/** WCAG relative luminance of the pixel at `k`, and of a colour token; contrast between two luminances. */
const lin = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const lumRgb = (r: number, g: number, b: number) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const lumAt = (p: Painted, k: number) => lumRgb(p.data[k], p.data[k + 1], p.data[k + 2]);
const rgb = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255] as const;
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const at = (p: Painted, x: number, y: number) => (y * p.width + x) * 4;

// owner, 2026-12-12: 「背景木頭色再深一點 老舊一點有真實木頭的紋理感咖啡色或是缺角破洞 釘子也用比較真實一點的」
describe("the board's wood (FS-S7HGK W7)", () => {
  const SIZE = { width: 240, height: 200 };
  const wood = paintWood(SIZE, 1, 7, palette.noticeBoard);
  const plan = boardPlan(SIZE, 7);
  const opaque = (p: Painted) => {
    const ks: number[] = [];
    for (let k = 0; k < p.data.length; k += 4) if (p.data[k + 3] === 255) ks.push(k);
    return ks;
  };
  const rowLum = (y: number) => {
    let sum = 0;
    let n = 0;
    for (let x = 20; x < SIZE.width - 20; x++) {
      const k = at(wood, x, y);
      if (wood.data[k + 3]) (sum += lumAt(wood, k)), n++;
    }
    return sum / n;
  };

  it("should paint the same wood for the same seed, and other wood for another", () => {
    expect(paintWood(SIZE, 1, 7, palette.noticeBoard).data).toEqual(wood.data);
    expect(paintWood(SIZE, 1, 8, palette.noticeBoard).data).not.toEqual(wood.data);
  });

  it("should be the render scale's pixels: twice as many each way at 2", () => {
    const at2 = paintWood({ width: 60, height: 40 }, 2, 7, palette.noticeBoard);
    expect([at2.width, at2.height]).toEqual([120, 80]);
  });

  it("should be dark, coffee brown: red over green over blue, and deep", () => {
    const ks = opaque(wood);
    const mean = (o: number) => ks.reduce((s, k) => s + wood.data[k + o], 0) / ks.length;
    const [r, g, b] = [mean(0), mean(1), mean(2)];
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
    expect(ks.reduce((s, k) => s + lumAt(wood, k), 0) / ks.length).toBeLessThan(0.06);
  });

  it("should lay planks no two alike, the gaps between them darker than any plank's heart", () => {
    const hearts = plan.planks.map((p) => rowLum(Math.round((p.top + p.bottom) / 2)));
    expect(new Set(hearts.map((l) => l.toFixed(3))).size).toBe(hearts.length);
    for (const p of plan.planks.slice(0, -1)) expect(rowLum(Math.round(p.bottom))).toBeLessThan(Math.min(...hearts));
  });

  it("should run its grain along the planks: alike along a row, changing across it", () => {
    let along = 0;
    let across = 0;
    for (let y = 0; y < SIZE.height - 1; y++)
      for (let x = 0; x < SIZE.width - 1; x++) {
        const k = at(wood, x, y);
        if (!wood.data[k + 3]) continue;
        along += Math.abs(lumAt(wood, k) - lumAt(wood, k + 4));
        across += Math.abs(lumAt(wood, k) - lumAt(wood, at(wood, x, y + 1)));
      }
    expect(across).toBeGreaterThan(along * 1.4);
  });

  it("should break off a corner or two, leaving nothing there", () => {
    expect(plan.breaks.length).toBeGreaterThan(0);
    const corner = [
      [0, 0],
      [SIZE.width - 1, 0],
      [SIZE.width - 1, SIZE.height - 1],
      [0, SIZE.height - 1],
    ];
    for (const b of plan.breaks) expect(wood.data[at(wood, corner[b.corner][0], corner[b.corner][1]) + 3]).toBe(0);
  });

  it("should drive forged nails into it, leave holes where others were drawn, and worm it", () => {
    expect(plan.nails.some((n) => n.r > 0)).toBe(true);
    expect(plan.nails.some((n) => n.r === 0)).toBe(true);
    expect(plan.worms.length).toBeGreaterThan(0);
    // the nails' heads are grey iron, rust aside: their hearts far greyer than the brown wood
    const chroma = (ks: number[]) => ks.reduce((s, k) => s + Math.abs(wood.data[k] - wood.data[k + 2]), 0) / ks.length;
    const hearts: number[] = [];
    for (const head of plan.nails.filter((n) => n.r > 0))
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) hearts.push(at(wood, Math.round(head.x) + dx, Math.round(head.y) + dy));
    expect(chroma(hearts)).toBeLessThan(chroma(opaque(wood)) * 0.75);
  });

  it("should paint the same a few rows at a time as all at once", () => {
    const steps = woodSteps({ width: 60, height: 40 }, 1, 3, palette.noticeBoard);
    let paused = 0;
    let step = steps.next();
    while (!step.done) (paused++, (step = steps.next()));
    expect(paused).toBeGreaterThan(1);
    expect(step.value.data).toEqual(paintWood({ width: 60, height: 40 }, 1, 3, palette.noticeBoard).data);
    expect(finish(woodSteps({ width: 60, height: 40 }, 1, 3, palette.noticeBoard)).data).toEqual(step.value.data);
  });
});

// owner, 2026-12-12: 「紙的材質也用老舊一點的紋理 可以有一點羊皮紙的感覺 紙不要這麼平整」
describe("a notice's parchment (FS-S7HGK W7, W8)", () => {
  const SIZE = { width: 153, height: 176 };
  const PAPERS: NoticePaper[] = ["pale", "warm", "ashen"];
  const painted = (id: string, paper: NoticePaper, rarity: "common" | "rare" | "legendary" = "rare") => {
    const { inks, ...spec } = parchmentOf({ id, rarity, paper }, SIZE, 1);
    return { spec, inks, p: paintParchment(spec, inks) };
  };
  /** The pixel at paper-local (x, y). */
  const on = (p: Painted, x: number, y: number) => at(p, x + PARCHMENT_PAD, y + PARCHMENT_PAD);
  const onPaper = (p: Painted) => {
    const ks: number[] = [];
    for (let y = 0; y < SIZE.height; y++) for (let x = 0; x < SIZE.width; x++) if (p.data[on(p, x, y) + 3] > 250) ks.push(on(p, x, y));
    return ks;
  };
  const meanLum = (p: Painted, ks: number[]) => ks.reduce((s, k) => s + lumAt(p, k), 0) / ks.length;

  it("should paint each quest's paper the same every time, and another quest's otherwise", () => {
    expect(painted("q1", "pale").p.data).toEqual(painted("q1", "pale").p.data);
    expect(painted("q1", "pale").p.data).not.toEqual(painted("q2", "pale").p.data);
  });

  it("should be the paper with room round it for its shadow, partly see-through there, never solid", () => {
    const { p } = painted("q1", "warm");
    expect([p.width, p.height]).toEqual([SIZE.width + 2 * PARCHMENT_PAD, SIZE.height + 2 * PARCHMENT_PAD]);
    expect(p.data[on(p, Math.floor(SIZE.width / 2), Math.floor(SIZE.height / 2)) + 3]).toBe(255);
    const outside: number[] = [];
    for (let y = 0; y < p.height; y++)
      for (let x = 0; x < p.width; x++)
        if (x < PARCHMENT_PAD - 2 || y < PARCHMENT_PAD - 2 || x >= p.width - PARCHMENT_PAD + 2 || y >= p.height - PARCHMENT_PAD + 2)
          outside.push(p.data[at(p, x, y) + 3]);
    expect(outside.some((a) => a > 0 && a < 255)).toBe(true);
    expect(Math.max(...outside)).toBeLessThan(255);
  });

  it("should not be flat: mottled and wrinkled, burnt darker toward its edges", () => {
    for (const paper of PAPERS) {
      const { p } = painted("q1", paper);
      const ks = onPaper(p);
      const mean = meanLum(p, ks);
      const sd = Math.sqrt(ks.reduce((s, k) => s + (lumAt(p, k) - mean) ** 2, 0) / ks.length);
      expect(sd).toBeGreaterThan(0.05);
      const centre: number[] = [];
      for (let y = 60; y < 120; y++) for (let x = 50; x < 100; x++) centre.push(on(p, x, y));
      const edge: number[] = [];
      for (let y = 30; y < 150; y++) for (const x of [2, 3, SIZE.width - 4, SIZE.width - 3]) if (p.data[on(p, x, y) + 3] > 250) edge.push(on(p, x, y));
      expect(meanLum(p, edge)).toBeLessThan(meanLum(p, centre) * 0.7);
    }
  });

  it("should keep its three hues as bright as one another, so no notice stands out by its paper", () => {
    const means = PAPERS.map((paper) => meanLum(painted("q1", paper).p, onPaper(painted("q1", paper).p)));
    expect(Math.max(...means) - Math.min(...means)).toBeLessThan(0.04);
  });

  it("should tear one corner and curl another, the two never the same", () => {
    for (let seed = 1; seed < 40; seed++) {
      const { tear, curl } = paperCuts(seed);
      expect(tear.corner).not.toBe(curl.corner);
      expect(tear.size).toBeGreaterThan(0);
      expect(curl.size).toBeGreaterThan(0);
    }
  });

  it.each(["common", "rare", "legendary"] as const)("should rule its border in its %s ink, the rarity's colour on that line and little else (W8)", (rarity) => {
    const { p, inks } = painted("q1", "pale", rarity);
    const ink = rgb(inks.border);
    const near = (k: number) => Math.abs(p.data[k] - ink[0]) + Math.abs(p.data[k + 1] - ink[1]) + Math.abs(p.data[k + 2] - ink[2]);
    const tone = rgb(inks.tone);
    const nearTone = (k: number) => Math.abs(p.data[k] - tone[0]) + Math.abs(p.data[k + 1] - tone[1]) + Math.abs(p.data[k + 2] - tone[2]);
    // somewhere on the border's line, down its left side, the border's ink stands nearer than the paper's
    const line: number[] = [];
    for (let y = 40; y < 140; y++) for (let x = BORDER_IN - 1; x <= BORDER_IN + 1; x++) line.push(on(p, x, y));
    expect(line.filter((k) => near(k) < nearTone(k)).length).toBeGreaterThan(50);
    // and no more than a thin line's share of the paper (common's grey is the paper's own shade: not counted)
    if (rarity === "common") return;
    const ks = onPaper(p);
    expect(ks.filter((k) => near(k) < 40 && near(k) < nearTone(k)).length / ks.length).toBeLessThan(0.08);
  });

  // the guideline's contrast floor: body text 4.5:1, checked on the darkest paper under the words at the ink's least
  it("should keep the summary's faded ink at its least 4.5:1 on the darkest paper under the words, every hue, many quests", () => {
    const ink = rgb(palette.noticeBoard.inkFaded);
    for (const paper of PAPERS)
      for (const id of ["a", "q1", "q9", "board_the_cottars_wolves", "board_x", "board_bells", "w2"]) {
        const { p, spec } = painted(id, paper);
        let darkest = 1;
        let under = [0, 0, 0];
        for (let y = spec.words.y; y < spec.words.y + spec.words.height; y++)
          for (let x = spec.words.x; x < spec.words.x + spec.words.width; x++) {
            const k = on(p, x, y);
            const l = lumAt(p, k);
            if (l < darkest) (darkest = l), (under = [p.data[k], p.data[k + 1], p.data[k + 2]]);
          }
        const written = under.map((c, i) => c + (ink[i] - c) * INK_LEAST) as [number, number, number];
        expect(contrast(lumRgb(...written), darkest)).toBeGreaterThanOrEqual(4.5);
      }
  });

  it("should paint the same a few rows at a time as all at once", () => {
    const { inks, ...spec } = parchmentOf({ id: "q1", rarity: "rare", paper: "ashen" }, { width: 60, height: 70 }, 1);
    const steps = parchmentSteps(spec, inks);
    let paused = 0;
    let step = steps.next();
    while (!step.done) (paused++, (step = steps.next()));
    expect(paused).toBeGreaterThan(1);
    expect(step.value.data).toEqual(paintParchment(spec, inks).data);
  });
});

// owner, 2026-12-12: 「像是寫在紙上的質感 現在就像印在上面的」
describe("the ink worn into the paper (FS-S7HGK W8)", () => {
  const words = () => {
    const data = new Uint8ClampedArray(80 * 60 * 4);
    for (let k = 0; k < data.length; k += 4) data[k + 3] = k % 12 === 0 ? 0 : 255;
    return { width: 80, height: 60, data };
  };

  it("should thin the ink where the paper's grain shows through, by at most the tooth's most, never thicken it", () => {
    const worn = words();
    wearInk(worn, 1, 5);
    const alphas: number[] = [];
    for (let k = 3; k < worn.data.length; k += 4) if (k % 12 !== 3) alphas.push(worn.data[k]);
    expect(Math.max(...alphas)).toBeLessThanOrEqual(255);
    expect(Math.min(...alphas)).toBeGreaterThanOrEqual(Math.floor(255 * (1 - TOOTH_MOST) * 0.96));
    expect(alphas.filter((a) => a < 250).length).toBeGreaterThan(0);
  });

  it("should leave the bare paper bare, and wear the same quest's words the same way every time", () => {
    const a = words();
    const b = words();
    wearInk(a, 1, 5);
    wearInk(b, 1, 5);
    expect(a.data).toEqual(b.data);
    for (let k = 3; k < a.data.length; k += 12) expect(a.data[k]).toBe(0);
  });
});
