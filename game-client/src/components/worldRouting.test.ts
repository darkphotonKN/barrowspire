import { describe, expect, it } from "vitest";
import { WorldType, type WorldEnteredPayload } from "@/assets/types/client";
import { keptPlaces } from "./arrival";
import { WORLD_SCENES, sceneFor, switchWorld } from "./worldRouting";

describe("sceneFor (FS-29KSH §Requirements 15; FS-X2F2H §Requirements 55)", () => {
  it.each([
    { world: "hub", scene: "HubScene" },
    { world: "run", scene: "BarrowspireScene" },
    { world: "field", scene: "FieldScene" },
  ] as const)("should start $scene for a $world world", ({ world, scene }) => {
    expect(sceneFor(world)).toBe(scene);
  });

  it("should stop the field scene with the other world scenes", () => {
    expect(WORLD_SCENES).toEqual(
      expect.arrayContaining(["HubScene", "BarrowspireScene", "FieldScene", "MainMenuScene"]),
    );
  });
});

// Phaser 4.2.1's scene statuses (scene/const.js) and what its SceneManager does with them.
const INIT = 1;
const LOADING = 3;
const RUNNING = 5;
const SHUTDOWN = 8;

/**
 * A scene manager as Phaser 4.2.1's treats a world scene: `isActive` is RUNNING only
 * (Systems.isActive); `stop` shuts down anything not already SHUTDOWN (SceneManager.stop); `start`
 * on a scene START..CREATING lets it continue and drops the new data, on one RUNNING..SLEEPING
 * shuts it down and starts it again, otherwise starts it (SceneManager.start). A started world
 * scene sits LOADING while its art downloads. A scene the game booted and never started is INIT
 * (`Systems.init` sets it at boot), which `inFlight` counts, so the switch stops it too: harmless,
 * it has nothing to let go of.
 */
function sceneManager(statuses: Record<string, number>) {
  const log: string[] = [];
  const data: Record<string, unknown> = {};
  const status = (key: string) => statuses[key] ?? INIT;
  return {
    log,
    data,
    statuses,
    getScene: (key: string) => ({ sys: { settings: { status: status(key) } } }),
    isActive: (key: string) => status(key) === RUNNING,
    stop(key: string) {
      if (status(key) === SHUTDOWN) return;
      statuses[key] = SHUTDOWN;
      log.push(`stop ${key}`);
    },
    start(key: string, startData?: object) {
      const s = status(key);
      if (s >= 2 && s <= 4) return void log.push(`ignored start ${key}`);
      if (s >= RUNNING && s <= 7) log.push(`restart ${key}`);
      else log.push(`start ${key}`);
      statuses[key] = LOADING;
      data[key] = startData;
    },
  };
}

/** A verdict on every world_entered: an arrival, as with nothing kept. */
const everyArrival = { isArrival: () => true };

describe("switchWorld while a world scene is still loading (FS-C4JWH Edge States: a world switch mid-download)", () => {
  it("should stop the run that is still downloading its creatures when the hub is entered", () => {
    const scenes = sceneManager({ MainMenuScene: SHUTDOWN, HubScene: SHUTDOWN, BarrowspireScene: LOADING, FieldScene: SHUTDOWN });

    switchWorld(scenes, { world_type: "hub" } as WorldEnteredPayload, everyArrival);

    expect(scenes.log).toEqual(["stop BarrowspireScene", "start HubScene"]);
  });

  it("should restart a field still loading for another field, with the new field's data", () => {
    const scenes = sceneManager({ MainMenuScene: SHUTDOWN, HubScene: SHUTDOWN, BarrowspireScene: SHUTDOWN, FieldScene: LOADING });

    switchWorld(scenes, { world_type: "field", field: "gentle_meadows" } as WorldEnteredPayload, everyArrival);

    expect(scenes.log).toEqual(["stop FieldScene", "start FieldScene"]);
    expect(scenes.data.FieldScene).toMatchObject({ field: "gentle_meadows" });
  });

  it("should restart a running world it is sent to again, and stop the other running one", () => {
    const scenes = sceneManager({ MainMenuScene: SHUTDOWN, HubScene: RUNNING, BarrowspireScene: RUNNING, FieldScene: SHUTDOWN });

    switchWorld(scenes, { world_type: "run", session_id: "run-b" } as WorldEnteredPayload, everyArrival);

    expect(scenes.log).toEqual(["stop HubScene", "restart BarrowspireScene"]);
    expect(scenes.data.BarrowspireScene).toMatchObject({ sessionID: "run-b" });
  });

  it("should stop the world scenes the game booted but never started (INIT), and leave a stopped one alone", () => {
    // the first world after the menu: every other world scene is still as the game booted it
    const scenes = sceneManager({ MainMenuScene: RUNNING, FieldScene: SHUTDOWN });

    switchWorld(scenes, { world_type: "hub" } as WorldEnteredPayload, everyArrival);

    expect(scenes.log).toEqual(["stop MainMenuScene", "stop HubScene", "stop BarrowspireScene", "start HubScene"]);
  });
});

// FS-PQ2TW R8; ADR-0075 Decision 4. I-PQ2TW-2: the arrival is decided once, at the world switch,
// and reaches the scene with its start.
describe("switchWorld hands the scene its arrival (FS-PQ2TW R5–R8)", () => {
  const stopped = () => sceneManager({ MainMenuScene: SHUTDOWN, HubScene: SHUTDOWN, BarrowspireScene: SHUTDOWN, FieldScene: SHUTDOWN });

  it.each([true, false])("should start the world with arrival %s, beside its session and field, asking once", (verdict) => {
    const scenes = stopped();
    const payload: WorldEnteredPayload = { world_type: "field", session_id: "field-a", field: "forlorn_fen" };
    const asked: WorldEnteredPayload[] = [];

    switchWorld(scenes, payload, { isArrival: (p) => (asked.push(p), verdict) });

    expect(asked).toEqual([payload]);
    expect(scenes.data.FieldScene).toEqual({ sessionID: "field-a", field: "forlorn_fen", arrival: verdict });
  });

  // a crossing between linked fields (FS-JMQ16 §H R32, D25): the running field scene starts again
  // for the next field, and its card plays
  it("should restart the running field for the next field, as an arrival", () => {
    const scenes = sceneManager({ MainMenuScene: SHUTDOWN, HubScene: SHUTDOWN, BarrowspireScene: SHUTDOWN, FieldScene: SHUTDOWN });
    const places = keptPlaces(() => undefined);
    switchWorld(scenes, { world_type: "field", session_id: "room-1", field: "dev_test_room" }, places);
    scenes.statuses.FieldScene = RUNNING;
    scenes.log.length = 0;

    switchWorld(scenes, { world_type: "field", session_id: "cellar-1", field: "dev_cellar_1" }, places);

    expect(scenes.log).toEqual(["restart FieldScene"]);
    expect(scenes.data.FieldScene).toEqual({ sessionID: "cellar-1", field: "dev_cellar_1", arrival: true });
  });

  it("should start the same town again as a return, and the town after a run as an arrival", () => {
    const scenes = stopped();
    const places = keptPlaces(() => undefined);
    const town: WorldEnteredPayload = { world_type: "hub", session_id: "hub-a" };

    switchWorld(scenes, town, places);
    expect(scenes.data.HubScene).toMatchObject({ arrival: true });
    switchWorld(scenes, town, places);
    expect(scenes.data.HubScene).toMatchObject({ arrival: false });
    switchWorld(scenes, { world_type: "run", session_id: "run-a" }, places);
    expect(scenes.data.BarrowspireScene).toMatchObject({ sessionID: "run-a", arrival: true });
    switchWorld(scenes, town, places);
    expect(scenes.data.HubScene).toMatchObject({ arrival: true });
  });
});

// FS-PQ2TW R39; ADR-0075 Consequences: a world added later cannot come without the card. Each world
// scene's create plays its arrival through the shared card (sceneCreate.test.ts); this pins that the
// walk there reaches every scene a world is drawn by. The main menu is not a world.
describe("every world scene hands its arrival to the shared card (FS-PQ2TW R39)", () => {
  const worlds = WORLD_SCENES.filter((key) => key !== "MainMenuScene");

  it("should walk every scene a world is drawn by", () => {
    expect(worlds).toEqual(expect.arrayContaining(Object.values(WorldType).map(sceneFor)));
    expect([...worlds].sort()).toEqual(["BarrowspireScene", "FieldScene", "HubScene"]);
  });
});
