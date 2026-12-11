/**
 * Test fixture: board quests (FS-S7HGK §B R4–R6), for the tests of the notice board's card, mark and
 * "Posted by" line. The golden carries the shipped pool, the eighteen `board_*` quests (twelve daily,
 * six weekly); these notices are the tests' own, so retuning that pool's content never moves them.
 * Shaped as the golden carries them: given and turned in at the notice board, each with an
 * in-progress line (R8), a poster or none (a plain notice), daily or weekly (FS-S7HGK §Change X1), with a
 * rarity and a summary (§Change W1, W2).
 */

import { questDefinition, type QuestDef } from "./quests";

const board = (over: Partial<QuestDef> & Pick<QuestDef, "id" | "name">): QuestDef => ({
  description: "A notice of the fixture.",
  giver: "notice_board",
  turn_in: "notice_board",
  poster: "",
  cadence: "daily",
  rarity: "common",
  summary: "A notice of the fixture.",
  prerequisites: { quests: [], min_level: 1, max_level: 5 },
  in_order: false,
  objectives: [{ label: "Wolves put down", count: 4, kind: "monster_killed", filter: {}, note: "The fold is quiet." }],
  rewards: { gold: 60, experience: 0, items: [] },
  quest_lines: { offer: ["Wolves at the fold again."], turn_in: ["The fold sleeps."], in_progress: ["Still they howl."] },
  quest_items: [],
  ...over,
});

/** Posted by the Cottar. */
export const WOLVES = board({ id: "fixture_wolves", name: "Wolves at the Fold", poster: "cottar" });
/** A plain notice, the town's own: no poster. */
export const TALLOW = board({ id: "fixture_tallow", name: "Tallow for the Chapel" });
/** Posted by the Smith. */
export const ORE = board({ id: "fixture_ore", name: "Ore from the Deep", poster: "smith" });
/** Posted by the Drover. */
export const STRAYS = board({ id: "fixture_strays", name: "Strays on the Moor", poster: "drover" });

/** Weekly, posted by the Gravedigger (FS-S7HGK §Change X1). */
export const CAIRN = board({ id: "fixture_weekly_cairn", name: "Fifty at the Cairn", poster: "gravedigger", cadence: "weekly" });
/** Weekly, a plain notice. */
export const ASH = board({ id: "fixture_weekly_ash", name: "Ash for the Chapel", cadence: "weekly" });

export const BOARD_FIXTURES: readonly QuestDef[] = [WOLVES, TALLOW, ORE, STRAYS, CAIRN, ASH];

const BY_ID: ReadonlyMap<string, QuestDef> = new Map(BOARD_FIXTURES.map((q) => [q.id, q]));

/** The board fixtures, then the golden's definitions. */
export function boardDefinitions(id: string): QuestDef | undefined {
  return BY_ID.get(id) ?? questDefinition(id);
}
