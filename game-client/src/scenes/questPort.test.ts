import { describe, expect, it, vi } from "vitest";
import { createQuestStore } from "@/stores/questStore";
import { questsPort } from "./questPort";

// FS-JSMBB R23: the accept a world's card sends is the player's own, waited on in the quest store, so the
// quest list that answers it can say what the quest gave them to carry.

describe("questsPort's accept (FS-JSMBB R23)", () => {
  it("should send accept_quest and wait on its answer in the store", () => {
    const store = createQuestStore();
    const sendMessage = vi.fn();
    questsPort({ sendMessage }, store).accept("the_bell_at_night");
    expect(sendMessage).toHaveBeenCalledWith("accept_quest", { quest_id: "the_bell_at_night" });
    expect(store.getState().accepting).toBe("the_bell_at_night");
  });

  it("should wait on nothing for a turn-in or a talk", () => {
    const store = createQuestStore();
    const port = questsPort({ sendMessage: vi.fn() }, store);
    port.turnIn("thin_the_dead");
    port.talked("bellringer");
    expect(store.getState().accepting).toBeNull();
  });
});
