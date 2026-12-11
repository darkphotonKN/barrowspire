import { describe, expect, it } from "vitest";
import type { KeyValueStore } from "@/characters/roster";
import { TRACK_CAP, TRACKER_FOLDED_KEY, createQuestTrackStore, trackedQuestsKey } from "./questTrackStore";

// FS-VHYYH §G (owner 2026-12-11, at the browser check): the tracked quests, the client's own choice of at most
// three held quests shown on the screen, kept in this browser per character with the tracker's fold.

function memory(start: Record<string, string> = {}): KeyValueStore & { held: Record<string, string> } {
  const held = { ...start };
  return {
    held,
    getItem: (k) => held[k] ?? null,
    setItem: (k, v) => void (held[k] = v),
    removeItem: (k) => void delete held[k],
  };
}

function tracking(storage = memory(), character: { id: string | null } = { id: "c1" }) {
  const store = createQuestTrackStore({ storage: () => storage, character: () => character.id });
  return { store, storage, character, state: () => store.getState() };
}

describe("the tracked quests (FS-VHYYH, owner 2026-12-11)", () => {
  it("should track a newly accepted quest while fewer than three are tracked, in the log's order", () => {
    const t = tracking();
    t.state().sync(["a"]);
    t.state().sync(["a", "b"]);
    t.state().sync(["a", "b", "c", "d"]);
    expect(TRACK_CAP).toBe(3);
    expect(t.state().tracked).toEqual(["a", "b", "c"]);
  });

  it("should not track again a held quest the player stopped tracking", () => {
    const t = tracking();
    t.state().sync(["a", "b"]);
    t.state().toggle("a");
    t.state().sync(["a", "b"]);
    expect(t.state().tracked).toEqual(["b"]);
  });

  it("should stop tracking a quest that leaves the log, and track it anew should it be accepted again", () => {
    const t = tracking();
    t.state().sync(["a", "b"]);
    t.state().sync(["b"]);
    expect(t.state().tracked).toEqual(["b"]);
    t.state().sync(["a", "b"]);
    expect(t.state().tracked).toEqual(["a", "b"]);
  });

  it("should tick a fourth quest only once one of three is let go", () => {
    const t = tracking();
    t.state().sync(["a", "b", "c", "d"]);
    t.state().toggle("d");
    expect(t.state().tracked).toEqual(["a", "b", "c"]);
    t.state().toggle("b");
    t.state().toggle("d");
    expect(t.state().tracked).toEqual(["a", "c", "d"]);
  });

  it("should tick no quest the log does not hold", () => {
    const t = tracking();
    t.state().sync(["a"]);
    t.state().toggle("a");
    t.state().toggle("zzz");
    expect(t.state().tracked).toEqual([]);
  });

  it("should remember each character's tracked quests in this browser", () => {
    const storage = memory();
    const character = { id: "c1" as string | null };
    const first = tracking(storage, character);
    first.state().sync(["a", "b"]);
    first.state().toggle("a");
    expect(JSON.parse(storage.held[trackedQuestsKey("c1")])).toMatchObject({ tracked: ["b"] });

    // a new page: the same character reads what it kept, the quest it let go still untracked
    const again = tracking(storage, character);
    again.state().sync(["a", "b"]);
    expect(again.state().tracked).toEqual(["b"]);

    // another character keeps its own
    character.id = "c2";
    again.state().sync(["x"]);
    expect(again.state().tracked).toEqual(["x"]);
    expect(storage.held[trackedQuestsKey("c1")]).toBeDefined();
    expect(JSON.parse(storage.held[trackedQuestsKey("c2")])).toMatchObject({ tracked: ["x"] });
  });

  it("should read a kept record that is not one as none, and keep nothing where storage refuses", () => {
    const t = tracking(memory({ [trackedQuestsKey("c1")]: "not json" }));
    t.state().sync(["a"]);
    expect(t.state().tracked).toEqual(["a"]);
    const refusing: KeyValueStore = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {},
    };
    const blocked = createQuestTrackStore({ storage: () => refusing, character: () => "c1" });
    blocked.getState().sync(["a"]);
    blocked.getState().fold();
    expect(blocked.getState().tracked).toEqual(["a"]);
    expect(blocked.getState().folded).toBe(true);
  });

  it("should fold and unfold the tracker, remembered in this browser", () => {
    const storage = memory();
    const t = tracking(storage);
    expect(t.state().folded).toBe(false);
    t.state().fold();
    expect(t.state().folded).toBe(true);
    expect(tracking(storage).state().folded).toBe(true);
    t.state().fold();
    expect(storage.held[TRACKER_FOLDED_KEY]).toBe("0");
  });

  it("should write nothing as the same quests are heard again", () => {
    const storage = memory();
    const writes: string[] = [];
    const counted = { ...storage, setItem: (k: string, v: string) => void (writes.push(k), storage.setItem(k, v)) };
    const store = createQuestTrackStore({ storage: () => counted, character: () => "c1" });
    store.getState().sync(["a"]);
    const before = store.getState();
    store.getState().sync(["a"]);
    expect(writes).toHaveLength(1);
    expect(store.getState()).toBe(before);
  });

  it("should track nothing with no character seated", () => {
    const t = tracking(memory(), { id: null });
    t.state().sync(["a"]);
    expect(t.state().tracked).toEqual([]);
  });
});
