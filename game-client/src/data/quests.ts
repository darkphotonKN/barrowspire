/**
 * The quests as the client knows them (FS-VHYYH R8, R59): each quest's name, description, quest giver,
 * turn-in NPC, objective labels and counts (and a talk objective's line), quest rewards and quest lines,
 * read from the golden.
 *
 * `quests.golden.json` is written by the Go test that holds game-service's quest definitions to it
 * (internal/quest, `-update` to rewrite) and is never hand-edited. `quests.test.ts` holds the file to
 * the shape below through `questGoldenFaults`, so a definition the server changes in a way the client
 * does not read fails there before it reaches a player. An id the golden lacks has no definition: a
 * held or available quest without one is void on this side too (R9), and the quest store's selectors
 * drop it. Pure data, no Phaser.
 */

import golden from "./quests.golden.json";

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

/** One quest as the golden carries it (R2, R8). NPCs are named by NPC id (R7). */
export interface QuestDef {
  id: string;
  name: string;
  description: string;
  giver: string;
  turn_in: string;
  prerequisites: { quests: string[]; min_level: number };
  /**
   * The objectives are steps, done in order: only the first not yet met counts, and the player sees the
   * steps up to it, a later one appearing as the one before it is met (owner, 2026-12-11, at the browser check).
   */
  in_order: boolean;
  objectives: QuestObjectiveDef[];
  rewards: QuestRewards;
  quest_lines: QuestLines;
}

/** Every quest the server defines, in the golden's order (by id). */
export const QUESTS: readonly QuestDef[] = golden.quests as QuestDef[];

const BY_ID: ReadonlyMap<string, QuestDef> = new Map(QUESTS.map((q) => [q.id, q]));

/** A quest's definition, none for an id the golden lacks (R9). */
export function questDefinition(id: string): QuestDef | undefined {
  return BY_ID.get(id);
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

function objectiveFaults(o: unknown, at: string, faults: Faults) {
  if (!isObject(o)) return void faults.push(`${at}: want an object`);
  unknownKeys(o, ["label", "count", "kind", "filter", "line", "note"], at, faults);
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
  unknownKeys(q, ["id", "name", "description", "giver", "turn_in", "prerequisites", "in_order", "objectives", "rewards", "quest_lines"], at, faults);
  if (typeof q.in_order !== "boolean") faults.push(`${at}.in_order: want true or false`);
  for (const key of ["id", "name", "description", "giver", "turn_in"]) requireText(q, key, at, faults);
  if (isText(q.id)) {
    if (seen.has(q.id)) faults.push(`${at}.id: ${q.id} twice`);
    seen.add(q.id);
  }

  const pre = q.prerequisites;
  if (!isObject(pre)) faults.push(`${at}.prerequisites: want an object`);
  else {
    unknownKeys(pre, ["quests", "min_level"], `${at}.prerequisites`, faults);
    if (!Array.isArray(pre.quests) || !pre.quests.every(isText)) faults.push(`${at}.prerequisites.quests: want a list of quest ids`);
    requireWhole(pre, "min_level", 0, `${at}.prerequisites`, faults);
  }

  if (!Array.isArray(q.objectives) || q.objectives.length === 0) faults.push(`${at}.objectives: want at least one`);
  else q.objectives.forEach((o, i) => objectiveFaults(o, `${at}.objectives[${i}]`, faults));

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
