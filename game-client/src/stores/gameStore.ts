import { createStore, type StoreApi } from "zustand";
import { classDefaults, type CharacterChoices } from "@/data/classDefaults";
import { ClassKey } from "@/data/classLore";
import { WorldType, type FieldId } from "@/assets/types/client";
import type { FloorMap, WallState } from "@/types/gameState";
import { lateFrame } from "@/ui/floor";
import { apiClient } from "@/utils/api";
import { ApiError } from "@/utils/apiError";
import {
  fromServer,
  loadRoster,
  rememberActive,
  type Character,
  type KeyValueStore,
  type RosterApi,
} from "@/characters/roster";

export type { Character } from "@/characters/roster";

/** What the store needs from the gateway's character routes (FS-BDA7X req 39). */
export interface CharacterApi extends RosterApi {
  deleteCharacter(characterId: string): Promise<void>;
}

export interface GameStoreDeps {
  api: CharacterApi;
  /** Read lazily: there is no localStorage while Next renders on the server. */
  storage: () => KeyValueStore;
}

/**
 * Where the roster stands: not read yet, being read, read, or unreadable (the gateway or
 * character-service is down). Only `ready` means an empty roster is really empty.
 */
export type RosterStatus = "idle" | "loading" | "ready" | "unreachable";

interface GameState {
  /** The world the player is currently in, or null before entering one. */
  sessionId: string | null;
  worldType: WorldType | null;
  /** Which field, while the world is a field; null otherwise (FS-X2F2H §Requirements 55). */
  fieldId: FieldId | null;

  /**
   * The run floor's map the server last sent (FS-KE075 §H.40), kept here rather than in the run
   * scene so a map that arrives before the scene's `create` is not lost. Null before one comes,
   * and once the player is in another world.
   */
  floorMap: FloorMap | null;

  /**
   * The field's walls its `world_entered` carried (FS-JMQ16 §H R35b, §G R30d), kept here as the run's
   * floor map is, so the field scene draws them as it starts whatever state reaches it first. No
   * state carries a field's walls. Empty in any other world.
   */
  fieldWalls: readonly WallState[];

  /** The member's live characters, oldest first, from the server. */
  characters: Character[];
  /** Always one of `characters`' ids, or null when there are none. */
  activeCharacterId: string | null;
  rosterStatus: RosterStatus;
  /** Notices from the last load (a local character whose name was taken), not yet shown. */
  rosterNotices: string[];

  /**
   * Set together: the world's id is meaningless without knowing its kind (and a field's id and
   * walls). Walls that are not a list are kept as none.
   */
  setWorld: (id: string, worldType: WorldType, fieldId?: FieldId, walls?: readonly WallState[]) => void;
  /**
   * Keeps a floor map: the latest, unless it is for another session than the world entered, or
   * late: from an earlier floor change than the one held, whatever its floor (FS-2A6D8 §G R38); from an
   * older server, which sends no floor_change, a lower floor.
   */
  receiveFloorMap: (map: FloorMap) => void;
  /** Reads the roster from the server, importing any local-only characters first (req 40). */
  loadCharacters: () => Promise<void>;
  selectCharacter: (id: string) => void;
  /**
   * Creates on the server and makes it active. Throws the gateway's ApiError (409: name taken).
   * Without choices the class's defaults are sent (FS-KHVYR R10), as the creator's starting picks.
   */
  createCharacter: (
    name: string,
    className: ClassKey,
    choices?: CharacterChoices,
  ) => Promise<Character>;
  /** Deletes on the server. Throws the gateway's ApiError, except 404 (already gone). */
  deleteCharacter: (id: string) => Promise<void>;
  /** The pending notices, handed over once. */
  takeRosterNotices: () => string[];
  getActiveCharacter: () => Character | null;
  /**
   * The active character's specialization as a state now says it, none when absent (FS-8RZ51 § Change:
   * A reset at the Confessor, U36): taken from every own state, so what reads the active character (the
   * controls panel's ability, the own look a world scene preloads) follows a path taken or unlearned.
   * The same as held already, nothing is written.
   */
  takeSpecialization: (specialization: string | undefined) => void;

  /**
   * How many of the Confessor's resets were seen landed: the town's gear reads the purse line again
   * as it rises, as it does for a gold Take (FS-8RZ51 § Change: Reset price by points spent, P16;
   * FS-7TGZ3 R9). A count, never an amount: the wallet's answer is the gold.
   */
  resetsLanded: number;
  /** The state that ends a waiting reset as landed has come (P16): the town says so, once for each. */
  resetLanded: () => void;
}

export function createGameStore({
  api,
  storage,
}: GameStoreDeps): StoreApi<GameState> {
  // One load at a time: two racing loads would each import the same local characters.
  let loading: Promise<void> | undefined;

  return createStore<GameState>()((set, get) => {
    /** Sets the active character and keeps its id locally. */
    const activate = (id: string | null) => {
      rememberActive(storage(), id);
      set({ activeCharacterId: id });
    };

    const load = async () => {
      set({ rosterStatus: "loading" });
      try {
        const roster = await loadRoster(api, storage());
        set({
          characters: roster.characters,
          activeCharacterId: roster.activeId,
          rosterStatus: "ready",
          rosterNotices: [...get().rosterNotices, ...roster.notices],
        });
      } catch (err) {
        console.error("Failed to load characters", err);
        set({ rosterStatus: "unreachable" });
      }
    };

    return {
      sessionId: null,
      worldType: null,
      fieldId: null,
      floorMap: null,
      fieldWalls: [],
      characters: [],
      activeCharacterId: null,
      rosterStatus: "idle",
      rosterNotices: [],
      resetsLanded: 0,

      setWorld: (id, worldType, fieldId, walls) =>
        set({
          sessionId: id,
          worldType,
          fieldId: worldType === "field" ? (fieldId ?? null) : null,
          fieldWalls: worldType === "field" && Array.isArray(walls) ? walls : [],
          // a map is its run's alone; a reconnect to the same run keeps it
          floorMap: id === get().sessionId ? get().floorMap : null,
        }),

      receiveFloorMap: (map) => {
        // a map is its run's alone: one for another session than the world entered is not ours
        const session = get().sessionId;
        if (session !== null && map.session_id !== session) return;
        const held = get().floorMap;
        // a late map, from before the floor change the held one came with (§H.40, FS-2A6D8 §G R38)
        if (held && held.session_id === map.session_id && lateFrame(held, map)) return;
        set({ floorMap: map });
      },

      loadCharacters: () => {
        loading ??= load().finally(() => {
          loading = undefined;
        });
        return loading;
      },

      selectCharacter: (id) => {
        if (!get().characters.some((c) => c.id === id)) return;
        activate(id);
      },

      createCharacter: async (name, className, choices = classDefaults(className)) => {
        const made = fromServer(
          await api.createCharacter(name.trim(), className, choices),
        );
        set({ characters: [...get().characters, made] });
        activate(made.id);
        return made;
      },

      deleteCharacter: async (id) => {
        try {
          await api.deleteCharacter(id);
        } catch (err) {
          if (!(err instanceof ApiError && err.status === 404)) throw err;
        }
        const characters = get().characters.filter((c) => c.id !== id);
        set({ characters });
        if (get().activeCharacterId === id) activate(characters[0]?.id ?? null);
      },

      takeRosterNotices: () => {
        const notices = get().rosterNotices;
        set({ rosterNotices: [] });
        return notices;
      },

      getActiveCharacter: () => {
        const { characters, activeCharacterId } = get();
        return characters.find((c) => c.id === activeCharacterId) ?? null;
      },

      takeSpecialization: (specialization) => {
        const { characters, activeCharacterId } = get();
        const active = characters.find((c) => c.id === activeCharacterId);
        if (!active || active.specialization === specialization) return;
        set({
          characters: characters.map((c) => {
            if (c.id !== activeCharacterId) return c;
            const { specialization: _was, ...rest } = c;
            return specialization === undefined ? rest : { ...rest, specialization };
          }),
        });
      },

      resetLanded: () => set({ resetsLanded: get().resetsLanded + 1 }),
    };
  });
}

const noStorage: KeyValueStore = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};

function browserStorage(): KeyValueStore {
  return typeof window === "undefined" ? noStorage : window.localStorage;
}

/** The app's game store. Only scenes and the socket read it, all through `getState()`. */
export const useGameStore = createGameStore({
  api: apiClient,
  storage: browserStorage,
});
