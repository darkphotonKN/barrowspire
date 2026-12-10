/**
 * What a world reads of the quest store (FS-VHYYH R58; ADR-0085 D2): the quest list as it stands, and
 * word when it changes. The quest marks (R54) read it through this, so a world's Phaser-free pieces are
 * tested over a fake list rather than the app's store.
 */

import { useQuestStore, type QuestListView, type QuestStoreState } from "@/stores/questStore";
import type { StoreApi } from "zustand";

export interface QuestsPort {
  /** The quest list as the server last sent it. */
  view(): QuestListView;
  /** Calls `listener` on every change to it; the returned function stops. */
  subscribe(listener: () => void): () => void;
}

/** The app's quest store as a world reads it. */
export function questsPort(store: StoreApi<QuestStoreState> = useQuestStore): QuestsPort {
  return {
    view: () => store.getState(),
    subscribe: (listener) => store.subscribe(() => listener()),
  };
}
