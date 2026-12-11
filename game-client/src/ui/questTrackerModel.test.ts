import { describe, expect, it } from "vitest";
import type { HeldQuestPayload } from "@/assets/types/client";
import { PAYING_OUT } from "./questLogModel";
import { TRACKER_TITLE, questTrackerView, returnLine } from "./questTrackerModel";

// FS-VHYYH §G (owner 2026-12-11, at the browser check): what the quest tracker shows of the tracked quests.

const source = (held: HeldQuestPayload[]) => ({ held, available: [], cap: 20 });

const THREE: HeldQuestPayload[] = [
  { quest_id: "thin_the_dead", state: "ready_to_turn_in", progress: [10] },
  { quest_id: "a_word_with_the_confessor", state: "in_progress", progress: [0] },
  { quest_id: "come_back_alive", state: "paying_out", progress: [1] },
];

describe("questTrackerView (FS-VHYYH, owner 2026-12-11)", () => {
  it("should show each tracked quest in the log's order, whatever order they were ticked in", () => {
    const view = questTrackerView(source(THREE), ["come_back_alive", "thin_the_dead"], false)!;
    expect(view.title).toBe(TRACKER_TITLE);
    expect(view.quests.map((q) => q.id)).toEqual(["thin_the_dead", "come_back_alive"]);
  });

  it("should give a quest in progress one line per objective, its label and n / count, a met one marked", () => {
    const held: HeldQuestPayload[] = [{ quest_id: "thin_the_dead", state: "in_progress", progress: [3] }];
    const [quest] = questTrackerView(source(held), ["thin_the_dead"], false)!.quests;
    expect(quest.name).toBe("Thin the Dead");
    expect(quest.lines).toEqual([{ text: "Ghouls put down (the Spire, first floor) 3 / 10", met: false }]);
  });

  it("should give a quest ready to turn in one line naming whom to return to, and one paying out its paying-out line", () => {
    const view = questTrackerView(source(THREE), ["thin_the_dead", "come_back_alive"], false)!;
    expect(view.quests[0].lines).toEqual([{ text: returnLine("the Elder"), met: true }]);
    expect(returnLine("the Elder")).toBe("Return to the Elder");
    expect(view.quests[1].lines).toEqual([{ text: PAYING_OUT, met: false }]);
  });

  it("should fold to its header, and be nothing with no quest tracked or held", () => {
    expect(questTrackerView(source(THREE), ["thin_the_dead"], true)).toMatchObject({ folded: true, quests: [] });
    expect(questTrackerView(source(THREE), [], false)).toBeNull();
    expect(questTrackerView(source([]), ["thin_the_dead"], false)).toBeNull();
  });
});
