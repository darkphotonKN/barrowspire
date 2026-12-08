import { describe, expect, it } from "vitest";
import { screenToWorld } from "@/render/iso/projection";
import { clueLine, screenDirection } from "./clueLines";

// FS-0CQS4 §G R43 (I-0CQS4-8): a wall clue's line names the way to its target as one of eight
// directions on the screen, through the run's projection, "north" up.

/** The world vector that draws as this screen offset (screen y runs down). */
const drawnAs = (sx: number, sy: number) => screenToWorld(sx, sy);

describe("screenDirection (FS-0CQS4 §G R43)", () => {
  it("should name straight up on the screen north: the world's -x, -y diagonal", () => {
    expect(screenDirection({ x: -0.71, y: -0.71 })).toBe("north");
  });

  it.each([
    ["north", 0, -1],
    ["north-east", 1, -1],
    ["east", 1, 0],
    ["south-east", 1, 1],
    ["south", 0, 1],
    ["south-west", -1, 1],
    ["west", -1, 0],
    ["north-west", -1, -1],
  ] as const)("should name %s for a vector that draws that way, and one drawn a little off it", (name, sx, sy) => {
    expect(screenDirection(drawnAs(sx, sy))).toBe(name);
    // turned 20 degrees, still nearer this direction than the next
    const turn = (20 * Math.PI) / 180;
    const off = drawnAs(sx * Math.cos(turn) - sy * Math.sin(turn), sx * Math.sin(turn) + sy * Math.cos(turn));
    expect(screenDirection(off)).toBe(name);
  });

  it("should read world +x, drawn down-right at a shallow slope, as south-east", () => {
    expect(screenDirection({ x: 1, y: 0 })).toBe("south-east");
  });
});

describe("clueLine (FS-0CQS4 §G R43)", () => {
  const reply = (target: string | undefined, toward?: { x: number; y: number }) => ({
    success: true,
    message: "",
    reason: "wall_clue",
    target,
    toward,
  });
  it("should read a target it does not know, or none, as the hidden room's", () => {
    const room = "Scratches on the stone point west. Something lies behind the wall that way.";
    expect(clueLine(reply("sunken_bell", drawnAs(-1, 0)))?.text).toBe(room);
    expect(clueLine(reply(undefined, drawnAs(-1, 0)))?.text).toBe(room);
  });

  it("should say nothing for a reply with no way to name: `toward` missing or still", () => {
    expect(clueLine(reply("hidden_cache"))).toBeNull();
    expect(clueLine(reply("hidden_cache", { x: 0, y: 0 }))).toBeNull();
  });
});
