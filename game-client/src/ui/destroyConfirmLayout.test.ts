import { describe, expect, it } from "vitest";
import type { ItemState } from "@/types/gameState";
import {
  destroyConfirmLayout,
  destroyNameLine,
} from "./destroyConfirmLayout";

// FS-DQ0VV §C R16, §G R39 (I-DQ0VV-4): the destroy confirm's four rows, its name line in the item's
// rarity colour, "×N" for a stack, cut with "…" to the line and never wrapped.

/** Eight logical px a character, as a stand-in for the canvas's measure. */
const measure = (text: string) => text.length * 8;

const item = (fields: Partial<ItemState>) =>
  ({ entity_id: "i-1", name: "Sword", quantity: 1, ...fields }) as ItemState;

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
  });

  it("should keep a name that fits whole", () => {
    expect(destroyNameLine(item({ name: "Rusty Sword", rarity: "rare" }), 272, measure).text).toBe("Rusty Sword");
  });

  it("should say a stack's count after its name, in the same colour", () => {
    expect(destroyNameLine(item({ name: "Bone Dust", quantity: 5, rarity: "normal" }), 272, measure).text).toBe("Bone Dust ×5");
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

  it("should stand the three lines one under another, then the buttons, inside the panel", () => {
    const [ask, name, warning] = g.rows;
    expect(ask).toBeGreaterThan(g.panel.y);
    expect(name).toBeGreaterThan(ask);
    expect(warning).toBeGreaterThan(name);
    expect(g.destroy.y).toBeGreaterThan(warning);
    expect(g.destroy.y + g.destroy.height).toBeLessThan(g.panel.y + g.panel.height);
  });

  it("should give the name line less than the panel's width", () => {
    expect(g.innerWidth).toBeGreaterThan(0);
    expect(g.innerWidth).toBeLessThan(g.panel.width);
  });
});
