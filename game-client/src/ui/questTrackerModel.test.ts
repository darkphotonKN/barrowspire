import { describe, expect, it } from "vitest";
import type { HeldQuestPayload } from "@/assets/types/client";
import { fixtureDefinitions } from "@/data/questItems.fixture";
import { PAYING_OUT } from "./questLogModel";
import { TRACKER_TITLE, questTrackerView, returnLine } from "./questTrackerModel";

// FS-VHYYH §G (owner 2026-12-11, at the browser check): what the quest tracker shows of the tracked quests.

const source = (held: HeldQuestPayload[]) => ({ held, available: [], cap: 20 });

const THREE: HeldQuestPayload[] = [
  { quest_id: "thin_the_dead", state: "ready_to_turn_in", progress: [15] },
  { quest_id: "the_bell_at_night", state: "in_progress", progress: [0] },
  { quest_id: "the_first_stair", state: "paying_out", progress: [1] },
];

describe("questTrackerView (FS-VHYYH, owner 2026-12-11)", () => {
  it("should show each tracked quest in the log's order, whatever order they were ticked in", () => {
    const view = questTrackerView(source(THREE), ["the_first_stair", "thin_the_dead"], false)!;
    expect(view.title).toBe(TRACKER_TITLE);
    expect(view.quests.map((q) => q.id)).toEqual(["thin_the_dead", "the_first_stair"]);
  });

  it("should give a quest in progress one line per objective, its label and n / count, a met one marked", () => {
    const held: HeldQuestPayload[] = [{ quest_id: "thin_the_dead", state: "in_progress", progress: [3] }];
    const [quest] = questTrackerView(source(held), ["thin_the_dead"], false)!.quests;
    expect(quest.name).toBe("Thin the Dead");
    expect(quest.lines).toEqual([{ text: "Spire monsters put down 3 / 15", met: false }]);
  });

  // owner, 2026-12-11, at the browser check: the tracker says what to do now; the log keeps what is done
  it("should give a quest done in order its current step alone, the steps met before it left to the log", () => {
    const rope = (progress: number[]) =>
      questTrackerView(source([{ quest_id: "who_held_the_rope", state: "in_progress", progress }]), ["who_held_the_rope"], false)!.quests[0].lines;
    expect(rope([0, 0, 0])).toEqual([{ text: "Ask the Pilgrim what he saw 0 / 1", met: false }]);
    expect(rope([1, 0, 0])).toEqual([{ text: "Ask the Confessor about that night 0 / 1", met: false }]);
    expect(rope([1, 1, 3])).toEqual([{ text: "First-floor monsters put down 3 / 8", met: false }]);
  });

  it("should give a quest ready to turn in one line naming whom to return to, and one paying out its paying-out line", () => {
    const view = questTrackerView(source(THREE), ["thin_the_dead", "the_first_stair"], false)!;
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

describe("the tracker's quest items (FS-JSMBB R27)", () => {
  it("should show a collecting objective as its item's name and progress, in text alone, with no source line", () => {
    const held: HeldQuestPayload[] = [{ quest_id: "fixture_hides", state: "in_progress", progress: [3, 0] }];
    const [quest] = questTrackerView(source(held), ["fixture_hides"], false, fixtureDefinitions)!.quests;
    expect(quest.lines).toEqual([
      { text: "Boar Hide 3 / 5", met: false },
      { text: "Tell the Herbwife 0 / 1", met: false },
    ]);
  });
});
