import { describe, expect, it } from "vitest";
import type { CharacterChoices } from "@/data/classDefaults";
import { ApiError } from "@/utils/apiError";
import {
  ACTIVE_CHARACTER_KEY,
  LEGACY_SLOTS_KEY,
  type KeyValueStore,
  type ServerCharacter,
} from "@/characters/roster";
import { createGameStore, type CharacterApi } from "./gameStore";

const apiError = (status: number, code: string) =>
  new ApiError({ status, code, detail: "server prose", errors: [] });

function memoryStorage(seed: Record<string, string> = {}) {
  const data: Record<string, string> = { ...seed };
  const storage: KeyValueStore = {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = v;
    },
    removeItem: (k) => {
      delete data[k];
    },
  };
  return { storage, data };
}

let minted = 0;
const server = (name: string, cls = "warrior"): ServerCharacter => ({
  id: `00000000-0000-4000-8000-${String(++minted).padStart(12, "0")}`,
  name,
  class: cls,
  level: 1,
  experience: 0,
  levelFloor: 0,
  nextLevelAt: 100,
  createdAt: "2026-10-08T12:00:00Z",
  race: "human",
  gender: "male",
  appearance: { hairstyle: 0, hairColour: 2, skinShade: 1 },
});

/** A gateway over an in-memory list of the member's characters. */
function fakeApi(existing: ServerCharacter[] = []) {
  const calls: string[] = [];
  const choices: CharacterChoices[] = [];
  let failNext: Error | undefined;
  const api: CharacterApi = {
    listCharacters: async () => {
      calls.push("list");
      return [...existing];
    },
    createCharacter: async (name, className, chosen) => {
      calls.push(`create ${name}`);
      choices.push(chosen);
      if (failNext) {
        const e = failNext;
        failNext = undefined;
        throw e;
      }
      const c = server(name, className);
      existing.push(c);
      return c;
    },
    deleteCharacter: async (id) => {
      calls.push(`delete ${id}`);
      if (failNext) {
        const e = failNext;
        failNext = undefined;
        throw e;
      }
      const i = existing.findIndex((c) => c.id === id);
      if (i === -1) throw apiError(404, "NOT_FOUND");
      existing.splice(i, 1);
    },
  };
  return { api, calls, choices, existing, fail: (e: Error) => (failNext = e) };
}

describe("gameStore world (FS-X2F2H §Requirements 55)", () => {
  it("keeps the field id a field's world_entered names, and drops it for any other world", () => {
    const { api } = fakeApi();
    const { storage } = memoryStorage();
    const store = createGameStore({ api, storage: () => storage });

    store.getState().setWorld("meadows-1", "field", "gentle_meadows");
    expect(store.getState()).toMatchObject({
      sessionId: "meadows-1",
      worldType: "field",
      fieldId: "gentle_meadows",
    });

    store.getState().setWorld("hub-1", "hub");
    expect(store.getState()).toMatchObject({ sessionId: "hub-1", worldType: "hub", fieldId: null });
  });
});

// FS-JMQ16 §H R35b, §G R30d (I-JMQ16-7): a field's walls ride its world_entered and the store keeps
// them for the field scene, as it keeps a run's floor map.
describe("gameStore field walls (FS-JMQ16 §H R35b)", () => {
  const wall = (id: string) => ({ entity_id: id, position: { x: 10, y: 20 }, width: 40, height: 30 });
  const store = () => {
    const { api } = fakeApi();
    const { storage } = memoryStorage();
    return createGameStore({ api, storage: () => storage });
  };

  it("keeps each field arrival's walls and lets them go in any other world", () => {
    const s = store();
    expect(s.getState().fieldWalls).toEqual([]);

    s.getState().setWorld("a-1", "field", "gentle_meadows", [wall("a")]);
    expect(s.getState().fieldWalls).toEqual([wall("a")]);
    s.getState().setWorld("b-1", "field", "forlorn_fen", [wall("b")]);
    expect(s.getState().fieldWalls).toEqual([wall("b")]);

    s.getState().setWorld("hub-1", "hub");
    expect(s.getState().fieldWalls).toEqual([]);
    s.getState().setWorld("a-1", "field", "gentle_meadows", [wall("a")]);
    s.getState().setWorld("run-1", "run");
    expect(s.getState().fieldWalls).toEqual([]);
  });

  it("keeps none from a field world_entered without walls, or with walls that are not a list", () => {
    const s = store();
    s.getState().setWorld("a-1", "field", "gentle_meadows", [wall("a")]);
    s.getState().setWorld("a-1", "field", "gentle_meadows");
    expect(s.getState().fieldWalls).toEqual([]);
    s.getState().setWorld("a-1", "field", "gentle_meadows", "nope" as unknown as []);
    expect(s.getState().fieldWalls).toEqual([]);
  });
});

describe("gameStore characters (FS-BDA7X req 39-40)", () => {
  it("should load the server list and pick the oldest when none is active", async () => {
    const a = server("Aldric");
    const { api } = fakeApi([a]);
    const { storage } = memoryStorage();
    const store = createGameStore({ api, storage: () => storage });

    await store.getState().loadCharacters();

    expect(store.getState().rosterStatus).toBe("ready");
    expect(store.getState().characters.map((c) => c.id)).toEqual([a.id]);
    expect(store.getState().getActiveCharacter()?.id).toBe(a.id);
  });

  it("should import once when two loads race", async () => {
    const { api, calls } = fakeApi();
    const { storage } = memoryStorage({
      [LEGACY_SLOTS_KEY]: JSON.stringify([
        {
          id: "char_a",
          name: "Aldric",
          className: "warrior",
          level: 1,
          createdAt: 1,
        },
      ]),
    });
    const store = createGameStore({ api, storage: () => storage });

    await Promise.all([
      store.getState().loadCharacters(),
      store.getState().loadCharacters(),
    ]);

    expect(calls.filter((c) => c.startsWith("create"))).toEqual([
      "create Aldric",
    ]);
    expect(store.getState().characters).toHaveLength(1);
  });

  it("should hand the import's notices to the menu once", async () => {
    const { api, fail } = fakeApi();
    fail(apiError(409, "ALREADY_EXISTS"));
    const { storage } = memoryStorage({
      [LEGACY_SLOTS_KEY]: JSON.stringify([
        {
          id: "char_a",
          name: "Aldric",
          className: "warrior",
          level: 1,
          createdAt: 1,
        },
      ]),
    });
    const store = createGameStore({ api, storage: () => storage });

    await store.getState().loadCharacters();

    expect(store.getState().takeRosterNotices()).toHaveLength(1);
    expect(store.getState().takeRosterNotices()).toEqual([]);
  });

  it("should say the roster is unreachable when the list fails, and keep no characters", async () => {
    const { api } = fakeApi();
    api.listCharacters = async () => {
      throw apiError(503, "SERVICE_UNAVAILABLE");
    };
    const { storage } = memoryStorage();
    const store = createGameStore({ api, storage: () => storage });

    await store.getState().loadCharacters();

    expect(store.getState().rosterStatus).toBe("unreachable");
    expect(store.getState().getActiveCharacter()).toBeNull();
  });

  it("should remember only the chosen character's id", async () => {
    const a = server("Aldric");
    const b = server("Brynn");
    const { api } = fakeApi([a, b]);
    const { storage, data } = memoryStorage();
    const store = createGameStore({ api, storage: () => storage });
    await store.getState().loadCharacters();

    store.getState().selectCharacter(b.id);

    expect(store.getState().getActiveCharacter()?.id).toBe(b.id);
    expect(data).toEqual({ [ACTIVE_CHARACTER_KEY]: b.id });

    // A fresh store (a reload) comes back to the same character.
    const reloaded = createGameStore({ api, storage: () => storage });
    await reloaded.getState().loadCharacters();
    expect(reloaded.getState().getActiveCharacter()?.id).toBe(b.id);
  });

  it("should ignore a selection the roster does not hold", async () => {
    const a = server("Aldric");
    const { api } = fakeApi([a]);
    const { storage } = memoryStorage();
    const store = createGameStore({ api, storage: () => storage });
    await store.getState().loadCharacters();

    store.getState().selectCharacter("char_old");

    expect(store.getState().activeCharacterId).toBe(a.id);
  });

  it("should create on the server and make the new character active", async () => {
    const { api, calls } = fakeApi([server("Aldric")]);
    const { storage, data } = memoryStorage();
    const store = createGameStore({ api, storage: () => storage });
    await store.getState().loadCharacters();

    const made = await store.getState().createCharacter("Brynn", "archer");

    expect(calls).toContain("create Brynn");
    expect(made.className).toBe("archer");
    expect(store.getState().characters.map((c) => c.name)).toEqual([
      "Aldric",
      "Brynn",
    ]);
    expect(store.getState().activeCharacterId).toBe(made.id);
    expect(data[ACTIVE_CHARACTER_KEY]).toBe(made.id);
  });

  it("should send the class's defaults when no choices are given (FS-KHVYR R10, R29)", async () => {
    const { api, choices } = fakeApi();
    const { storage } = memoryStorage();
    const store = createGameStore({ api, storage: () => storage });

    await store.getState().createCharacter("Brynn", "archer");

    expect(choices).toEqual([
      { race: "human", gender: "female", appearance: { hairstyle: 1, hairColour: 2, skinShade: 1 } },
    ]);
  });

  it("should send the choices it is given", async () => {
    const { api, choices } = fakeApi();
    const { storage } = memoryStorage();
    const store = createGameStore({ api, storage: () => storage });
    const orc: CharacterChoices = {
      race: "orc",
      gender: "female",
      appearance: { hairstyle: 2, hairColour: 3, skinShade: 2 },
    };

    await store.getState().createCharacter("Ursa", "warrior", orc);

    expect(choices).toEqual([orc]);
  });

  it("should let a taken name's refusal reach the caller and change nothing", async () => {
    const { api, fail } = fakeApi();
    fail(apiError(409, "ALREADY_EXISTS"));
    const { storage } = memoryStorage();
    const store = createGameStore({ api, storage: () => storage });

    const err = await store
      .getState()
      .createCharacter("Aldric", "warrior")
      .catch((e) => e);

    expect(err).toBeInstanceOf(ApiError);
    expect(store.getState().characters).toEqual([]);
  });

  it("should delete on the server and move the active character to the oldest left", async () => {
    const a = server("Aldric");
    const b = server("Brynn");
    const { api, existing } = fakeApi([a, b]);
    const { storage, data } = memoryStorage();
    const store = createGameStore({ api, storage: () => storage });
    await store.getState().loadCharacters();
    store.getState().selectCharacter(b.id);

    await store.getState().deleteCharacter(b.id);

    expect(existing.map((c) => c.id)).toEqual([a.id]);
    expect(store.getState().characters.map((c) => c.id)).toEqual([a.id]);
    expect(data[ACTIVE_CHARACTER_KEY]).toBe(a.id);
  });

  it("should treat a delete answered 404 as already gone", async () => {
    const a = server("Aldric");
    const { api, existing } = fakeApi([a]);
    const { storage, data } = memoryStorage();
    const store = createGameStore({ api, storage: () => storage });
    await store.getState().loadCharacters();
    existing.length = 0; // deleted from another tab

    await store.getState().deleteCharacter(a.id);

    expect(store.getState().characters).toEqual([]);
    expect(data[ACTIVE_CHARACTER_KEY]).toBeUndefined();
  });

  it("should keep the character when the delete fails otherwise", async () => {
    const a = server("Aldric");
    const { api, fail } = fakeApi([a]);
    const { storage } = memoryStorage();
    const store = createGameStore({ api, storage: () => storage });
    await store.getState().loadCharacters();
    fail(apiError(503, "SERVICE_UNAVAILABLE"));

    await expect(store.getState().deleteCharacter(a.id)).rejects.toBeInstanceOf(
      ApiError,
    );
    expect(store.getState().characters.map((c) => c.id)).toEqual([a.id]);
  });
});

describe("gameStore the Confessor's resets landed (FS-8RZ51 § Change: Reset price by points spent, P16)", () => {
  it("should count each reset landed, from none", () => {
    const { api } = fakeApi();
    const { storage } = memoryStorage();
    const store = createGameStore({ api, storage: () => storage });
    expect(store.getState().resetsLanded).toBe(0);

    store.getState().resetLanded();
    store.getState().resetLanded();

    expect(store.getState().resetsLanded).toBe(2);
  });
});

describe("gameStore the active character's specialization (FS-8RZ51 § Change: A reset at the Confessor, U36)", () => {
  it("should take the state's specialization onto the active character alone, gone when the state has none", async () => {
    const a: ServerCharacter = { ...server("Aldric"), specialization: "berserker" };
    const b: ServerCharacter = { ...server("Brynn", "archer"), specialization: "hunter" };
    const { api } = fakeApi([a, b]);
    const { storage } = memoryStorage({ [ACTIVE_CHARACTER_KEY]: a.id });
    const store = createGameStore({ api, storage: () => storage });
    await store.getState().loadCharacters();

    store.getState().takeSpecialization(undefined);

    expect(store.getState().getActiveCharacter()).not.toHaveProperty("specialization");
    expect(store.getState().characters.find((c) => c.id === b.id)?.specialization).toBe("hunter");

    store.getState().takeSpecialization("guardian");
    expect(store.getState().getActiveCharacter()?.specialization).toBe("guardian");
  });

  it("should change nothing with no active character", () => {
    const { api } = fakeApi();
    const { storage } = memoryStorage();
    const store = createGameStore({ api, storage: () => storage });
    const before = store.getState().characters;
    store.getState().takeSpecialization(undefined);
    expect(store.getState().characters).toBe(before);
  });

  it.each([
    ["the same specialization", "berserker", "berserker"],
    ["none, as before", undefined, undefined],
  ] as const)("should change nothing when the state says %s: every own state is taken, so no news is no write", async (_why, had, says) => {
    const a: ServerCharacter = { ...server("Aldric"), ...(had ? { specialization: had } : {}) };
    const { api } = fakeApi([a]);
    const { storage } = memoryStorage({ [ACTIVE_CHARACTER_KEY]: a.id });
    const store = createGameStore({ api, storage: () => storage });
    await store.getState().loadCharacters();
    const before = store.getState().characters;
    store.getState().takeSpecialization(says);
    expect(store.getState().characters).toBe(before);
  });
});

describe("gameStore floor map (FS-KE075 §H.40)", () => {
  const map = (session_id: string, floor: number, width = 1440) => ({
    session_id,
    floor,
    width,
    height: 960,
    walls: [{ house_id: "h1", entity_id: `w${floor}`, position: { x: 0, y: 0 }, width: 200, height: 20 }],
  });
  const store = () => {
    const { api } = fakeApi();
    const { storage } = memoryStorage();
    const s = createGameStore({ api, storage: () => storage });
    s.getState().setWorld("run-1", "run");
    return s;
  };

  it("holds no map until one comes", () => {
    expect(store().getState().floorMap).toBeNull();
  });

  it("keeps the latest map, the next floor's after the first", () => {
    const s = store();
    s.getState().receiveFloorMap(map("run-1", 1));
    s.getState().receiveFloorMap(map("run-1", 2));
    expect(s.getState().floorMap).toEqual(map("run-1", 2));
  });

  it("ignores a map for a lower floor of the run than the one held", () => {
    const s = store();
    s.getState().receiveFloorMap(map("run-1", 2));
    s.getState().receiveFloorMap(map("run-1", 1));
    expect(s.getState().floorMap?.floor).toBe(2);
  });

  // FS-2A6D8 §G R38 (I-2A6D8-4): by the floor change, either way, once the server sends it
  it("keeps a lower floor's map from a later floor change (the stairs down), and drops one from an earlier floor change", () => {
    const s = store();
    s.getState().receiveFloorMap({ ...map("run-1", 3), floor_change: 2 });
    const below = { ...map("run-1", 2), floor_change: 3 };
    s.getState().receiveFloorMap(below);
    expect(s.getState().floorMap).toBe(below);

    s.getState().receiveFloorMap({ ...map("run-1", 3), floor_change: 2 });
    expect(s.getState().floorMap).toBe(below);
  });

  it("takes the same floor's map again (an answer to request_floor_map)", () => {
    const s = store();
    const first = map("run-1", 2);
    s.getState().receiveFloorMap(first);
    const again = map("run-1", 2);
    s.getState().receiveFloorMap(again);
    expect(s.getState().floorMap).toBe(again);
  });

  it("takes another run's map whatever its floor, once that run is the world entered", () => {
    const s = store();
    s.getState().receiveFloorMap(map("run-1", 3));
    s.getState().setWorld("run-2", "run");
    s.getState().receiveFloorMap(map("run-2", 1));
    expect(s.getState().floorMap).toEqual(map("run-2", 1));
  });

  it("ignores a map for another session than the world entered (FS-KE075 §H.40, review L12)", () => {
    const s = store();
    s.getState().receiveFloorMap(map("run-1", 2));
    s.getState().receiveFloorMap(map("run-2", 3));
    expect(s.getState().floorMap).toEqual(map("run-1", 2));
  });

  it("lets the map go when the player enters another world, and keeps it on a reconnect to the same run", () => {
    const s = store();
    s.getState().receiveFloorMap(map("run-1", 2));
    s.getState().setWorld("run-1", "run");
    expect(s.getState().floorMap?.floor).toBe(2);
    s.getState().setWorld("hub-1", "hub");
    expect(s.getState().floorMap).toBeNull();
  });
});
