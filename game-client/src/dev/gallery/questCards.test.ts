import { describe, expect, it } from "vitest";
import type { World } from "@/ui/uiBridge";
import type { QuestNotice, QuestNoticeKind } from "@/ui/questNotices";
import type { QuestMarkKind } from "@/render/markers";
import { questTabCells } from "@/ui/questItemsTab";
import { LOGICAL_HEIGHT, LOGICAL_MAX_WIDTH, LOGICAL_MIN_WIDTH } from "@/render/viewport";
import { noticeBoardFrame, paperIn } from "@/ui/noticeBoardLayout";
import {
  BOARD_NOTICE_CELL,
  BOARD_NOTICE_RARITY_CARDS,
  BOARD_NOTICE_STATE_CARDS,
  QUEST_MARK_COLUMNS,
  QUEST_MARK_ROWS,
  QUEST_NOTICE_CARDS,
  QUEST_TAB_CARDS,
  questMarkCell,
  type QuestNoticeStage,
} from "./questCards";

// The owner's quests browser check, 2026-12-11 (I-VHYYH-19): the quest pieces a player sees are on the dev
// gallery, driven by the game's own pieces: every notice line in each world's look (FS-VHYYH R57), the
// QUEST COMPLETE banner alone, two in turn and under less motion, and every NPC quest mark (R54).

/** Every kind of quest notice, keyed so a new kind fails the typecheck until it is listed. */
const KINDS: Record<QuestNoticeKind, true> = { progress: true, ready: true, rewarded: true };
/** Every quest mark, keyed as the kinds are. */
const MARKS: Record<QuestMarkKind, true> = { available: true, ready: true, talk: true };

type Said = { world: World | null; lessMotion: boolean; notice: QuestNotice | null };

/** A card played on a stage that keeps what it was told, in order. */
function played(card: (typeof QUEST_NOTICE_CARDS)[number]): Said[] {
  const said: Said[] = [];
  let world: World | null = null;
  let lessMotion = false;
  const stage: QuestNoticeStage = {
    in: (w) => void (world = w),
    lessMotion: () => void (lessMotion = true),
    say: (notice) => void said.push({ world, lessMotion, notice }),
  };
  card.play(stage);
  return said;
}

const all = () => QUEST_NOTICE_CARDS.flatMap((card) => played(card).map((s) => ({ card: card.name, ...s })));

describe("the gallery's quest notice cards", () => {
  it("should give every card a name, and say at least one notice in a world named first", () => {
    for (const card of QUEST_NOTICE_CARDS) {
      expect(card.name.trim(), "a card needs a name").not.toBe("");
      const said = played(card);
      expect(said.length, `${card.name} says nothing`).toBeGreaterThan(0);
      for (const s of said) expect(s.world, `${card.name} says before naming its world`).not.toBeNull();
    }
  });

  it("should word every notice from the golden: none comes out empty", () => {
    const empty = all().filter((s) => s.notice === null).map((s) => s.card);
    expect(empty, "a sample quest the golden no longer words; pick another in questCards.ts").toEqual([]);
  });

  it("should show every kind of notice, in a run's look and in the town's or a field's line", () => {
    const shown = new Set(all().map((s) => `${s.notice?.kind}:${s.world === "run" ? "run" : "line"}`));
    for (const kind of Object.keys(KINDS)) expect(shown, `no card says a ${kind} notice`).toContain(`${kind}:line`);
    // a count and a quest ready in a run too (the same line there, owner 2026-12-11); a turn-in is never in a run
    expect(shown).toContain("progress:run");
    expect(shown).toContain("ready:run");
  });

  it("should name the quest, the banner's words, on every turn-in at the turn-in and on nothing else (owner, 2026-12-11)", () => {
    const turnIns = all().filter((s) => s.notice?.kind === "rewarded" && s.notice.quest);
    expect(turnIns.length).toBeGreaterThan(0);
    for (const s of all()) if (s.notice?.kind !== "rewarded") expect(s.notice?.quest, s.card).toBeUndefined();
    expect(all().some((s) => s.notice?.kind === "rewarded" && !s.notice.quest), "no card pays owed rewards at a seat").toBe(true);
  });

  it("should have a card that turns two quests in at once, in one world, so their banners wait their turn", () => {
    const queued = QUEST_NOTICE_CARDS.map(played).find((said) => {
      const banners = said.filter((s) => s.notice?.quest);
      return banners.length === 2 && banners[0].notice?.quest !== banners[1].notice?.quest && banners[0].world === banners[1].world;
    });
    expect(queued, "no card turns two quests in at once").toBeDefined();
  });

  it("should have a card whose banner enters under less motion, and only that one", () => {
    const less = QUEST_NOTICE_CARDS.filter((card) => played(card).some((s) => s.lessMotion && s.notice?.quest));
    expect(less).toHaveLength(1);
  });
});

describe("the gallery's quest mark cells", () => {
  it("should mark each NPC by the game's own rule: its giver and turn-in NPC an exclamation and a question mark, none in progress", () => {
    for (const row of QUEST_MARK_ROWS.filter((r) => r.npc.npc_id !== "bellringer")) {
      expect(QUEST_MARK_COLUMNS.map((column) => questMarkCell(row, column)), row.name).toEqual(["available", "ready", null]);
    }
  });

  it("should mark the NPC a quest in progress sends the player to with the question mark, and only then (owner, 2026-12-11)", () => {
    const asked = QUEST_MARK_ROWS.find((r) => r.npc.npc_id === "bellringer");
    expect(asked).toBeDefined();
    expect(QUEST_MARK_COLUMNS.map((column) => questMarkCell(asked!, column))).toEqual([null, null, "talk"]);
  });

  it("should show every mark, and both of the game's placings: over the name and over a function NPC's sigil, in the town and a field", () => {
    const marks = new Set(QUEST_MARK_ROWS.flatMap((row) => QUEST_MARK_COLUMNS.map((column) => questMarkCell(row, column))));
    for (const mark of Object.keys(MARKS)) expect(marks).toContain(mark);
    expect(QUEST_MARK_ROWS.some((row) => row.world === "hub" && row.npc.function !== "")).toBe(true);
    expect(QUEST_MARK_ROWS.some((row) => row.world === "hub" && row.npc.function === "")).toBe(true);
    expect(QUEST_MARK_ROWS.some((row) => row.world === "field")).toBe(true);
  });
});

// FS-JSMBB §E R30 (I-JSMBB-5): the Quests section shows the inventory's Quest tab with a delivery item, a
// collected item stacked, and empty.
describe("the gallery's Quest tab cards", () => {
  it("should name every card", () => {
    for (const card of QUEST_TAB_CARDS) expect(card.name.trim()).not.toBe("");
  });

  it("should show a delivery item, a collected item stacked, and the empty tab", () => {
    const all = QUEST_TAB_CARDS.flatMap((card) => card.carried);
    expect(all.some((c) => c.kind === "delivery"), "no card carries a delivery item").toBe(true);
    const stacked = all.filter((c) => c.kind === "collected" && c.count > 1);
    expect(stacked.length, "no card carries a collected item stacked").toBeGreaterThan(0);
    for (const c of stacked) expect(questTabCells([c])[0].stack).toMatch(/^×\d+$/);
    expect(QUEST_TAB_CARDS.some((card) => card.carried.length === 0), "no card shows the empty tab").toBe(true);
  });

  it("should carry the shipped quests' items, read from the golden: the Sealed Letter and the Boar Hides (FS-JSMBB R31, R32)", () => {
    const carried = QUEST_TAB_CARDS.flatMap((card) => card.carried).map((c) => `${c.questId}/${c.item.id}`);
    expect(carried).toEqual(["the_sealed_letter/letter", "hides_for_the_ploughman/hide"]);
  });
});

// FS-S7HGK §Change: The notice board window W19 (I-S7HGK-19): the quests family's notices card shows a notice of
// each rarity and of each state, made by the window's own model from the golden's board quests.
describe("the gallery's board notice cards", () => {
  it("should show a notice of every rarity, in the ramp's order", () => {
    expect(BOARD_NOTICE_RARITY_CARDS.map((c) => c.notice.rarity)).toEqual(["common", "uncommon", "rare", "epic", "legendary"]);
    for (const card of BOARD_NOTICE_RARITY_CARDS) expect(card.notice.state).toBe("available");
  });

  it("should take its names and summaries from the golden", () => {
    for (const card of [...BOARD_NOTICE_RARITY_CARDS, ...BOARD_NOTICE_STATE_CARDS]) {
      expect(card.notice.name.trim(), card.name).not.toBe("");
      expect(card.notice.summary.trim(), card.name).not.toBe("");
    }
  });

  it("should show a notice in every state, and one chosen", () => {
    expect(BOARD_NOTICE_STATE_CARDS.map((c) => c.notice.state)).toEqual(["available", "taken", "ready", "done", "available"]);
    expect(BOARD_NOTICE_STATE_CARDS.filter((c) => c.chosen)).toHaveLength(1);
  });
});

// Review, 2026-12-12 (W19): the gallery's notices stand on the window's own cells, so a summary wraps there as in game.
describe("the gallery's board notices cell", () => {
  it("should be the window's cell, its paper the window's paper, at every logical width", () => {
    for (const width of [LOGICAL_MIN_WIDTH, LOGICAL_MAX_WIDTH]) {
      const cell = noticeBoardFrame({ width, height: LOGICAL_HEIGHT }).cells[0];
      expect({ width: BOARD_NOTICE_CELL.width, height: BOARD_NOTICE_CELL.height }).toEqual({ width: cell.width, height: cell.height });
      expect(paperIn({ ...BOARD_NOTICE_CELL, x: 0, y: 0 })).toMatchObject({ width: paperIn(cell).width, height: paperIn(cell).height });
    }
    expect(paperIn({ ...BOARD_NOTICE_CELL, x: 0, y: 0 })).toMatchObject({ width: 153, height: 180 });
  });
});
