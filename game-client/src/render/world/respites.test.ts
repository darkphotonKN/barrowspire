import { describe, expect, it } from "vitest";
import type { FountainState, HallowedAltarState, TransferAltarState } from "@/types/gameState";
import { palette } from "@/utils/canvasPalette";
import { RespiteSet } from "./respites";
import type { SealBand } from "./seal";
import type { SealLook } from "./sealLooks";
import { INTERACT_RANGE } from "./stairs";

type Point = { x: number; y: number };

/** A stand-in for the scene: each sprite drawn and every call made on it. */
function recording(baked?: (sheet: string) => boolean) {
  type Piece = { look: SealLook; at: Point; band: SealBand; calls: string[]; lit: boolean; lightKind?: string; destroyed: boolean; destroy(): void };
  const made: Piece[] = [];
  const set = new RespiteSet<Piece>({
    add: (look, at, band) => {
      const piece: Piece = { look, at, band, calls: [], lit: false, destroyed: false, destroy: () => void (piece.destroyed = true) };
      made.push(piece);
      return piece;
    },
    show: (piece, look) => {
      piece.look = look;
      piece.calls.push(`show ${look.sheet}/${look.frame}`);
    },
    stand: (piece, at) => {
      piece.at = at;
      piece.calls.push(`stand ${at.x},${at.y}`);
    },
    glow: (piece, _at, on, kind) => {
      piece.lit = on;
      piece.lightKind = kind;
      piece.calls.push(on ? "light" : "dark");
    },
  }, baked);
  const live = () => made.filter((p) => !p.destroyed);
  return { set, made, live };
}

const fountain = (dry = false, over: Partial<FountainState> = {}): FountainState => ({
  entity_id: "fountain-1",
  position: { x: 400, y: 560 },
  dry,
  ...over,
});
const altar = (prayed = false, over: Partial<HallowedAltarState> = {}): HallowedAltarState => ({
  entity_id: "altar-1",
  position: { x: 880, y: 240 },
  prayed,
  ...over,
});

// FS-5FZ4J §J R51, R52 (I-5FZ4J-11)
describe("RespiteSet: the healing fountain and the hallowed altar (FS-5FZ4J §J R51, R52)", () => {
  it("should draw each at its position, standing among the bodies, in the frame its state names", () => {
    const { set, made } = recording();
    set.sync({ fountain: fountain(), hallowed_altar: altar() });
    expect(made.map(({ look, at, band }) => ({ look, at, band }))).toMatchObject([
      { look: { sheet: "healing_fountain", frame: "full" }, at: { x: 400, y: 560 }, band: "standing" },
      { look: { sheet: "hallowed_altar", frame: "dormant" }, at: { x: 880, y: 240 }, band: "standing" },
    ]);
  });

  it("should turn the fountain dry and the altar prayed in place, each drawn once", () => {
    const { set, made } = recording();
    set.sync({ fountain: fountain(), hallowed_altar: altar() });
    set.sync({ fountain: fountain(), hallowed_altar: altar() });
    set.sync({ fountain: fountain(true), hallowed_altar: altar(true) });
    expect(made).toHaveLength(2);
    expect(made.map((p) => p.look)).toMatchObject([
      { sheet: "healing_fountain", frame: "dry" },
      { sheet: "hallowed_altar", frame: "prayed" },
    ]);
    expect(made.map((p) => p.calls.filter((c) => c.startsWith("show")))).toEqual([
      ["show healing_fountain/dry"],
      ["show hallowed_altar/prayed"],
    ]);
  });

  it("should light the altar's candles while it is dormant, put them out once prayed, and never light the fountain", () => {
    const { set, made } = recording();
    set.sync({ fountain: fountain(), hallowed_altar: altar() });
    const [basin, stone] = made;
    expect(stone.lit).toBe(true);
    // the candles are the hallowed altar's own kind of fixed light, never a brazier's (FS-8RBQY §C.6)
    expect(stone.lightKind).toBe("hallowed_altar");
    set.sync({ fountain: fountain(), hallowed_altar: altar(true) });
    expect(stone.lit).toBe(false);
    expect(basin.calls).not.toContain("light");
  });

  it("should draw an altar first seen prayed dark (a reconnect)", () => {
    const { set, made } = recording();
    set.sync({ hallowed_altar: altar(true) });
    expect(made[0].look.frame).toBe("prayed");
    expect(made[0].calls).not.toContain("light");
  });

  it("should take each down once no longer listed, the altar's candles out with it", () => {
    const { set, made, live } = recording();
    set.sync({ fountain: fountain(), hallowed_altar: altar() });
    set.sync({});
    expect(live()).toEqual([]);
    expect(made[1].calls).toContain("dark");
  });

  it("should draw a new one afresh for a new entity", () => {
    const { set, made, live } = recording();
    set.sync({ fountain: fountain() });
    set.sync({ fountain: fountain(false, { entity_id: "fountain-2", position: { x: 10, y: 20 } }) });
    expect(made[0].destroyed).toBe(true);
    expect(live().map((p) => p.at)).toEqual([{ x: 10, y: 20 }]);
  });

  it("should make the dormant altar the E target in reach, Pray, and never the fountain (R52)", () => {
    const { set } = recording();
    set.sync({ fountain: fountain(false, { position: { x: 880, y: 250 } }), hallowed_altar: altar() });
    expect(set.nearby({ x: 880, y: 240 + INTERACT_RANGE - 1 })).toEqual({ kind: "hallowed_altar", entityId: "altar-1" });
    expect(set.nearby({ x: 880, y: 240 + INTERACT_RANGE + 1 })).toBeNull();
  });

  it("should reach no altar once it is prayed at", () => {
    const { set } = recording();
    set.sync({ hallowed_altar: altar(true) });
    expect(set.nearby({ x: 880, y: 240 })).toBeNull();
  });

  it("should reach nothing at a fountain alone", () => {
    const { set } = recording();
    set.sync({ fountain: fountain() });
    expect(set.nearby({ x: 400, y: 560 })).toBeNull();
  });

  it("should say what it drew for an entity, for the prayer's bar, and where each stands", () => {
    const { set, made } = recording();
    set.sync({ fountain: fountain(), hallowed_altar: altar() });
    expect(set.drawnFor("altar-1")).toEqual([made[1]]);
    expect(set.drawnFor("door-1")).toEqual([]);
    expect(set.placed().map((p) => p.pos)).toEqual([{ x: 400, y: 560 }, { x: 880, y: 240 }]);
  });

  it("should destroy both on clear, the candles out first, and only forget them on forget", () => {
    const cleared = recording();
    cleared.set.sync({ fountain: fountain(), hallowed_altar: altar() });
    cleared.set.clear();
    expect(cleared.live()).toEqual([]);
    expect(cleared.made[1].lit).toBe(false);
    expect(cleared.set.placed()).toEqual([]);
    const forgot = recording();
    forgot.set.sync({ fountain: fountain() });
    forgot.set.forget();
    expect(forgot.made[0].destroyed).toBe(false);
    expect(forgot.set.placed()).toEqual([]);
  });
});

const transfer = (over: Partial<TransferAltarState> = {}): TransferAltarState => ({
  entity_id: "transfer-1",
  position: { x: 640, y: 320 },
  ...over,
});

// FS-544VP §E R26 (I-544VP-6)
describe("RespiteSet: the Altar of Transferring Light (FS-544VP §E R26)", () => {
  it("should draw it at its position, standing among the bodies, from its own sheet once baked, its held light lit as its own kind", () => {
    const { set, made } = recording((sheet) => sheet === "transfer_altar");
    set.sync({ transfer_altar: transfer() });
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({
      look: { sheet: "transfer_altar", frame: "lit" },
      at: { x: 640, y: 320 },
      band: "standing",
      lit: true,
      lightKind: "transfer_altar",
    });
  });

  it("should draw a stand-in while its sheet is not baked, lit all the same", () => {
    const { set, made } = recording();
    set.sync({ transfer_altar: transfer() });
    expect(made[0].look).toMatchObject({ sheet: "hallowed_altar", frame: "prayed", tint: palette.transferAltarLight });
    expect(made[0]).toMatchObject({ lit: true, lightKind: "transfer_altar" });
  });

  it("should stand beside the hallowed altar on one floor, each with its own light, each drawn once", () => {
    const { set, made } = recording();
    set.sync({ hallowed_altar: altar(), transfer_altar: transfer() });
    set.sync({ hallowed_altar: altar(), transfer_altar: transfer() });
    expect(made.map((p) => p.lightKind)).toEqual(["hallowed_altar", "transfer_altar"]);
    expect(set.placed().map((p) => p.pos)).toEqual([{ x: 880, y: 240 }, { x: 640, y: 320 }]);
    expect(set.drawnFor("transfer-1")).toEqual([made[1]]);
  });

  it("should go with its floor: taken down, its light out, once no longer listed, and on clear", () => {
    const climbed = recording();
    climbed.set.sync({ transfer_altar: transfer() });
    climbed.set.sync({});
    expect(climbed.live()).toEqual([]);
    expect(climbed.made[0].calls).toContain("dark");
    const cleared = recording();
    cleared.set.sync({ transfer_altar: transfer() });
    cleared.set.clear();
    expect(cleared.live()).toEqual([]);
    expect(cleared.made[0].lit).toBe(false);
  });

  // FS-544VP §E R28 (I-544VP-7): its E target, Send home, never spent
  it("should be the Send home target in reach, never the Pray, and the nearer altar win where both are", () => {
    const { set } = recording();
    set.sync({ transfer_altar: transfer() });
    expect(set.reach({ x: 640, y: 320 + INTERACT_RANGE - 1 })).toEqual({ target: { kind: "transfer_altar", entityId: "transfer-1" }, distance: INTERACT_RANGE - 1 });
    expect(set.nearby({ x: 640, y: 320 + INTERACT_RANGE + 1 })).toBeNull();
    // the hallowed altar at (880, 240), prayed or not, beside it
    set.sync({ hallowed_altar: altar(), transfer_altar: transfer({ position: { x: 880, y: 240 + 20 } }) });
    expect(set.nearby({ x: 880, y: 240 + 15 })).toEqual({ kind: "transfer_altar", entityId: "transfer-1" });
    expect(set.nearby({ x: 880, y: 240 + 4 })).toEqual({ kind: "hallowed_altar", entityId: "altar-1" });
    set.sync({ hallowed_altar: altar(true), transfer_altar: transfer({ position: { x: 880, y: 240 + 20 } }) });
    expect(set.nearby({ x: 880, y: 240 })).toEqual({ kind: "transfer_altar", entityId: "transfer-1" });
    // in reach though the hallowed altar stands nearer: what keeps its pick open (R29)
    expect(set.inReach("transfer-1", { x: 880, y: 240 })).toBe(true);
    expect(set.inReach("transfer-1", { x: 880, y: 260 + INTERACT_RANGE })).toBe(false);
    expect(set.inReach("transfer-2", { x: 880, y: 260 })).toBe(false);
  });
});
