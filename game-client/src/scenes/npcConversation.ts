/**
 * What the server is told of a conversation with an NPC (FS-29KSH § Change: A resident stops while a player
 * talks to them, R42, R48): `npc_conversation` with the NPC's id and `open` true as their card opens, and
 * `open` false once as it closes. The server stands a wandering resident still while any player talks to
 * them, and lets them walk on as the last conversation closes; it judges who wanders, so the client says it
 * for every NPC with an id. Phaser-free: the world tells it when its card begins and ends a conversation.
 */

import { ActionType, type ActionMap } from "@/assets/types/client";

/** The part of the socket a conversation is told through. */
export interface ConversationSocket {
  sendMessage<T extends keyof ActionMap>(
    action: T,
    payload: ActionMap[T],
  ): void;
}

export class NpcConversation {
  /** The NPC id of the conversation the server was told opened, until it is told it closed. */
  private open?: string;

  constructor(private readonly socket: ConversationSocket) {}

  /** A card opened on the NPC with this id: the one open before, if any, closes first. An NPC with no id says nothing. */
  opened(npcId: string | undefined): void {
    this.closed();
    if (!npcId) return;
    this.open = npcId;
    this.socket.sendMessage(ActionType.NpcConversation, {
      npc_id: npcId,
      open: true,
    });
  }

  /** The card closed: said once, for the conversation that opened; nothing when none did. */
  closed(): void {
    const npcId = this.open;
    if (npcId === undefined) return;
    this.open = undefined;
    this.socket.sendMessage(ActionType.NpcConversation, {
      npc_id: npcId,
      open: false,
    });
  }
}
