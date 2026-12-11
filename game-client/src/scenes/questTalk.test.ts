import { describe, expect, it, vi } from "vitest";
import type { QuestListPayload } from "@/assets/types/client";
import { questDefinition } from "@/data/quests";
import { createQuestStore, questLog } from "@/stores/questStore";
import type { ShownDialogue } from "@/ui/uiBridge";
import { questsPort } from "./questPort";
import { QuestTalk, offerLine, progressLine, questRows, rewardsLine, talkLine, turnInLine } from "./questTalk";
import { DialogueCard, telling, type Dialogue } from "./telling";

// FS-VHYYH §G R55 (available, ready, talk and in-progress rows), R56: an NPC's card gains its quest rows after
// its own, an available quest is offered and accepted on it, a ready one turned in, a refusal's words stand
// under the line with the card left up, and a quest's talk row, not the card opening, reports the talk.

const THIN = questDefinition("thin_the_dead")!;
const WORD = questDefinition("a_word_with_the_confessor")!;
const COME = questDefinition("come_back_alive")!;
/** The Confessor's words on A Word with the Confessor. */
const WORD_TALK = WORD.objectives[0];

const list = (over: Partial<QuestListPayload> = {}): QuestListPayload => ({ held: [], available: [], cap: 20, ...over });

/** The NPC's own card: a line and Farewell. */
const own: Dialogue = { role: "Speaker for the town", line: "Well met.", choices: [{ id: "farewell", label: "Farewell", register: "cancel" }] };

function talking(start: QuestListPayload = list()) {
  const store = createQuestStore();
  store.getState().apply(start);
  const send = vi.fn();
  const shown: (ShownDialogue | null)[] = [];
  const ui = { showDialogue: (d: ShownDialogue) => void shown.push(d), closeDialogue: () => void shown.push(null), play: vi.fn() };
  let quests!: QuestTalk<object, undefined>;
  const card = new DialogueCard<object, undefined>({}, { ui: () => ui, bodyOf: () => undefined, pending: () => undefined, closed: () => quests.closed() });
  quests = new QuestTalk(card, questsPort({ sendMessage: send }, store));
  const last = () => shown.at(-1) ?? null;
  const ids = () => last()?.options.map((o) => o.id);
  const option = (id: string) => last()?.options.find((o) => o.id === id);
  const refuse = (message: string, questId = THIN.id) =>
    store.getState().refuse({ command: "accept_quest", quest_id: questId, message, reason: "log_full" });
  return { store, send, shown, card, quests, last, ids, option, refuse };
}

describe("questRows (FS-VHYYH R55)", () => {
  it("should end with a row for the one quest the NPC gives that is available", () => {
    expect(questRows(list({ available: [THIN.id] }), "warden")).toEqual([{ kind: "offer", quest: THIN }]);
  });

  it("should have none for an NPC that gives nothing available", () => {
    expect(questRows(list({ available: [THIN.id] }), "quartermaster")).toEqual([]);
    expect(questRows(list(), "warden")).toEqual([]);
  });

  it("should give an in-progress quest a row only when its definition has an in-progress line", () => {
    const view = list({
      held: [
        { quest_id: THIN.id, state: "in_progress", progress: [3] },
        { quest_id: COME.id, state: "in_progress", progress: [0] },
      ],
    });
    expect(COME.quest_lines.in_progress).toBeUndefined();
    expect(questRows(view, "warden")).toEqual([{ kind: "progress", quest: questLog(view)[0] }]);
    expect(questRows(view, "warden")[0].quest).toMatchObject({ definition: THIN });
  });

  it("should put the offers before the in-progress rows", () => {
    const view = list({ available: [WORD.id], held: [{ quest_id: THIN.id, state: "in_progress", progress: [3] }] });
    expect(questRows(view, "warden").map((r) => r.kind)).toEqual(["offer", "progress"]);
  });

  it("should give a held quest ready to turn in a row at its turn-in NPC only, between the offers and the in-progress rows", () => {
    const view = list({
      available: [COME.id],
      held: [
        { quest_id: THIN.id, state: "in_progress", progress: [3] },
        { quest_id: WORD.id, state: "ready_to_turn_in", progress: [1] },
      ],
    });
    expect(questRows(view, "warden").map((r) => r.kind)).toEqual(["offer", "ready", "progress"]);
    expect(questRows(view, "warden")[1]).toEqual({ kind: "ready", quest: questLog(view)[1] });
    expect(questRows(view, "quartermaster")).toEqual([]);
  });

  it("should give a held quest in progress a talk row at the NPC its talk objective names, by its name", () => {
    const view = list({ held: [{ quest_id: WORD.id, state: "in_progress", progress: [0] }] });
    expect(questRows(view, "confessor")).toEqual([{ kind: "talk", quest: questLog(view)[0] }]);
    expect(questRows(view, "warden").map((r) => r.kind)).toEqual(["progress"]);
  });

  it("should give no talk row once the talk is had", () => {
    expect(questRows(list({ held: [{ quest_id: WORD.id, state: "ready_to_turn_in", progress: [1] }] }), "confessor")).toEqual([]);
  });

  it("should order the rows offer, ready, talk, in progress", () => {
    const ask = {
      ...WORD,
      id: "ask_the_elder",
      objectives: [{ ...WORD_TALK, filter: { npc: "warden" } }],
      quest_lines: { offer: WORD.quest_lines.offer, turn_in: WORD.quest_lines.turn_in },
    };
    const known = (id: string) => (id === ask.id ? ask : questDefinition(id));
    const view = list({
      available: [COME.id],
      held: [
        { quest_id: ask.id, state: "in_progress", progress: [0] },
        { quest_id: THIN.id, state: "in_progress", progress: [3] },
        { quest_id: WORD.id, state: "ready_to_turn_in", progress: [1] },
      ],
    });
    expect(questRows(view, "warden", known).map((r) => r.kind)).toEqual(["offer", "ready", "talk", "progress"]);
  });

  it("should give no ready row to a quest paying out", () => {
    expect(questRows(list({ held: [{ quest_id: WORD.id, state: "paying_out", progress: [1] }] }), "warden")).toEqual([]);
  });
});

describe("the offer and progress cards' words (FS-VHYYH R55, R59)", () => {
  it("should say the offer line, then the name, the objectives and the quest rewards", () => {
    const line = offerLine(THIN);
    expect(line.startsWith(THIN.quest_lines.offer.join("\n"))).toBe(true);
    const at = (s: string) => line.indexOf(s);
    expect(at(THIN.name)).toBeGreaterThan(at(THIN.quest_lines.offer.join("\n")));
    expect(at("Bone Archers put down: 10")).toBeGreaterThan(at(THIN.name));
    expect(at("Rewards: 150 gold, Superior Heal Potion")).toBeGreaterThan(at("Bone Archers"));
  });

  it("should put a refusal's words right under the offer line", () => {
    expect(offerLine(WORD, "Your quest log is full.").startsWith(`${WORD.quest_lines.offer.join("\n")}\nYour quest log is full.\n`)).toBe(true);
  });

  it("should name an objective of one without a count, an item of more with its quantity, and leave out rewards there are none of", () => {
    expect(offerLine(WORD)).toContain("\nSpeak with the Confessor");
    expect(offerLine(WORD)).not.toContain("Speak with the Confessor:");
    expect(rewardsLine({ gold: 0, experience: 5, items: [{ template_id: "t", name: "Torch", quantity: 2 }] })).toBe("Rewards: 5 experience, Torch x2");
    expect(rewardsLine({ gold: 0, experience: 0, items: [] })).toBeUndefined();
    expect(offerLine({ ...WORD, rewards: { gold: 0, experience: 0, items: [] } })).not.toContain("Rewards");
  });

  it("should say the turn-in line, a refusal's words right under it, then the name and the quest rewards", () => {
    const line = turnInLine(THIN);
    expect(line.startsWith(THIN.quest_lines.turn_in.join("\n"))).toBe(true);
    const at = (s: string) => line.indexOf(s);
    expect(at(THIN.name)).toBeGreaterThan(at(THIN.quest_lines.turn_in.join("\n")));
    expect(at("Rewards: 150 gold, Superior Heal Potion")).toBeGreaterThan(at(THIN.name));
    expect(line).not.toContain("Bone Archers");
    expect(turnInLine(THIN, "Your bag is full.").startsWith(`${THIN.quest_lines.turn_in.join("\n")}\nYour bag is full.\n`)).toBe(true);
    expect(turnInLine({ ...WORD, rewards: { gold: 0, experience: 0, items: [] } })).not.toContain("Rewards");
  });

  it("should say the talk objective's line, then the quest's name", () => {
    expect(talkLine(WORD, WORD_TALK)).toBe(`${WORD_TALK.line!.join("\n")}\n\n${WORD.name}`);
  });

  it("should say the in-progress line and each objective's progress as n / count", () => {
    const [held] = questLog(list({ held: [{ quest_id: THIN.id, state: "in_progress", progress: [3] }] }));
    const line = progressLine(held);
    expect(line.startsWith(THIN.quest_lines.in_progress!.join("\n"))).toBe(true);
    expect(line).toContain("Bone Archers put down: 3 / 10");
  });
});

describe("QuestTalk (FS-VHYYH R55, R56)", () => {
  it("should report no talk as the card opens", () => {
    const { quests, send, last } = talking(list({ held: [{ quest_id: WORD.id, state: "in_progress", progress: [0] }] }));
    quests.talk({ name: "Elder" }, "warden", own);
    quests.talk({ name: "Confessor" }, "confessor", own);
    expect(send).not.toHaveBeenCalled();
    expect(last()?.text).toBe("Well met.");
  });

  it("should report nothing and add nothing for a speaker with no NPC id", () => {
    const { quests, send, ids } = talking(list({ available: [THIN.id] }));
    quests.talk({ name: "Someone" }, "", own);
    expect(send).not.toHaveBeenCalled();
    expect(ids()).toEqual(["farewell"]);
  });

  it("should show the NPC's own card as today when it has no quest for the player", () => {
    const { quests, last } = talking();
    quests.talk({ name: "Elder" }, "warden", own);
    expect(last()).toMatchObject({ text: "Well met.", options: [{ id: "farewell", label: "Farewell", register: "cancel" }] });
  });

  it("should add a row per available quest after the NPC's own, each by its name", () => {
    const { quests, last } = talking(list({ available: [WORD.id, THIN.id] }));
    quests.talk({ name: "Elder" }, "warden", own);
    expect(last()?.options).toEqual([
      { id: "farewell", label: "Farewell", register: "cancel", enabled: true },
      { id: `quest-${WORD.id}`, label: WORD.name, register: "actionable", enabled: true },
      { id: `quest-${THIN.id}`, label: THIN.name, register: "actionable", enabled: true },
    ]);
  });

  it("should carry the rows onto every page of a telling", () => {
    const { quests, card, ids } = talking(list({ available: [THIN.id] }));
    quests.talk({ name: "Elder" }, "warden", telling({ passages: ["one", "two"] }));
    expect(ids()).toEqual(["on", "farewell", `quest-${THIN.id}`]);
    card.pick("on");
    expect(ids()).toEqual(["farewell", `quest-${THIN.id}`]);
  });

  it("should open an available quest's card: offer line, name, objectives, rewards, with accept and not now", () => {
    const { quests, card, last } = talking(list({ available: [THIN.id] }));
    quests.talk({ name: "Elder" }, "warden", own);
    card.pick(`quest-${THIN.id}`);
    expect(last()).toMatchObject({
      speaker: { name: "Elder", role: "Speaker for the town" },
      text: offerLine(THIN),
      options: [
        { id: "accept", label: "Accept", register: "actionable", enabled: true, sound: "confirm" },
        { id: "not_now", label: "Not now", register: "cancel", enabled: true },
      ],
    });
  });

  it("should send the accept, hold Accept while it is unanswered, and on the returned list turn back to the NPC's card without the row", () => {
    const { quests, card, send, store, option, ids, last } = talking(list({ available: [THIN.id] }));
    quests.talk({ name: "Elder" }, "warden", own);
    card.pick(`quest-${THIN.id}`);
    send.mockClear();

    card.pick("accept");
    expect(send.mock.calls).toEqual([["accept_quest", { quest_id: THIN.id }]]);
    expect(card.open).toBeDefined();
    expect(option("accept")?.enabled).toBe(false);
    card.pick("accept");
    expect(send).toHaveBeenCalledTimes(1);

    store.getState().apply(list({ held: [{ quest_id: THIN.id, state: "in_progress", progress: [0] }] }));
    expect(last()?.text).toBe("Well met.");
    // the offer is gone; the quest held, the Warden has words for it while it is in progress
    expect(ids()).toEqual(["farewell", `quest-${THIN.id}`]);
    expect(option(`quest-${THIN.id}`)?.label).toBe(`${THIN.name} (in progress)`);
    expect(questLog(store.getState()).map((q) => q.definition.id)).toEqual([THIN.id]);
  });

  it("should show a refusal's words under the offer line, keep the card up and let Accept be pressed again", () => {
    const { quests, card, refuse, last, option } = talking(list({ available: [THIN.id] }));
    quests.talk({ name: "Elder" }, "warden", own);
    card.pick(`quest-${THIN.id}`);
    card.pick("accept");

    refuse("Your quest log is full.");
    expect(card.open).toBeDefined();
    expect(last()?.text).toBe(offerLine(THIN, "Your quest log is full."));
    expect(option("accept")?.enabled).toBe(true);
  });

  it("should not show a refusal meant for another quest or command", () => {
    const { quests, card, refuse, store, last } = talking(list({ available: [THIN.id, WORD.id] }));
    quests.talk({ name: "Elder" }, "warden", own);
    card.pick(`quest-${THIN.id}`);
    refuse("That quest is not open to you.", WORD.id);
    store.getState().refuse({ command: "abandon_quest", quest_id: THIN.id, message: "You do not hold that quest.", reason: "not_held" });
    expect(last()?.text).toBe(offerLine(THIN));
  });

  it("should close on Not now, the refusal cleared, and offer the quest still on the next talk", () => {
    const { quests, card, refuse, store, last, ids } = talking(list({ available: [THIN.id] }));
    quests.talk({ name: "Elder" }, "warden", own);
    card.pick(`quest-${THIN.id}`);
    card.pick("accept");
    refuse("One thing at a time.");

    card.pick("not_now");
    expect(last()).toBeNull();
    expect(card.open).toBeUndefined();
    expect(store.getState().refusal).toBeNull();

    quests.talk({ name: "Elder" }, "warden", own);
    expect(ids()).toContain(`quest-${THIN.id}`);
    card.pick(`quest-${THIN.id}`);
    expect(last()?.text).toBe(offerLine(THIN));
    expect(last()?.options.find((o) => o.id === "accept")?.enabled).toBe(true);
  });

  it("should leave another piece's refusal alone as the card closes", () => {
    const { quests, card, store } = talking(list({ available: [THIN.id] }));
    quests.talk({ name: "Elder" }, "warden", own);
    store.getState().refuse({ command: "abandon_quest", quest_id: THIN.id, message: "x", reason: "not_held" });
    card.close();
    expect(store.getState().refusal?.command).toBe("abandon_quest");
  });

  it("should open an in-progress quest's card with its line and progress, and close it", () => {
    const { quests, card, last } = talking(list({ held: [{ quest_id: THIN.id, state: "in_progress", progress: [3] }] }));
    quests.talk({ name: "Elder" }, "warden", own);
    card.pick(`quest-${THIN.id}`);
    const [held] = questLog(list({ held: [{ quest_id: THIN.id, state: "in_progress", progress: [3] }] }));
    expect(last()).toMatchObject({ text: progressLine(held), options: [{ id: "farewell", register: "cancel" }] });
    card.pick("farewell");
    expect(card.open).toBeUndefined();
  });

  it("should redraw the progress card as progress comes, and turn back to the NPC's card once it is no longer in progress", () => {
    const { quests, card, store, last } = talking(list({ held: [{ quest_id: THIN.id, state: "in_progress", progress: [3] }] }));
    quests.talk({ name: "Elder" }, "warden", own);
    card.pick(`quest-${THIN.id}`);
    store.getState().progress({ quest_id: THIN.id, objective: 0, progress: 4, state: "in_progress" });
    expect(last()?.text).toContain("Bone Archers put down: 4 / 10");
    store.getState().progress({ quest_id: THIN.id, objective: 0, progress: 10, state: "ready_to_turn_in" });
    expect(last()?.text).toBe("Well met.");
  });

  it("should redraw the rows when the quest list changes while the NPC's card is open", () => {
    const { quests, store, ids } = talking();
    quests.talk({ name: "Elder" }, "warden", own);
    expect(ids()).toEqual(["farewell"]);
    store.getState().apply(list({ available: [THIN.id] }));
    expect(ids()).toEqual(["farewell", `quest-${THIN.id}`]);
    store.getState().apply(list());
    expect(ids()).toEqual(["farewell"]);
  });

  it("should keep the bust cut as the card opened when it redraws", () => {
    const { quests, store, card } = talking();
    quests.talk({ name: "Elder" }, "warden", own);
    const speaker = card.open!.speaker;
    store.getState().apply(list({ available: [THIN.id] }));
    expect(card.open!.speaker).toBe(speaker);
  });

  const ASKED = list({ held: [{ quest_id: WORD.id, state: "in_progress", progress: [0] }] });

  it("should add a talk row by the quest's name at the NPC the quest asks for", () => {
    const { quests, option } = talking(ASKED);
    quests.talk({ name: "Confessor" }, "confessor", own);
    expect(option(`quest-${WORD.id}`)).toEqual({ id: `quest-${WORD.id}`, label: WORD.name, register: "actionable", enabled: true });
  });

  it("should report the talk once as the talk row is pressed, and open a card with the NPC's line and Farewell", () => {
    const { quests, card, send, last } = talking(ASKED);
    quests.talk({ name: "Confessor" }, "confessor", own);
    card.pick(`quest-${WORD.id}`);
    expect(send.mock.calls).toEqual([["talk_to_npc", { npc_id: "confessor" }]]);
    expect(last()).toMatchObject({
      speaker: { name: "Confessor", role: "Speaker for the town" },
      text: talkLine(WORD, WORD_TALK),
      options: [{ id: "farewell", label: "Farewell", register: "cancel", enabled: true }],
    });
  });

  it("should keep the talk card up as the talk's progress lands, sending nothing more, and drop the row after", () => {
    const { quests, card, send, store, last, ids, option } = talking(ASKED);
    quests.talk({ name: "Confessor" }, "confessor", own);
    card.pick(`quest-${WORD.id}`);

    store.getState().progress({ quest_id: WORD.id, objective: 0, progress: 1, state: "ready_to_turn_in" });
    expect(card.open).toBeDefined();
    expect(last()?.text).toBe(talkLine(WORD, WORD_TALK));
    expect(send).toHaveBeenCalledTimes(1);

    card.pick("farewell");
    expect(card.open).toBeUndefined();
    quests.talk({ name: "Confessor" }, "confessor", own);
    expect(ids()).toEqual(["farewell"]);
    card.close();
    quests.talk({ name: "Elder" }, "warden", own);
    expect(option(`quest-${WORD.id}`)?.label).toBe(`${WORD.name} (ready to turn in)`);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("should report the talk again on each press of the row while it stands", () => {
    const { quests, card, send } = talking(ASKED);
    quests.talk({ name: "Confessor" }, "confessor", own);
    card.pick(`quest-${WORD.id}`);
    card.pick("farewell");
    quests.talk({ name: "Confessor" }, "confessor", own);
    card.pick(`quest-${WORD.id}`);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("should give the turn-in NPC words for the talk quest while it is in progress", () => {
    const { quests, card, last, option } = talking(ASKED);
    quests.talk({ name: "Elder" }, "warden", own);
    expect(option(`quest-${WORD.id}`)?.label).toBe(`${WORD.name} (in progress)`);
    card.pick(`quest-${WORD.id}`);
    expect(last()?.text).toBe(progressLine(questLog(ASKED)[0]));
    expect(last()?.text.startsWith(WORD.quest_lines.in_progress!.join("\n"))).toBe(true);
  });

  const READY = list({ held: [{ quest_id: THIN.id, state: "ready_to_turn_in", progress: [10] }] });
  const bagFull = { command: "turn_in_quest", quest_id: THIN.id, message: "Your bag is full.", reason: "bag_full" } as const;

  it("should add a row for a quest ready to turn in, marked so, and open its card: turn-in line, rewards, turn in and not now", () => {
    const { quests, card, last, option } = talking(READY);
    quests.talk({ name: "Elder" }, "warden", own);
    expect(option(`quest-${THIN.id}`)).toEqual({ id: `quest-${THIN.id}`, label: `${THIN.name} (ready to turn in)`, register: "actionable", enabled: true });
    card.pick(`quest-${THIN.id}`);
    expect(last()).toMatchObject({
      speaker: { name: "Elder", role: "Speaker for the town" },
      text: turnInLine(THIN),
      options: [
        { id: "turn_in", label: "Turn in", register: "actionable", enabled: true, sound: "confirm" },
        { id: "not_now", label: "Not now", register: "cancel", enabled: true },
      ],
    });
  });

  it("should send the turn in, hold Turn in while it is unanswered, and close the conversation on the returned list", () => {
    const { quests, card, send, store, option, shown } = talking(READY);
    quests.talk({ name: "Elder" }, "warden", own);
    card.pick(`quest-${THIN.id}`);
    send.mockClear();

    card.pick("turn_in");
    expect(send.mock.calls).toEqual([["turn_in_quest", { quest_id: THIN.id }]]);
    expect(card.open).toBeDefined();
    expect(option("turn_in")?.enabled).toBe(false);
    card.pick("turn_in");
    expect(send).toHaveBeenCalledTimes(1);

    // a quest_progress is not the answer: still held
    store.getState().progress({ quest_id: THIN.id, objective: 0, progress: 10, state: "ready_to_turn_in" });
    expect(option("turn_in")?.enabled).toBe(false);

    // done: the quest leaves the list, and the conversation ends (owner, 2026-12-11, at the browser check)
    store.getState().apply(list());
    expect(card.open).toBeUndefined();
    expect(shown.at(-1)).toBeNull();
  });

  it("should close the conversation when the turn in leaves the quest paying out", () => {
    const { quests, card, store, shown } = talking(READY);
    quests.talk({ name: "Elder" }, "warden", own);
    card.pick(`quest-${THIN.id}`);
    card.pick("turn_in");
    store.getState().apply(list({ held: [{ quest_id: THIN.id, state: "paying_out", progress: [10] }] }));
    expect(card.open).toBeUndefined();
    expect(shown.at(-1)).toBeNull();
  });

  it("should keep the turn-in card up when a list lands that still holds the quest ready", () => {
    const { quests, card, store } = talking(READY);
    quests.talk({ name: "Elder" }, "warden", own);
    card.pick(`quest-${THIN.id}`);
    card.pick("turn_in");
    store.getState().apply(list({ held: [{ quest_id: THIN.id, state: "ready_to_turn_in", progress: [10] }] }));
    expect(card.open).toBeDefined();
  });

  it("should show a full bag's words under the turn-in line, keep the card up with the quest ready, and let Turn in be pressed again", () => {
    const { quests, card, store, send, last, option } = talking(READY);
    quests.talk({ name: "Elder" }, "warden", own);
    card.pick(`quest-${THIN.id}`);
    card.pick("turn_in");

    store.getState().refuse(bagFull);
    expect(card.open).toBeDefined();
    expect(last()?.text).toBe(turnInLine(THIN, "Your bag is full."));
    expect(option("turn_in")?.enabled).toBe(true);
    expect(questLog(store.getState())[0].state).toBe("ready_to_turn_in");

    send.mockClear();
    card.pick("turn_in");
    expect(send.mock.calls).toEqual([["turn_in_quest", { quest_id: THIN.id }]]);
  });

  it("should keep an accept's refusal off the turn-in card and a turn-in's off the offer card", () => {
    const view = list({ available: [WORD.id], held: [{ quest_id: THIN.id, state: "ready_to_turn_in", progress: [10] }] });
    const { quests, card, store, last } = talking(view);
    quests.talk({ name: "Elder" }, "warden", own);
    card.pick(`quest-${THIN.id}`);
    store.getState().refuse({ command: "accept_quest", quest_id: THIN.id, message: "That quest is not open to you.", reason: "not_available" });
    expect(last()?.text).toBe(turnInLine(THIN));

    card.pick("not_now");
    quests.talk({ name: "Elder" }, "warden", own);
    card.pick(`quest-${WORD.id}`);
    store.getState().refuse({ ...bagFull, quest_id: WORD.id });
    expect(last()?.text).toBe(offerLine(WORD));
  });

  it("should close on Not now with the turn-in's refusal cleared", () => {
    const { quests, card, store } = talking(READY);
    quests.talk({ name: "Elder" }, "warden", own);
    card.pick(`quest-${THIN.id}`);
    card.pick("turn_in");
    store.getState().refuse(bagFull);
    card.pick("not_now");
    expect(card.open).toBeUndefined();
    expect(store.getState().refusal).toBeNull();
  });

  it("should leave a card it did not draw alone, and stop listening once the card is closed", () => {
    const { quests, store, card, shown } = talking();
    quests.talk({ name: "Elder" }, "warden", own);
    card.show({ name: "The Spire's door", door: true }, { line: "door", choices: [] });
    const before = shown.length;
    store.getState().apply(list({ available: [THIN.id] }));
    expect(shown).toHaveLength(before);

    card.close();
    const after = shown.length;
    store.getState().apply(list());
    expect(shown).toHaveLength(after);
  });
});
