/**
 * The quests as the client knows them (FS-VHYYH R8, R59): each quest's name, description, quest giver,
 * turn-in NPC, objective labels and counts (and a talk objective's line), quest rewards and quest lines,
 * its quest items (FS-JSMBB §A R5), its level range and poster (FS-S7HGK §B R6, R7), and a board quest's
 * cadence (FS-S7HGK §Change X18), rarity and summary (§Change W4), read from the golden.
 *
 * `quests.golden.json` is written by the Go test that holds game-service's quest definitions to it
 * (internal/quest, `-update` to rewrite) and is never hand-edited. `quests.test.ts` holds the file to
 * the shape below through `questGoldenFaults`, so a definition the server changes in a way the client
 * does not read fails there before it reaches a player. An id the golden lacks has no definition: a
 * held or available quest without one is void on this side too (R9), and the quest store's selectors
 * drop it. Pure data, no Phaser.
 */

import golden from "./quests.golden.json";
import { npcName } from "./npcNames";

/**
 * A quest line as the golden carries it (R2): its pages in order, one or more, none empty. A line of one
 * page is one passage, shown whole; a longer one is shown a page at a time.
 */
export type QuestLine = readonly string[];

/**
 * One objective (R4): its fact kind and filter as the server matches them, and its label and count shown.
 * An `npc_talked` objective also carries its `line`: what the NPC it names says about the quest when the
 * player raises it on that NPC's card (R55); no other kind has one.
 */
export interface QuestObjectiveDef {
  label: string;
  count: number;
  kind: string;
  filter: Record<string, string>;
  line?: QuestLine;
  /**
   * The quest log's journal entry for the stage this objective closes, shown under the description once it
   * is met; every objective has one (R4, R49; owner, 2026-12-11, at the browser check).
   */
  note: string;
  /** The id of the quest item an `npc_talked` objective delivers: carried until it is met (FS-JSMBB R2, R8). */
  delivers?: string;
  /**
   * The id of the quest item a `monster_killed` objective collects: carried as many times as its progress.
   * Its `label` is the item's name already (FS-JSMBB R2, R3). The collect chance is the server's alone.
   */
  collects?: string;
  /** A collecting objective's source line: where its item comes from; on no other objective (FS-JSMBB R3). */
  source?: string;
}

/**
 * A quest item (FS-JSMBB §A R1): something the quest has the character carry, derived from its progress,
 * never an item (ADR-0126). `icon` names a baked plain item icon (R29); an icon the client lacks is drawn
 * as `generic`.
 */
export interface QuestItemDef {
  id: string;
  name: string;
  description: string;
  icon: string;
}

/** An item a quest gives, by its template, with the name the golden carries for it (R5). */
export interface QuestItemReward {
  template_id: string;
  name: string;
  quantity: number;
}

/** A quest's rewards (R5); 0 gold or experience and no items when it gives none of them. */
export interface QuestRewards {
  gold: number;
  experience: number;
  items: QuestItemReward[];
}

/** What the NPCs say (R2): the giver's offer, the turn-in NPC's turn-in line, and its optional in-progress line. */
export interface QuestLines {
  offer: QuestLine;
  turn_in: QuestLine;
  in_progress?: QuestLine;
}

/**
 * What a character must have before a quest is available (R3): quests done, and a level within its level
 * range, `min_level` to `max_level` both inclusive, 0 meaning no bound (FS-S7HGK §B R7).
 */
export interface QuestPrerequisites {
  quests: string[];
  min_level: number;
  max_level: number;
}

/**
 * How often a board quest is posted anew, daily or weekly; empty on every quest the notice board does not
 * give (FS-S7HGK §Change X1, X6). The client never judges a period by it (X19).
 */
export type QuestCadence = "" | "daily" | "weekly";

const CADENCES: readonly QuestCadence[] = ["", "daily", "weekly"];

/**
 * A board quest's notice rarity (FS-S7HGK §Change W1, W4): one of the five, lowest first, coloured as the
 * gear's five; empty on every quest the notice board does not give. Not an item's rarity tier, whose names
 * differ.
 */
export type QuestRarity = "" | "common" | "uncommon" | "rare" | "epic" | "legendary";

const RARITIES: readonly QuestRarity[] = ["", "common", "uncommon", "rare", "epic", "legendary"];

/** One quest as the golden carries it (R2, R8). NPCs are named by NPC id (R7). */
export interface QuestDef {
  id: string;
  name: string;
  description: string;
  giver: string;
  turn_in: string;
  /**
   * The NPC id of who pinned a board quest's notice, shown as "Posted by <name>"; empty for a plain notice and
   * for every quest the notice board does not give (FS-S7HGK §B R6).
   */
  poster: string;
  /** A board quest's cadence, daily or weekly; empty for every other quest (FS-S7HGK §Change X18). */
  cadence: QuestCadence;
  /** A board quest's notice rarity; empty for every other quest (FS-S7HGK §Change W1, W4). */
  rarity: QuestRarity;
  /**
   * A board quest's notice summary: one line of at most 60 characters saying what it asks, written on its
   * notice; empty for every other quest (FS-S7HGK §Change W2, W4). Not its description.
   */
  summary: string;
  prerequisites: QuestPrerequisites;
  /**
   * The objectives are steps, done in order: only the first not yet met counts, and the player sees the
   * steps up to it, a later one appearing as the one before it is met (owner, 2026-12-11, at the browser check).
   */
  in_order: boolean;
  objectives: QuestObjectiveDef[];
  rewards: QuestRewards;
  quest_lines: QuestLines;
  /** Its quest items in the definition's order; none for most quests (FS-JSMBB R1). */
  quest_items: QuestItemDef[];
}

/** Every quest the server defines, in the golden's order (by id). */
export const QUESTS: readonly QuestDef[] = golden.quests as QuestDef[];

const BY_ID: ReadonlyMap<string, QuestDef> = new Map(QUESTS.map((q) => [q.id, q]));

/** A quest's definition, none for an id the golden lacks (R9). */
export function questDefinition(id: string): QuestDef | undefined {
  return BY_ID.get(id);
}

/**
 * A board quest's "Posted by" line (FS-S7HGK R21), naming its poster by the NPC names table, shown under
 * the quest's name on its offer card and in the quest log's pane; none for a quest with no poster (a plain
 * notice, and every quest the notice board does not give).
 */
export function postedBy(quest: Pick<QuestDef, "poster">, named: (npcId: string) => string = npcName): string | null {
  return quest.poster ? `Posted by ${named(quest.poster)}` : null;
}

// ---- the golden's shape ----

type Faults = string[];
type Obj = Record<string, unknown>;

const isObject = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const isWhole = (v: unknown, min: number): v is number => Number.isInteger(v) && (v as number) >= min;

/** Names each key of `value` outside `known`: a field the server added that the client does not read. */
function unknownKeys(value: Obj, known: readonly string[], at: string, faults: Faults) {
  for (const key of Object.keys(value)) if (!known.includes(key)) faults.push(`${at}.${key}: not a field the client reads`);
}

function requireText(value: Obj, key: string, at: string, faults: Faults) {
  if (!isText(value[key])) faults.push(`${at}.${key}: want a non-empty string`);
}

/** A quest line (R2): a list of one or more pages, each a non-empty string. */
function requirePages(value: Obj, key: string, at: string, faults: Faults) {
  const line = value[key];
  if (!Array.isArray(line) || line.length === 0 || !line.every(isText)) faults.push(`${at}.${key}: want a list of one or more non-empty pages`);
}

function requireWhole(value: Obj, key: string, min: number, at: string, faults: Faults) {
  if (!isWhole(value[key], min)) faults.push(`${at}.${key}: want a whole number of at least ${min}`);
}

/** A quest's items (FS-JSMBB R1, R5): each whole, ids unique. Returns the ids, for the objectives to name. */
function questItemsFaults(items: unknown, at: string, faults: Faults): Set<string> {
  const ids = new Set<string>();
  if (!Array.isArray(items)) return faults.push(`${at}: want a list`), ids;
  items.forEach((item, i) => {
    const here = `${at}[${i}]`;
    if (!isObject(item)) return void faults.push(`${here}: want an object`);
    unknownKeys(item, ["id", "name", "description", "icon"], here, faults);
    for (const key of ["id", "name", "description", "icon"]) requireText(item, key, here, faults);
    if (isText(item.id)) {
      if (ids.has(item.id)) faults.push(`${here}.id: ${item.id} twice`);
      ids.add(item.id);
    }
  });
  return ids;
}

/** An objective's `delivers` or `collects`, when written: a quest item of its own quest (FS-JSMBB R4). */
function requireQuestItem(o: Obj, key: string, items: Set<string>, at: string, faults: Faults) {
  if (!(key in o)) return;
  if (!isText(o[key]) || !items.has(o[key])) faults.push(`${at}.${key}: want the id of one of the quest's items`);
}

function objectiveFaults(o: unknown, at: string, items: Set<string>, faults: Faults) {
  if (!isObject(o)) return void faults.push(`${at}: want an object`);
  unknownKeys(o, ["label", "count", "kind", "filter", "line", "note", "delivers", "collects", "source"], at, faults);
  requireQuestItem(o, "delivers", items, at, faults);
  requireQuestItem(o, "collects", items, at, faults);
  if ("collects" in o) requireText(o, "source", at, faults);
  else if ("source" in o) faults.push(`${at}.source: want none on an objective that collects nothing`);
  requireText(o, "label", at, faults);
  requireText(o, "note", at, faults);
  if ("line" in o) requirePages(o, "line", at, faults);
  requireWhole(o, "count", 1, at, faults);
  requireText(o, "kind", at, faults);
  if (!isObject(o.filter) || !Object.values(o.filter).every((v) => typeof v === "string"))
    faults.push(`${at}.filter: want an object of strings`);
}

function rewardsFaults(r: unknown, at: string, faults: Faults) {
  if (!isObject(r)) return void faults.push(`${at}: want an object`);
  unknownKeys(r, ["gold", "experience", "items"], at, faults);
  requireWhole(r, "gold", 0, at, faults);
  requireWhole(r, "experience", 0, at, faults);
  if (!Array.isArray(r.items)) return void faults.push(`${at}.items: want a list`);
  r.items.forEach((item, i) => {
    const here = `${at}.items[${i}]`;
    if (!isObject(item)) return void faults.push(`${here}: want an object`);
    unknownKeys(item, ["template_id", "name", "quantity"], here, faults);
    requireText(item, "template_id", here, faults);
    requireText(item, "name", here, faults);
    requireWhole(item, "quantity", 1, here, faults);
  });
}

function linesFaults(l: unknown, at: string, faults: Faults) {
  if (!isObject(l)) return void faults.push(`${at}: want an object`);
  unknownKeys(l, ["offer", "turn_in", "in_progress"], at, faults);
  requirePages(l, "offer", at, faults);
  requirePages(l, "turn_in", at, faults);
  if ("in_progress" in l) requirePages(l, "in_progress", at, faults);
}

function questFaults(q: unknown, at: string, seen: Set<string>, faults: Faults) {
  if (!isObject(q)) return void faults.push(`${at}: want an object`);
  unknownKeys(q, ["id", "name", "description", "giver", "turn_in", "poster", "cadence", "rarity", "summary", "prerequisites", "in_order", "objectives", "rewards", "quest_lines", "quest_items"], at, faults);
  if (typeof q.in_order !== "boolean") faults.push(`${at}.in_order: want true or false`);
  if (typeof q.poster !== "string") faults.push(`${at}.poster: want a string, empty for none`);
  if (!CADENCES.includes(q.cadence as QuestCadence)) faults.push(`${at}.cadence: want daily, weekly, or empty for none`);
  if (!RARITIES.includes(q.rarity as QuestRarity))
    faults.push(`${at}.rarity: want common, uncommon, rare, epic, legendary, or empty for none`);
  if (typeof q.summary !== "string") faults.push(`${at}.summary: want a string, empty for none`);
  for (const key of ["id", "name", "description", "giver", "turn_in"]) requireText(q, key, at, faults);
  if (isText(q.id)) {
    if (seen.has(q.id)) faults.push(`${at}.id: ${q.id} twice`);
    seen.add(q.id);
  }

  const pre = q.prerequisites;
  if (!isObject(pre)) faults.push(`${at}.prerequisites: want an object`);
  else {
    unknownKeys(pre, ["quests", "min_level", "max_level"], `${at}.prerequisites`, faults);
    if (!Array.isArray(pre.quests) || !pre.quests.every(isText)) faults.push(`${at}.prerequisites.quests: want a list of quest ids`);
    requireWhole(pre, "min_level", 0, `${at}.prerequisites`, faults);
    requireWhole(pre, "max_level", 0, `${at}.prerequisites`, faults);
  }

  const items = questItemsFaults(q.quest_items, `${at}.quest_items`, faults);
  if (!Array.isArray(q.objectives) || q.objectives.length === 0) faults.push(`${at}.objectives: want at least one`);
  else q.objectives.forEach((o, i) => objectiveFaults(o, `${at}.objectives[${i}]`, items, faults));

  rewardsFaults(q.rewards, `${at}.rewards`, faults);
  linesFaults(q.quest_lines, `${at}.quest_lines`, faults);
}

/**
 * Every way `file` departs from the shape `QuestDef` describes, each named by where it is
 * (`quests[2].objectives[0].count: ...`); none for a well-formed file. A field the client does not
 * read is a fault too, so the client test fails until the client is taught it.
 */
export function questGoldenFaults(file: unknown): string[] {
  const faults: Faults = [];
  if (!isObject(file)) return ["file: want an object"];
  unknownKeys(file, ["quests"], "file", faults);
  if (!Array.isArray(file.quests)) return [...faults, "quests: want a list"];
  const seen = new Set<string>();
  file.quests.forEach((q, i) => questFaults(q, `quests[${i}]`, seen, faults));
  return faults;
}
