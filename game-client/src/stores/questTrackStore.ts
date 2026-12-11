/**
 * The tracked quests (FS-VHYYH §G, owner 2026-12-11; game-client CONTEXT "Tracked quest"): the held quests
 * the player chose to keep on the screen in the quest tracker, at most three, and whether the tracker is
 * folded. The client's own UI state, never the quest store's and never sent: kept in this browser, the
 * tracked quests per character, the fold for every character.
 *
 * `sync` hears the log's quests as the quest list changes (the log's order, void quests left out): a quest
 * that left the log stops being tracked, and a quest newly held is tracked while fewer than three are. Which
 * quests it has already seen held is kept with the tracked ones, so a quest the player let go is not tracked
 * again on the next page load, while one abandoned and accepted again is new again. `toggle` is the log's
 * Track control: a held quest ticked while fewer than three are tracked, or let go.
 *
 * Every read and write of storage is guarded: a record that is not one reads as none, and a storage that
 * refuses keeps nothing, the choice lasting the page. The UI scene makes the app's one, for the character the
 * game store has seated, and hands it to the quest log and the quest tracker.
 */

import { createStore, type StoreApi } from "zustand";
import type { KeyValueStore } from "@/characters/roster";

/** At most this many quests are tracked. */
export const TRACK_CAP = 3;
/** Where this browser keeps a character's tracked quests. */
export const trackedQuestsKey = (characterId: string) => `barrowspire_tracked_quests:${characterId}`;
/** Where this browser keeps the tracker's fold. */
export const TRACKER_FOLDED_KEY = "barrowspire_quest_tracker_folded";

export interface QuestTrackState {
  /** The character the tracked quests are read for; none before one is seated. */
  character: string | null;
  /** The tracked quests, in the log's order. */
  tracked: string[];
  /** The quests held at the last sync: a held quest not among them is newly accepted. */
  known: string[];
  /** The tracker folded to its header. */
  folded: boolean;
  /** The log's quests now, in its order: tracking follows them. */
  sync: (held: readonly string[]) => void;
  /** The log's Track control on a held quest: ticked while fewer than three are tracked, or let go. */
  toggle: (questId: string) => void;
  /** The tracker's header pressed: folded, or unfolded. */
  fold: () => void;
}

export interface QuestTrackDeps {
  /** Read lazily: there is no localStorage while Next renders on the server. */
  storage: () => KeyValueStore | null;
  /** The character seated now. */
  character: () => string | null;
}

interface Kept {
  tracked: string[];
  known: string[];
}

const NONE: Kept = { tracked: [], known: [] };

const isIds = (v: unknown): v is string[] => Array.isArray(v) && v.every((id) => typeof id === "string");

function readKept(storage: QuestTrackDeps["storage"], character: string): Kept {
  try {
    const raw = storage()?.getItem(trackedQuestsKey(character));
    if (!raw) return NONE;
    const kept: unknown = JSON.parse(raw);
    if (typeof kept !== "object" || kept === null) return NONE;
    const { tracked, known } = kept as Record<string, unknown>;
    return isIds(tracked) && isIds(known) ? { tracked, known } : NONE;
  } catch {
    return NONE;
  }
}

function keep(storage: QuestTrackDeps["storage"], character: string, kept: Kept): void {
  try {
    storage()?.setItem(trackedQuestsKey(character), JSON.stringify(kept));
  } catch {
    // a blocked or full store keeps nothing: the choice lasts the page
  }
}

function readFolded(storage: QuestTrackDeps["storage"]): boolean {
  try {
    return storage()?.getItem(TRACKER_FOLDED_KEY) === "1";
  } catch {
    return false;
  }
}

/** The quests tracked after the log's quests are `held`: the ones that left dropped, the new ones added while there is room. */
export function nextTracked(kept: Kept, held: readonly string[]): Kept {
  const still = new Set(kept.tracked.filter((id) => held.includes(id)));
  for (const id of held) if (!kept.known.includes(id) && still.size < TRACK_CAP) still.add(id);
  return { tracked: held.filter((id) => still.has(id)), known: [...held] };
}

const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id, i) => id === b[i]);

export function createQuestTrackStore({ storage, character }: QuestTrackDeps): StoreApi<QuestTrackState> {
  return createStore<QuestTrackState>()((set, get) => {
    /** The seated character's record, read again as the character changes. */
    const current = (): (Kept & { character: string }) | null => {
      const id = character();
      if (!id) return null;
      const state = get();
      return id === state.character ? { character: id, tracked: state.tracked, known: state.known } : { character: id, ...readKept(storage, id) };
    };
    const commit = (id: string, kept: Kept) => {
      set({ character: id, tracked: kept.tracked, known: kept.known });
      keep(storage, id, kept);
    };
    return {
      character: null,
      tracked: [],
      known: [],
      folded: readFolded(storage),
      sync: (held) => {
        const now = current();
        if (!now) return;
        const next = nextTracked(now, held);
        // a progress tick leaves the held quests as they were: nothing set, nothing written
        if (now.character === get().character && same(next.tracked, now.tracked) && same(next.known, now.known)) return;
        commit(now.character, next);
      },
      toggle: (questId) => {
        const now = current();
        if (!now || !now.known.includes(questId)) return;
        const on = now.tracked.includes(questId);
        if (!on && now.tracked.length >= TRACK_CAP) return;
        const tracked = on ? now.tracked.filter((id) => id !== questId) : now.known.filter((id) => id === questId || now.tracked.includes(id));
        commit(now.character, { tracked, known: now.known });
      },
      fold: () => {
        const folded = !get().folded;
        set({ folded });
        try {
          storage()?.setItem(TRACKER_FOLDED_KEY, folded ? "1" : "0");
        } catch {
          // kept for the page only
        }
      },
    };
  });
}
