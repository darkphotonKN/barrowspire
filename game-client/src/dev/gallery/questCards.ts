/**
 * The quests section's cards (the owner's quests browser check, 2026-12-11; FS-VHYYH R54, R57): the quest
 * pieces a player sees, driven by the game's own pieces, never copies of them.
 *
 * - The notice cards: each says quest notices as the socket says them, worded by the game's own
 *   `progressNotice` and `rewardedNotice` from sample quest messages read against the golden, in a world
 *   named first. The gallery's stage hears them as the UI scene does: a notice line in that world's look,
 *   and for a quest made ready the QUEST COMPLETE banner, queued as the game queues it.
 * - The mark cells: an NPC of the town, a function NPC of the town and a field's resident, each with a
 *   quest available, ready to turn in, and in progress; which mark each wears is the game's own
 *   `questMarkKind` on a sample quest list.
 * - The Quest tab cards (FS-JSMBB §E R30): the quest items a sample quest list carries, by the game's own
 *   `carriedQuestItems`, which the inventory's Quest tab draws: a delivery item, a collected item stacked, and
 *   none. No shipped quest has items yet (FS-JSMBB R31, R32 are a later slice), so their quests are the quest
 *   items fixture's.
 *
 * Pure: the sheets draw them. A quest renamed or dropped from the golden fails `questCards.test.ts`.
 */

import type { HeldQuestPayload, QuestRewardedPayload } from "@/assets/types/client";
import { questDefinition, type QuestDef } from "@/data/quests";
import { HIDES_QUEST, LETTER_QUEST, fixtureDefinitions } from "@/data/questItems.fixture";
import { questMarkKind, type QuestMarkKind } from "@/render/markers";
import { carriedQuestItems, type CarriedQuestItem, type QuestDefinitions, type QuestListView } from "@/stores/questStore";
import type { NPCState } from "@/types/gameState";
import { progressNotice, rewardedNotice, type QuestNotice } from "@/ui/questNotices";
import type { World } from "@/ui/uiBridge";

/** What a notice card plays on: the gallery's quest notices, heard as the UI scene hears them. */
export interface QuestNoticeStage {
  /** The world the next notices are said in: their look; a new world takes the last one's notices and banners down, as leaving one does. */
  in(world: World): void;
  /** The next banners enter as for a player who asked for less motion: a fade alone. */
  lessMotion(): void;
  /** A notice said as the socket says it: its line, and a ready one's banner, now or in turn. */
  say(notice: QuestNotice | null): void;
}

export interface QuestNoticeCard {
  name: string;
  play(stage: QuestNoticeStage): void;
}

const held = (quest_id: string, progress: number): HeldQuestPayload => ({ quest_id, state: "in_progress", progress: [progress] });

/** The line a live `quest_progress` gives as its first objective moves from `from` to `to`; at its count, the ready line. */
function advanced(questId: string, from: number, to: number): QuestNotice | null {
  const count = questDefinition(questId)?.objectives[0]?.count ?? 0;
  return progressNotice(
    { held: [held(questId, from)] },
    { quest_id: questId, objective: 0, progress: to, state: to >= count ? "ready_to_turn_in" : "in_progress" },
  );
}

/** The ready line a quest's last step gives: its first objective met. */
function madeReady(questId: string): QuestNotice | null {
  const count = questDefinition(questId)?.objectives[0]?.count ?? 1;
  return advanced(questId, count - 1, count);
}

/** The line a `quest_rewarded` gives: by default every reward the golden names, all given. */
function turnedIn(questId: string, over: Partial<Omit<QuestRewardedPayload, "quest_id">> = {}): QuestNotice | null {
  const rewards = questDefinition(questId)?.rewards;
  const given = {
    gold: rewards?.gold ?? 0,
    experience: rewards?.experience ?? 0,
    items: (rewards?.items ?? []).map(({ template_id, quantity }) => ({ template_id, quantity })),
  };
  return rewardedNotice({ quest_id: questId, state: "done", given, ...over });
}

/**
 * The notice cards: each kind of notice in each look a player meets it in (a count in a field and a run, a
 * quest made ready in the town and a run, a turn-in in the town, as the NPCs who take them stand there), the
 * QUEST COMPLETE banner on the turn-in itself (owner, 2026-12-11, at the browser check), queued and under
 * less motion, and owed rewards paid at a later seat, which show none. A field's line is the town's.
 */
export const QUEST_NOTICE_CARDS: readonly QuestNoticeCard[] = [
  {
    name: "Objective advanced, a field",
    play: (s) => {
      s.in("field");
      s.say(advanced("thin_the_dead", 2, 3));
    },
  },
  {
    name: "Objective advanced, a run",
    play: (s) => {
      s.in("run");
      s.say(advanced("thin_the_dead", 7, 8));
    },
  },
  {
    name: "Quest ready, the town (line and cue)",
    play: (s) => {
      s.in("hub");
      s.say(madeReady("the_bell_at_night"));
    },
  },
  {
    name: "Quest ready, a run (line and cue)",
    play: (s) => {
      s.in("run");
      s.say(madeReady("thin_the_dead"));
    },
  },
  {
    name: "Turned in (line and banner)",
    play: (s) => {
      s.in("hub");
      s.say(turnedIn("thin_the_dead", { at_turn_in: true }));
    },
  },
  {
    name: "Two turned in at once (banners in turn)",
    play: (s) => {
      s.in("hub");
      s.say(turnedIn("the_first_stair", { at_turn_in: true }));
      s.say(turnedIn("the_bell_at_night", { at_turn_in: true }));
    },
  },
  {
    name: "Turned in, less motion (banner fades only)",
    play: (s) => {
      s.in("hub");
      s.lessMotion();
      s.say(turnedIn("the_fever_broke", { at_turn_in: true }));
    },
  },
  {
    name: "Turned in, gold mailed",
    play: (s) => {
      s.in("hub");
      s.say(turnedIn("the_first_stair", { at_turn_in: true, given: { gold: 0, experience: 0, items: [] }, mailed: { gold: 75 } }));
    },
  },
  {
    name: "Turned in, the rest on its way",
    play: (s) => {
      s.in("hub");
      s.say(turnedIn("thin_the_dead", { at_turn_in: true, state: "paying_out", given: { gold: 150, experience: 0, items: [] } }));
    },
  },
  {
    name: "Owed rewards paid at a later seat (line only)",
    play: (s) => {
      s.in("hub");
      s.say(turnedIn("thin_the_dead", { at_turn_in: false, given: { gold: 0, experience: 0, items: [] }, mailed: { gold: 150 } }));
    },
  },
];

/** An NPC the marks are drawn over, as the game builds and places it. */
export interface QuestMarkRow {
  name: string;
  /** The town's placing (over the sigil, or the name where there is none) or a field's (over the outlined name). */
  world: "hub" | "field";
  npc: NPCState;
  /** The quest it gives and takes, by id. */
  quest: string;
  /** Where its quest is defined: the golden's, or a stand-in's. */
  definitions: QuestDefinitions;
}

export interface QuestMarkColumn {
  name: string;
  /** The player's quest list with the row's quest in this state. */
  view(questId: string): QuestListView;
}

const npc = (npc_id: string, name: string, fn: NPCState["function"], appearance?: string): NPCState => ({
  entity_id: `gallery:${npc_id}`,
  npc_id,
  name,
  function: fn,
  ...(appearance ? { appearance } : {}),
  position: { x: 0, y: 0 },
});

/**
 * No field resident gives a quest yet, so its row's quest is a stand-in: the Warden's kill sample, given and
 * taken by Old Mosswick. The field's mark is drawn all the same (`fieldResidentViews`).
 */
const FIELD_STAND_IN = "gallery_field_stand_in";
const fieldDefinitions: QuestDefinitions = (id) => {
  if (id !== FIELD_STAND_IN) return questDefinition(id);
  const kill = questDefinition("thin_the_dead");
  return kill && ({ ...kill, id, giver: "old_mosswick", turn_in: "old_mosswick" } satisfies QuestDef);
};

export const QUEST_MARK_ROWS: readonly QuestMarkRow[] = [
  {
    name: "Town folk: over the name",
    world: "hub",
    npc: npc("gravedigger", "Gravedigger", "", "slate_trousers"),
    quest: "the_bell_at_night",
    definitions: questDefinition,
  },
  {
    name: "A function NPC: over its sigil",
    world: "hub",
    npc: npc("warden", "Elder", "storyteller"),
    quest: "thin_the_dead",
    definitions: questDefinition,
  },
  {
    // owner, 2026-12-11, at the browser check: the NPC a quest in progress sends the player to is marked too
    name: "Asked about a quest: the question mark while in progress",
    world: "hub",
    npc: npc("bellringer", "Bellringer", "", "flax_skirt"),
    quest: "the_bell_at_night",
    definitions: questDefinition,
  },
  {
    name: "A field resident: outlined (stand-in quest)",
    world: "field",
    npc: npc("old_mosswick", "Old Mosswick", "", "hermit"),
    quest: FIELD_STAND_IN,
    definitions: fieldDefinitions,
  },
];

export const QUEST_MARK_COLUMNS: readonly QuestMarkColumn[] = [
  { name: "Available", view: (id) => ({ held: [], available: [id] }) },
  { name: "Ready to turn in", view: (id) => ({ held: [{ quest_id: id, state: "ready_to_turn_in", progress: [1] }], available: [] }) },
  { name: "In progress", view: (id) => ({ held: [held(id, 0)], available: [] }) },
];

/** The mark the row's NPC wears in the column's state, by the game's own rule (R54). */
export function questMarkCell(row: QuestMarkRow, column: QuestMarkColumn): QuestMarkKind | null {
  return questMarkKind(column.view(row.quest), row.npc.npc_id, row.definitions);
}

/** A Quest tab card: the quest items carried, as the inventory's Quest tab is handed them (FS-JSMBB R18, R22). */
export interface QuestTabCard {
  name: string;
  carried: readonly CarriedQuestItem[];
}

/** The items a quest list of these held quests, in progress, carries, by the game's own selector (R7–R9). */
const carrying = (...held: { quest: QuestDef; progress: number[] }[]): CarriedQuestItem[] =>
  carriedQuestItems({ held: held.map(({ quest, progress }) => ({ quest_id: quest.id, state: "in_progress", progress })) }, fixtureDefinitions);

/** The Quest tab with a delivery item, with a collected item stacked, and empty (FS-JSMBB §E R30). */
export const QUEST_TAB_CARDS: readonly QuestTabCard[] = [
  { name: "A delivery item", carried: carrying({ quest: LETTER_QUEST, progress: [0, 0] }) },
  { name: "A collected item, stacked", carried: carrying({ quest: HIDES_QUEST, progress: [3, 0] }) },
  { name: "Empty", carried: [] },
];
