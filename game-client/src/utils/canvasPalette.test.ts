import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { palette } from "./canvasPalette";
import { BARROW_HEX } from "./theme";

/**
 * The run currencies' icons (FS-T60CR §F R30) are general game art, so `palette.currency` mixes only
 * the barrow ramp's rows open to general use (design-guideline "Palette"): never a passive tree hue,
 * which a lit tree picture alone reads, nor a book pigment, which only the page roundels and
 * `palette.bookEffect` read (ADR-0098). Amber is left out too: it means interactable.
 */
const OPEN_RAMP = new Set([
  "charcoal",
  "umber",
  "pitch",
  "slate",
  "slateLight",
  "barrowBrown",
  "barrowDeep",
  "vellum",
  "vellumDark",
  "vellumFaint",
  "ink",
  "brass",
  "brassBright",
]);

const SOURCE = readFileSync(join(__dirname, "canvasPalette.ts"), "utf8");

/** The `BARROW_HEX` tokens a stretch of canvasPalette.ts names. */
function tokensIn(text: string): string[] {
  return [...text.matchAll(/BARROW_HEX\.(\w+)/g)].map((m) => m[1]);
}

/** The tokens the `currency:` block of canvasPalette.ts names. */
function currencyTokens(): string[] {
  const block = SOURCE.match(/\n {2}currency: \{\n([\s\S]*?)\n {2}\},/);
  if (!block) throw new Error("no currency block in canvasPalette.ts");
  return tokensIn(block[1]);
}

/** The tokens the `keyIcon:` block of canvasPalette.ts names. */
function keyIconTokens(): string[] {
  const block = SOURCE.match(/\n {2}keyIcon: \{\n([\s\S]*?)\n {2}\},/);
  if (!block) throw new Error("no keyIcon block in canvasPalette.ts");
  return tokensIn(block[1]);
}

/** The tokens one top-level `palette` entry's value names (`  name: <value>,` on one line). */
function entryTokens(name: string): string[] {
  const line = SOURCE.match(new RegExp(`\\n {2}${name}: (.*),\\n`));
  if (!line) throw new Error(`no ${name} entry in canvasPalette.ts`);
  return tokensIn(line[1]);
}

/** The tree's own seven bases, its refund gold and the book pigments: colours general art never wears. */
function reservedColours(): Set<number> {
  // health and fire are shared channels, not the tree's
  const treeOnly = ["copper", "steelBlue", "teal", "frost", "verdigris", "amethyst", "silver"] as const;
  return new Set<number>([
    ...treeOnly.map((t) => BARROW_HEX[t]),
    palette.treeHue.refund,
    ...Object.entries(BARROW_HEX)
      .filter(([name]) => name.startsWith("pigment"))
      .map(([, c]) => c),
  ]);
}

describe("palette.currency", () => {
  it("should mix only the barrow ramp's open tokens", () => {
    const tokens = currencyTokens();
    expect(tokens.length).toBeGreaterThan(0);
    expect(tokens.filter((t) => !OPEN_RAMP.has(t))).toEqual([]);
  });

  it("should share no colour with a tree hue or a book pigment", () => {
    const reserved = reservedColours();
    const clashes = Object.entries(palette.currency).filter(([, c]) =>
      reserved.has(c),
    );
    expect(clashes).toEqual([]);
  });
});

/**
 * The carried keys' bag icons (FS-310T5 §B R10) are general game art too: iron and brass from the open
 * rows, never a tree hue, a book pigment or amber (a key cell takes no action, R13).
 */
describe("palette.keyIcon", () => {
  it("should mix only the barrow ramp's open tokens", () => {
    const tokens = keyIconTokens();
    expect(tokens.length).toBeGreaterThan(0);
    expect(tokens.filter((t) => !OPEN_RAMP.has(t))).toEqual([]);
  });

  it("should share no colour with a tree hue or a book pigment", () => {
    const reserved = reservedColours();
    expect(Object.entries(palette.keyIcon).filter(([, c]) => reserved.has(c))).toEqual([]);
  });
});

/**
 * A challenge room's casts (FS-9TR4A §F R38) are general game art too: the locked reliquary's iron,
 * the reliquary key's brass, the portcullis's iron and the winch's dark iron mix only the open rows,
 * never a tree hue or a book pigment.
 */
describe("the challenge rooms' casts", () => {
  const casts = ["reliquaryIron", "reliquaryKeyBrass", "portcullisIron", "winchIron"] as const;

  it("should mix only the barrow ramp's open tokens", () => {
    for (const name of casts) {
      const tokens = entryTokens(name);
      expect(tokens.length, name).toBeGreaterThan(0);
      expect(tokens.filter((t) => !OPEN_RAMP.has(t)), name).toEqual([]);
    }
  });

  it("should share no colour with a tree hue or a book pigment", () => {
    const reserved = reservedColours();
    expect(casts.filter((name) => reserved.has(palette[name]))).toEqual([]);
  });

  it("should cast the locked reliquary a cold grey that dims the chest without losing it", () => {
    const iron = palette.reliquaryIron;
    const [r, g, b] = [(iron >> 16) & 0xff, (iron >> 8) & 0xff, iron & 0xff];
    // a multiply: well short of white so the plain chest reads apart, light enough to keep its shape
    for (const c of [r, g, b]) {
      expect(c).toBeGreaterThan(0x80);
      expect(c).toBeLessThan(0xc0);
    }
    expect(b).toBeGreaterThanOrEqual(r); // never warmer than neutral: iron, not a brass coffer
  });

  it("should cast the portcullis and the winch cold iron, the winch darker, each apart from the reliquary's", () => {
    const rgb = (c: number) => [(c >> 16) & 0xff, (c >> 8) & 0xff, c & 0xff];
    for (const name of ["portcullisIron", "winchIron"] as const) {
      const [r, , b] = rgb(palette[name]);
      expect(b, name).toBeGreaterThanOrEqual(r);
      expect(palette[name], name).not.toBe(palette.reliquaryIron);
    }
    // a multiply: the lower the channels, the darker the cast
    expect(rgb(palette.winchIron)[0]).toBeLessThan(rgb(palette.portcullisIron)[0]);
  });
});

/**
 * The way out's look (FS-R82P4 §E R18) is general game art: its pale cast and the pool it stands in
 * mix only the open rows, never a tree hue or a book pigment.
 */
describe("the way out's cast and light", () => {
  const looks = ["wayOutTint", "wayOutLight"] as const;

  it("should mix only the barrow ramp's open tokens", () => {
    for (const name of looks) {
      const tokens = entryTokens(name);
      expect(tokens.length, name).toBeGreaterThan(0);
      expect(tokens.filter((t) => !OPEN_RAMP.has(t)), name).toEqual([]);
    }
  });

  it("should share no colour with a tree hue or a book pigment", () => {
    const reserved = reservedColours();
    expect(looks.filter((name) => reserved.has(palette[name]))).toEqual([]);
  });
});

/**
 * A wall clue's cast (FS-0CQS4 §G R42) is general game art: it mixes only the open rows, never a tree
 * hue or a book pigment.
 */
describe("the wall clue's cast", () => {
  it("should mix only the barrow ramp's open tokens", () => {
    const tokens = entryTokens("wallClueVellum");
    expect(tokens.length).toBeGreaterThan(0);
    expect(tokens.filter((t) => !OPEN_RAMP.has(t))).toEqual([]);
  });

  it("should share no colour with a tree hue or a book pigment", () => {
    expect(reservedColours().has(palette.wallClueVellum)).toBe(false);
  });
});
