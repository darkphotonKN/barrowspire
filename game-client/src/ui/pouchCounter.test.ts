import { describe, expect, it } from "vitest";
import type { ClientGameState, PlayerState } from "@/types/gameState";
import { pouchCounter } from "./pouchCounter";

// FS-T60CR §F R26: the pouch counter beside the potion square, read only from current_player.run_currency;
// gold always, a gem only while above 0, shown only in a run while the player is in play

function me(fields: Partial<PlayerState> = {}): PlayerState {
  return {
    id: "me",
    entity_id: "e-me",
    username: "Aldric",
    class: "warrior",
    position: { x: 0, y: 0 },
    direction: { vx: 0, vy: 0, speed: 0 },
    escape: false,
    current_health: 100,
    max_health: 100,
    ...fields,
  };
}

type PouchState = Pick<ClientGameState, "world_type" | "current_player">;
const run = (fields: Partial<PlayerState> = {}): PouchState => ({
  world_type: "run",
  current_player: me(fields),
});

describe("pouchCounter (FS-T60CR §F R26)", () => {
  it.each([
    [
      { gold: 0, diamonds: 1, fulgurite: 0 },
      [
        { kind: "gold", count: 0 },
        { kind: "diamond", count: 1 },
      ],
    ],
    [{ gold: 14, diamonds: 0, fulgurite: 0 }, [{ kind: "gold", count: 14 }]],
    [
      { gold: 0, diamonds: 0, fulgurite: 2 },
      [
        { kind: "gold", count: 0 },
        { kind: "fulgurite", count: 2 },
      ],
    ],
    [
      { gold: 31, diamonds: 2, fulgurite: 1 },
      [
        { kind: "gold", count: 31 },
        { kind: "diamond", count: 2 },
        { kind: "fulgurite", count: 1 },
      ],
    ],
  ])(
    "should show gold always and a gem only while above 0, for %o",
    (run_currency, lines) => {
      expect(pouchCounter(run({ run_currency }), "run")).toEqual(lines);
    },
  );

  it("should read a state without run_currency (an older server) as a pouch of 0", () => {
    expect(pouchCounter(run(), "run")).toEqual([{ kind: "gold", count: 0 }]);
  });

  it.each([
    [
      "the hub",
      {
        world_type: "hub",
        current_player: me({
          run_currency: { gold: 5, diamonds: 0, fulgurite: 0 },
        }),
      },
      "run",
    ],
    ["a field", { world_type: "field", current_player: me() }, "field"],
    ["a field world told as one", run(), "field"],
    [
      "the player dead",
      run({
        current_health: 0,
        run_currency: { gold: 5, diamonds: 1, fulgurite: 0 },
      }),
      "run",
    ],
    [
      "the player escaped",
      run({
        escape: true,
        run_currency: { gold: 5, diamonds: 0, fulgurite: 0 },
      }),
      "run",
    ],
    [
      "before the first own state",
      { world_type: "run", current_player: null },
      "run",
    ],
  ] as const)("should be hidden in %s", (_, state, world) => {
    expect(pouchCounter(state as PouchState, world)).toBeNull();
  });
});
