/**
 * What the quest log sends (FS-VHYYH §G R50, §C R22; ADR-0085 Decision 2): the abandon of a held quest,
 * the log's own command, as `passiveTreeCommands` is the tree's. Composing it reads only the quest id the
 * log holds, never a world's fields, so it goes from the piece over the app's socket and never crosses the
 * UI bridge. Abandon works from anywhere (R22).
 *
 * A success has no reply on its action: the quest list that follows is the answer, and the log redraws
 * from the store as it lands (R28). A refusal is the quest store's (`SocketManager` routes every quest
 * command's refusal there, never to the session's global handler), which the log reads.
 */

import { ActionType, type ActionMap } from "@/assets/types/client";

export const ABANDON_QUEST = ActionType.AbandonQuest;

/** The part of the socket the log uses: it sends the abandon. */
export interface QuestLogSocket {
  sendMessage<T extends keyof ActionMap>(action: T, payload: ActionMap[T]): void;
}

export interface QuestLogCommands {
  /** Abandons the held quest `questId` (R22, R50). */
  abandon(questId: string): void;
}

export function questLogCommands(socket: QuestLogSocket): QuestLogCommands {
  return {
    abandon: (questId) => socket.sendMessage(ABANDON_QUEST, { quest_id: questId }),
  };
}
