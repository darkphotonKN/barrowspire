/**
 * What a world reads of the quest store and sends of the quests (FS-VHYYH R54–R58; ADR-0085 D1, D2):
 * the quest list as it stands and word when it changes, the last refused quest command, and the
 * world-play messages a world's NPC card sends: accept, turn in and the talk report. The quest marks (R54) and
 * the dialogue rows (R55, R56) read it, so a world's Phaser-free pieces are tested over a fake list and
 * a fake socket rather than the app's.
 */

import { ActionType, type ActionMap } from "@/assets/types/client";
import { useQuestStore, type QuestStoreState } from "@/stores/questStore";
import type { StoreApi } from "zustand";

/**
 * The quest list (with the notice board's done quests, FS-S7HGK R16, and its next rollover moments, §Change X16)
 * and its last refusal, as a world reads them.
 */
export type QuestView = Pick<QuestStoreState, "held" | "available" | "board_done" | "refusal"> &
  Partial<Pick<QuestStoreState, "board_rollovers">>;

export interface QuestsPort {
  /** The quest list as the server last sent it, and the last refused quest command. */
  view(): QuestView;
  /** Calls `listener` on every change to it; the returned function stops. */
  subscribe(listener: () => void): () => void;
  /** The refusal read and done with: the card that showed it closed. */
  clearRefusal(): void;
  /**
   * `accept_quest` (R21): the quest list that follows is the answer, or a refusal (R25). The store waits on
   * it, so the answer is told from a seat's list (FS-JSMBB R23).
   */
  accept(questId: string): void;
  /** `turn_in_quest` (R24): the quest list that follows is the answer, or a refusal (R25). */
  turnIn(questId: string): void;
  /** `talk_to_npc` (R56): a quest's talk row pressed on an NPC's card. Nothing answers it. */
  talked(npcId: string): void;
}

/** The part of the socket the quests send through. */
export interface QuestSocket {
  sendMessage<T extends keyof ActionMap>(action: T, payload: ActionMap[T]): void;
}

/** The app's quest store and `socket`, as a world reads and sends them. */
export function questsPort(socket: QuestSocket, store: StoreApi<QuestStoreState> = useQuestStore): QuestsPort {
  return {
    view: () => store.getState(),
    subscribe: (listener) => store.subscribe(() => listener()),
    clearRefusal: () => store.getState().clearRefusal(),
    accept: (questId) => {
      store.getState().sentAccept(questId);
      socket.sendMessage(ActionType.AcceptQuest, { quest_id: questId });
    },
    turnIn: (questId) => socket.sendMessage(ActionType.TurnInQuest, { quest_id: questId }),
    talked: (npcId) => socket.sendMessage(ActionType.TalkToNpc, { npc_id: npcId }),
  };
}
