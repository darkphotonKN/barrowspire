import { describe, expect, it } from "vitest";
import type { HeldQuestPayload } from "@/assets/types/client";
import { fixtureDefinitions } from "@/data/questItems.fixture";
import { ASH, CAIRN, TALLOW, WOLVES, boardDefinitions } from "@/data/boardQuests.fixture";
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

describe("the tracker's time left (FS-S7HGK §Change X19, X20)", () => {
  const HOUR = 3_600_000;
  const now = 1_765_400_000_000;
  const rollovers = { daily: now + 3 * HOUR + 12 * 60_000, weekly: now + 76 * HOUR };
  const board = (held: HeldQuestPayload[], board_rollovers: { daily: number; weekly: number } | null = rollovers) => ({
    held,
    available: [],
    cap: 20,
    board_rollovers,
  });
  const timeLeftOf = (view: ReturnType<typeof questTrackerView>) => view!.quests.map((q) => q.timeLeft);

  it("should label a daily and a weekly board quest in progress or ready with its cadence and the time left", () => {
    const held: HeldQuestPayload[] = [
      { quest_id: WOLVES.id, state: "in_progress", progress: [1] },
      { quest_id: TALLOW.id, state: "ready_to_turn_in", progress: [3] },
      { quest_id: CAIRN.id, state: "in_progress", progress: [1] },
      { quest_id: ASH.id, state: "ready_to_turn_in", progress: [3] },
    ];
    const tracked = held.map((q) => q.quest_id);
    const view = questTrackerView(board(held), tracked, false, boardDefinitions, undefined, now);
    expect(new Map(view!.quests.map((q) => [q.id, q.timeLeft]))).toEqual(
      new Map([
        [WOLVES.id, "Daily · 3h 12m left"],
        [TALLOW.id, "Daily · 3h 12m left"],
        [CAIRN.id, "Weekly · 3d 4h left"],
        [ASH.id, "Weekly · 3d 4h left"],
      ]),
    );
  });

  it("should give none to a board quest paying out, to a quest the board does not give, or without board_rollovers", () => {
    const paying: HeldQuestPayload[] = [{ quest_id: WOLVES.id, state: "paying_out", progress: [1] }];
    expect(timeLeftOf(questTrackerView(board(paying), [WOLVES.id], false, boardDefinitions, undefined, now))).toEqual([null]);
    const plain: HeldQuestPayload[] = [{ quest_id: "thin_the_dead", state: "in_progress", progress: [3] }];
    expect(timeLeftOf(questTrackerView(board(plain), ["thin_the_dead"], false, undefined, undefined, now))).toEqual([null]);
    const held: HeldQuestPayload[] = [{ quest_id: CAIRN.id, state: "in_progress", progress: [1] }];
    expect(timeLeftOf(questTrackerView(board(held, null), [CAIRN.id], false, boardDefinitions, undefined, now))).toEqual([null]);
    expect(timeLeftOf(questTrackerView(source(held), [CAIRN.id], false, boardDefinitions, undefined, now))).toEqual([null]);
  });

  it("should read the time left by the clock it is given, <1m once the rollover has passed", () => {
    const held: HeldQuestPayload[] = [{ quest_id: WOLVES.id, state: "in_progress", progress: [1] }];
    const at = (t: number) => timeLeftOf(questTrackerView(board(held), [WOLVES.id], false, boardDefinitions, undefined, t));
    expect(at(now + 3 * HOUR)).toEqual(["Daily · 12m left"]);
    expect(at(rollovers.daily + 1)).toEqual(["Daily · <1m left"]);
  });

  // owner, 2026-12-12: a time left turns red in its last 30 minutes, "<1m" included
  it("should mark a time left urgent in its last 30 minutes, by the clock it is given", () => {
    const held: HeldQuestPayload[] = [{ quest_id: WOLVES.id, state: "in_progress", progress: [1] }];
    const at = (t: number) => questTrackerView(board(held), [WOLVES.id], false, boardDefinitions, undefined, t)!.quests[0].timeLeftUrgent;
    expect(at(rollovers.daily - 30 * 60_000 - 1000)).toBe(false);
    expect(at(rollovers.daily - 30 * 60_000)).toBe(true);
    expect(at(rollovers.daily + 1)).toBe(true);
  });
});
