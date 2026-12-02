import { describe, expect, it } from "vitest";
import type { ItemState } from "@/types/gameState";
import { palette } from "@/utils/canvasPalette";
import {
  DESTROY_ASK,
  DESTROY_BUTTON,
  DESTROY_WARNING,
  KEEP_BUTTON,
  destroyConfirmLayout,
  destroyNameLine,
} from "./destroyConfirmLayout";

// FS-DQ0VV §C R16, §G R39 (I-DQ0VV-4): the destroy confirm's four rows, its name line in the item's
// rarity colour, "×N" for a stack, cut with "…" to the line and never wrapped.

/** Eight logical px a character, as a stand-in for the canvas's measure. */
const measure = (text: string) => text.length * 8;

const item = (fields: Partial<ItemState>) =>
  ({ entity_id: "i-1", name: "Sword", quantity: 1, ...fields }) as ItemState;

describe("the destroy confirm's copy (FS-DQ0VV R39)", () => {
  it("should say each line exactly", () => {
    expect([DESTROY_ASK, DESTROY_WARNING, DESTROY_BUTTON, KEEP_BUTTON]).toEqual([
      "Destroy this item?",
      "It is lost for good.",
      "Destroy",
      "Keep",
    ]);
  });
});

describe("the destroy confirm's name line (FS-DQ0VV R16)", () => {
  it("should cut a 60-character name to the line with an ellipsis, in its rarity's colour", () => {
    const { innerWidth } = destroyConfirmLayout({ x: 540, y: 360 });
    const name = "A".repeat(60);
    const line = destroyNameLine(item({ name, rarity: "runed" }), innerWidth, measure);
    expect(line.text.endsWith("…")).toBe(true);
    expect(line.text.startsWith("AAAA")).toBe(true);
    expect(measure(line.text)).toBeLessThanOrEqual(innerWidth);
    // one character more would not fit
    expect(measure(`${line.text.slice(0, -1)}A…`)).toBeGreaterThan(innerWidth);
    expect(line.text).not.toContain("\n");
    expect(line.colour).toBe(palette.rarity.epic);
  });

  it("should keep a name that fits whole", () => {
    expect(destroyNameLine(item({ name: "Rusty Sword", rarity: "rare" }), 272, measure)).toEqual({
      text: "Rusty Sword",
      colour: palette.rarity.rare,
    });
  });

  it("should draw a name with no rarity in the HUD's text colour", () => {
    expect(destroyNameLine(item({ name: "Torch" }), 272, measure).colour).toBe(palette.hudText);
  });

  it("should say a stack's count after its name, in the same colour", () => {
    expect(destroyNameLine(item({ name: "Bone Dust", quantity: 5, rarity: "normal" }), 272, measure)).toEqual({
      text: "Bone Dust ×5",
      colour: palette.rarity.common,
    });
  });

  it("should keep a stack's count whole when its name is cut", () => {
    const line = destroyNameLine(item({ name: "B".repeat(60), quantity: 12 }), 272, measure);
    expect(line.text.endsWith("… ×12")).toBe(true);
    expect(measure(line.text)).toBeLessThanOrEqual(272);
  });
});

describe("the destroy confirm's layout (FS-DQ0VV R16)", () => {
  const at = { x: 540, y: 360 };
  const g = destroyConfirmLayout(at);

  it("should centre the panel on the view's centre", () => {
    expect(g.panel.x + g.panel.width / 2).toBe(at.x);
    expect(g.panel.y + g.panel.height / 2).toBe(at.y);
  });

  it("should stand the three lines one under another, then the buttons, inside the panel", () => {
    const [ask, name, warning] = g.rows;
    expect(ask).toBeGreaterThan(g.panel.y);
    expect(name).toBeGreaterThan(ask);
    expect(warning).toBeGreaterThan(name);
    expect(g.destroy.y).toBeGreaterThan(warning);
    expect(g.destroy.y + g.destroy.height).toBeLessThan(g.panel.y + g.panel.height);
  });

  it("should put Destroy then Keep side by side, centred across the panel", () => {
    expect(g.destroy.y).toBe(g.keep.y);
    expect(g.destroy.x + g.destroy.width).toBeLessThan(g.keep.x);
    const left = g.destroy.x - g.panel.x;
    const right = g.panel.x + g.panel.width - (g.keep.x + g.keep.width);
    expect(left).toBe(right);
  });

  it("should give the name line less than the panel's width", () => {
    expect(g.innerWidth).toBeGreaterThan(0);
    expect(g.innerWidth).toBeLessThan(g.panel.width);
  });
});
