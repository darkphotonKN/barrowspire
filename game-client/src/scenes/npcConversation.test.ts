import { describe, expect, it, vi } from "vitest";
import { ActionType } from "@/assets/types/client";
import { NpcConversation } from "./npcConversation";

// FS-29KSH § Change: A resident stops while a player talks to them, R42, R48: the server is told a
// conversation opened and closed, by the NPC's id, once each.

function conversation() {
  const socket = { sendMessage: vi.fn() };
  return { talk: new NpcConversation(socket), sent: socket.sendMessage };
}

describe("NpcConversation (FS-29KSH § Change: A resident stops while a player talks to them, R42, R48)", () => {
  it("should say the conversation opened, then closed, by the NPC's id", () => {
    const { talk, sent } = conversation();
    talk.opened("cottar");
    talk.closed();

    expect(sent.mock.calls).toEqual([
      [ActionType.NpcConversation, { npc_id: "cottar", open: true }],
      [ActionType.NpcConversation, { npc_id: "cottar", open: false }],
    ]);
  });

  it("should say a close once, and nothing for a close with none open", () => {
    const { talk, sent } = conversation();
    talk.closed();
    talk.opened("cottar");
    talk.closed();
    talk.closed();

    expect(sent.mock.calls.filter(([, p]) => p.open === false)).toHaveLength(1);
    expect(sent).toHaveBeenCalledTimes(2);
  });

  it("should close the one open before opening another", () => {
    const { talk, sent } = conversation();
    talk.opened("cottar");
    talk.opened("herbwife");

    expect(sent.mock.calls).toEqual([
      [ActionType.NpcConversation, { npc_id: "cottar", open: true }],
      [ActionType.NpcConversation, { npc_id: "cottar", open: false }],
      [ActionType.NpcConversation, { npc_id: "herbwife", open: true }],
    ]);
  });

  it("should say nothing for an NPC with no id, nor close for it", () => {
    const { talk, sent } = conversation();
    talk.opened(undefined);
    talk.opened("");
    talk.closed();

    expect(sent).not.toHaveBeenCalled();
  });
});
