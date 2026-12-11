/**
 * Quests in an NPC's dialogue (FS-VHYYH §G R55, R56), the town's and a field's alike: the card a world
 * opens for an NPC gains, after the NPC's own rows, a row per quest it has for this player. Opening the
 * card reports nothing; a talk is reported only by reading a quest's talk line to its last page.
 *
 * A quest line runs over one page or several (R2). A quest card shows one page at a time with the one
 * choice to go on, as the town folk's tellings do; the quest's details and the card's choices come only on
 * its last page, under the last passage. Esc closes the card on any page. A line of one page is its
 * last, and the card looks as it always did.
 *
 * - An available quest the NPC gives: its row opens a card with the giver's offer line, the quest's
 *   name, objectives and quest rewards, and Accept or Not now. Accept sends `accept_quest` and keeps
 *   the card up, held until the server answers; the quest list that answers a success closes the
 *   conversation, as a turn-in's does (owner, 2026-12-11). A refusal's words stand under the offer line and the card
 *   stays, as the Confessor's price card does.
 * - A held quest ready to turn in to this NPC: its row opens a card with the turn-in line, the quest's
 *   name and quest rewards, and Turn in or Not now. Turn in sends `turn_in_quest` and is held as Accept
 *   is; the quest list that answers a success no longer holds the quest ready (done, or paying out), so
 *   the conversation closes (owner, 2026-12-11). A refusal (a full bag among them) stands under
 *   the turn-in line, the card up and the quest still ready.
 * - A held quest in progress with a talk objective naming this NPC, not yet met, that has a line: its row,
 *   by the quest's name, opens a card with that line, then the quest's name and one choice to close it.
 *   The talk (`talk_to_npc`) is reported as the player reaches the line's last page: at the row's press
 *   for a line of one page, at the last *Go on* for a longer one; once each time it is reached, never on
 *   a redraw, and not at all when the card is closed before it. The card is drawn from the definition,
 *   not the quest list, so it stays up as the talk's progress lands and the row stops standing; it is gone
 *   when the card is next opened, and the quest ready to turn in.
 * - A held quest in progress whose turn-in NPC this is, when its definition has an in-progress line:
 *   its row opens a card with that line and each objective's progress, and one choice to close it.
 *
 * The notice board's card (FS-S7HGK R22) lists its rows in its own order instead: each board quest ready to
 * turn in, each held in progress (one from an earlier period included), each available posting, then each
 * done in the current board period as a faint done row that takes no press and sends nothing. An offer
 * card names a board quest's poster under its name (R21). Its rows stand under two tabs, Daily and Weekly,
 * by each quest's cadence (§Change X22, the owner's tabs of 2026-12-12): the card opens on Daily, a tab
 * picked shows its rows (sending nothing), a fresh list keeps the tab shown, an empty tab shows a faint line
 * in place of rows, and a tab wears the board's mark by its label (X23's rule over its own quests). Under its
 * opening line stands its countdown, "New notices in 3h 12m", to the shown tab's next rollover (X21, with the
 * owner's tabs: Daily's on Daily, Weekly's on Weekly), by the clock it is handed; redrawn with its rows and just
 * past each whole minute while the board's own page is up, until the moment passes and it reads "<1m" until
 * the fresh list. None without `board_rollovers`. It judges no period (X19).
 *
 * The rows are drawn from the quest store as it stands (R58), and drawn again whenever it changes while
 * the card is up. The NPC's own dialogue is the world's, untouched: the rows are added after it, on every
 * page its own choices turn to. The words of a quest are the golden's (R59); the refusal's the server's.
 * Phaser-free: the world hands it its dialogue card and a {@link QuestsPort}.
 */

import { ActionType } from "@/assets/types/client";
import { postedBy, questDefinition, type QuestDef, type QuestLine, type QuestObjectiveDef, type QuestRewards } from "@/data/quests";
import {
  NOTICE_BOARD,
  questsDoneOnBoard,
  questsInProgressFor,
  questsOffered,
  questsReadyFor,
  questsToTalkAbout,
  talkObjective,
  type HeldQuestView,
  type QuestCommand,
  type QuestCommandRefusal,
  type QuestDefinitions,
  type QuestListView,
  type QuestStoreState,
} from "@/stores/questStore";
import { boardCountdown, msUntilTimeLeftChanges } from "@/ui/boardTimeLeft";
import type { QuestsPort } from "./questPort";
import type { Dialogue, DialogueCard, DialogueChoice, DialogueTab, Speaker } from "./telling";

/**
 * One quest row on an NPC's card (R55), in the order they are drawn; `done` is the notice board's alone, a
 * board quest done in the current board period (FS-S7HGK R22).
 */
export type QuestRow =
  | { kind: "offer"; quest: QuestDef }
  | { kind: "ready" | "talk" | "progress"; quest: HeldQuestView }
  | { kind: "done"; quest: QuestDef };

/** What the rows read of the quest list: the notice board's done quests too (FS-S7HGK R16). */
export type QuestRowsView = QuestListView & Partial<Pick<QuestStoreState, "board_done">>;

/** The notice board's two tabs (FS-S7HGK §Change X22, owner 2026-12-12), one per cadence, in the order they stand. */
export type BoardTab = "daily" | "weekly";

const BOARD_TAB_ORDER: readonly BoardTab[] = ["daily", "weekly"];

const BOARD_TAB_LABEL: Readonly<Record<BoardTab, string>> = { daily: "Daily", weekly: "Weekly" };

/** An empty tab's faint line, in place of its rows (owner, 2026-12-12). */
export const BOARD_TAB_EMPTY: Readonly<Record<BoardTab, string>> = { daily: "No notices today.", weekly: "No notices this week." };

/** The tab a board quest stands under: its cadence, and one with none is daily (X1). */
export function boardTabOf(quest: QuestDef): BoardTab {
  return quest.cadence === "weekly" ? "weekly" : "daily";
}

/** A tab as the board's card draws it: its words, the mark beside them, and whether its rows are shown. */
export interface BoardTabView {
  tab: BoardTab;
  label: string;
  mark?: "?" | "!";
  chosen: boolean;
}

/**
 * The board's tabs, `chosen` shown (owner, 2026-12-12): each wears "?" while one of its quests is ready to
 * turn in, else "!" while one is available, else nothing: the board's overhead mark's rule (X23) over that
 * tab's quests alone, so a player on Daily sees that Weekly has something.
 */
export function boardTabs(view: QuestRowsView, chosen: BoardTab, definitions: QuestDefinitions = questDefinition): BoardTabView[] {
  return BOARD_TAB_ORDER.map((tab) => {
    const rows = boardRows(view, definitions, tab);
    const mark = rows.some((r) => r.kind === "ready") ? "?" : rows.some((r) => r.kind === "offer") ? "!" : undefined;
    return { tab, label: BOARD_TAB_LABEL[tab], ...(mark ? { mark } : {}), chosen: tab === chosen };
  });
}

/**
 * The quest rows for the NPC with this id (R55): one per quest it gives that is available, then one per
 * held quest ready to turn in to it, then one per held quest in progress that still asks for a talk with
 * it, then one per held quest in progress whose turn-in NPC it is and whose definition has an in-progress
 * line. The notice board's are {@link boardRows}, those of `tab` (Daily unless said).
 */
export function questRows(
  view: QuestRowsView,
  npcId: string,
  definitions: QuestDefinitions = questDefinition,
  tab: BoardTab = "daily",
): QuestRow[] {
  if (npcId === NOTICE_BOARD) return boardRows(view, definitions, tab);
  return [
    ...questsOffered(view, npcId, definitions).map((quest): QuestRow => ({ kind: "offer", quest })),
    ...questsReadyFor(view, npcId, definitions).map((quest): QuestRow => ({ kind: "ready", quest })),
    ...questsToTalkAbout(view, npcId, definitions).map((quest): QuestRow => ({ kind: "talk", quest })),
    ...questsInProgressFor(view, npcId, definitions).map((quest): QuestRow => ({ kind: "progress", quest })),
  ];
}

/**
 * The notice board's rows under one tab (FS-S7HGK R22, §Change X22), the player's postings of that cadence
 * with their state: each board quest ready to turn in, then each held in progress (every board quest has an
 * in-progress line, R8, so a held one from an earlier period, out of the posting, has its row too), then each
 * available posting, then each done in the current board period. Talk objectives never name the board (R8).
 */
function boardRows(view: QuestRowsView, definitions: QuestDefinitions, tab: BoardTab): QuestRow[] {
  const under = (quest: QuestDef) => boardTabOf(quest) === tab;
  return [
    ...questsReadyFor(view, NOTICE_BOARD, definitions)
      .filter((q) => under(q.definition))
      .map((quest): QuestRow => ({ kind: "ready", quest })),
    ...questsInProgressFor(view, NOTICE_BOARD, definitions)
      .filter((q) => under(q.definition))
      .map((quest): QuestRow => ({ kind: "progress", quest })),
    ...questsOffered(view, NOTICE_BOARD, definitions)
      .filter(under)
      .map((quest): QuestRow => ({ kind: "offer", quest })),
    ...questsDoneOnBoard(view, definitions)
      .filter(under)
      .map((quest): QuestRow => ({ kind: "done", quest })),
  ];
}

/**
 * A quest card's pages (R2, R55): the line's pages as they are, the last followed by a refusal's words
 * right under it when there is one, then the details after a blank line. A line with no pages is one
 * empty page, so there is always a last page to carry the details.
 */
function pagesOf(line: QuestLine | undefined, details: string[], refusal?: string): string[] {
  const pages = line && line.length > 0 ? [...line] : [""];
  const last = pages.length - 1;
  const said = refusal ? `${pages[last]}\n${refusal}` : pages[last];
  pages[last] = [said, "", ...details].join("\n");
  return pages;
}

/** "Rewards: 150 gold, 300 experience, Superior Heal Potion"; none for a quest that gives nothing (R5). */
export function rewardsLine(rewards: QuestRewards): string | undefined {
  const given = [
    ...(rewards.gold > 0 ? [`${rewards.gold} gold`] : []),
    ...(rewards.experience > 0 ? [`${rewards.experience} experience`] : []),
    ...rewards.items.map((item) => (item.quantity > 1 ? `${item.name} x${item.quantity}` : item.name)),
  ];
  return given.length > 0 ? `Rewards: ${given.join(", ")}` : undefined;
}

/**
 * The offer card's pages (R55): the giver's offer line page by page; on the last, a refusal's words right
 * under it when there is one, then the quest's name, a board quest's "Posted by" line when it has a poster
 * (FS-S7HGK R21), each objective (its count after a colon when more than one) and its quest rewards.
 */
export function offerPages(quest: QuestDef, refusal?: string): string[] {
  const objectives = quest.objectives.map((o) => (o.count > 1 ? `${o.label}: ${o.count}` : o.label));
  const rewards = rewardsLine(quest.rewards);
  const poster = postedBy(quest);
  return pagesOf(quest.quest_lines.offer, [quest.name, ...(poster ? [poster] : []), ...objectives, ...(rewards ? ["", rewards] : [])], refusal);
}

/** The turn-in card's pages (R55): the turn-in line; on the last, a refusal's words right under it, the quest's name and its quest rewards. */
export function turnInPages(quest: QuestDef, refusal?: string): string[] {
  const rewards = rewardsLine(quest.rewards);
  return pagesOf(quest.quest_lines.turn_in, [quest.name, ...(rewards ? ["", rewards] : [])], refusal);
}

/** The talk card's pages (R55): what the talk objective's NPC says about the quest; on the last, the quest's name. */
export function talkPages(quest: QuestDef, objective: QuestObjectiveDef): string[] {
  return pagesOf(objective.line, [quest.name]);
}

/** The in-progress card's pages (R55): the turn-in NPC's in-progress line; on the last, the name and each objective's `n / count`. */
export function progressPages(held: HeldQuestView): string[] {
  const objectives = held.objectives.map((o) => `${o.label}: ${o.progress} / ${o.count}`);
  return pagesOf(held.definition.quest_lines.in_progress, [held.definition.name, ...objectives]);
}

/** The commands a quest card sends, whose refusals it shows and clears (R55). */
const CARD_COMMANDS: readonly QuestCommand[] = [ActionType.AcceptQuest, ActionType.TurnInQuest];

/** One page of a quest's card: which quest, which card, and which of its pages (0 the first). A done row opens none. */
type QuestPage = { kind: Exclude<QuestRow["kind"], "done">; questId: string; passage: number };

/** Which page of the conversation is up: the NPC's own (one of its pages), or a page of one quest's card. */
type Page<H, P> = { kind: "npc"; own: Dialogue<H, P> } | QuestPage;

/** The one choice of the talk and in-progress cards' last page (R55): close it. */
const FAREWELL = { id: "farewell", label: "Farewell", register: "cancel" } as const;

/**
 * How a quest row is labelled on the NPC's card (R55): an offer or a talk by its name, a held quest with its
 * state, a board quest done in the current period as done (FS-S7HGK R22).
 */
const ROW_LABEL: Record<QuestRow["kind"], (name: string) => string> = {
  offer: (name) => name,
  ready: (name) => `${name} (ready to turn in)`,
  talk: (name) => name,
  progress: (name) => `${name} (in progress)`,
  done: (name) => `${name} (done)`,
};

/** The clock the notice board's countdown reads, and the timer that redraws it (FS-S7HGK §Change X21). */
export interface TalkClock {
  /** The client's clock, unix ms. */
  now(): number;
  /** Runs `run` once after `ms`; the returned function stops it. */
  after(ms: number, run: () => void): () => void;
}

/** The browser's clock and timers. */
const SYSTEM_CLOCK: TalkClock = {
  now: () => Date.now(),
  after: (ms, run) => {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
};

/** The conversation open now: whose, its first page (the one a quest card turns back to), and what is shown. */
interface Talking<H, P> {
  npcId: string;
  first: Dialogue<H, P>;
  page: Page<H, P>;
  shown: Dialogue<H, P>;
}

export class QuestTalk<H, P> {
  private talking?: Talking<H, P>;
  /** The store's hold while a conversation is up. */
  private unsubscribe?: () => void;
  /** An accept or turn in sent and not yet answered: the list and refusal it was sent under. */
  private waiting?: { command: QuestCommand; available: readonly string[]; refusal: QuestCommandRefusal | null };
  /** The notice board's tab shown: Daily as the board is spoken to, kept over a fresh list and a quest's card (owner, 2026-12-12). */
  private boardTab: BoardTab = "daily";
  /** Stops the timer that redraws the board's countdown, while one is armed (X21). */
  private stopCounting?: () => void;

  constructor(
    private readonly card: DialogueCard<H, P>,
    private readonly quests: QuestsPort,
    private readonly definitions: QuestDefinitions = questDefinition,
    private readonly clock: TalkClock = SYSTEM_CLOCK,
  ) {}

  /**
   * The player spoke to an NPC: with an NPC id its card opens with the quest rows after its own (R55).
   * Without one it opens as it always did. Nothing is sent either way: a talk is reported by its row (R56).
   */
  talk(speaker: Speaker, npcId: string | undefined, own: Dialogue<H, P>): void {
    this.boardTab = "daily";
    if (!npcId) {
      this.card.talk(speaker, own);
      return;
    }
    this.card.talk(speaker, this.enter(npcId, own, { kind: "npc", own }));
  }

  /**
   * The card closed (a page turn closes it too): the conversation is let go, and a refusal of a command
   * a quest card sends with it (R55). Another piece's refusal (the log's abandon) is left alone.
   */
  closed(): void {
    this.talking = undefined;
    this.waiting = undefined;
    this.countDown();
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    const refusal = this.quests.view().refusal;
    if (refusal && CARD_COMMANDS.includes(refusal.command)) this.quests.clearRefusal();
  }

  /** `page` of the NPC's conversation drawn and made the one open; a quest no longer there turns back to `first`. */
  private enter(npcId: string, first: Dialogue<H, P>, page: Page<H, P>): Dialogue<H, P> {
    const drawn = this.draw(npcId, first, page);
    const landed: Page<H, P> = drawn ? page : { kind: "npc", own: first };
    const shown = drawn ?? this.withRows(npcId, first, first);
    this.talking = { npcId, first, page: landed, shown };
    this.unsubscribe ??= this.quests.subscribe(() => this.redraw());
    this.countDown();
    return shown;
  }

  /**
   * The board's countdown kept counting (FS-S7HGK §Change X21): while the board's own page is up with a moment
   * still ahead, one timer redraws it just past the clock's next whole minute, when it may next read
   * differently; on any other page, past the moment, without `board_rollovers`, or closed, none. Each draw
   * arms it afresh.
   */
  private countDown(): void {
    this.stopCounting?.();
    this.stopCounting = undefined;
    const talking = this.talking;
    const moment = this.boardMoment();
    const now = this.clock.now();
    if (!talking || talking.npcId !== NOTICE_BOARD || talking.page.kind !== "npc" || moment === undefined || now >= moment) return;
    this.stopCounting = this.clock.after(msUntilTimeLeftChanges(now), () => {
      this.stopCounting = undefined;
      this.redraw();
    });
  }

  /** The shown tab's next rollover moment, the board's countdown's (X21); none without `board_rollovers`. */
  private boardMoment(): number | undefined {
    return this.quests.view().board_rollovers?.[this.boardTab];
  }

  /** A page as the quest list stands now; none for a quest card whose quest is no longer there. */
  private draw(npcId: string, first: Dialogue<H, P>, page: Page<H, P>): Dialogue<H, P> | undefined {
    const view = this.quests.view();
    if (page.kind === "npc") return this.withRows(npcId, first, page.own);
    const paged = (pages: string[], last: DialogueChoice<H, P>[]) => this.paged(npcId, first, page, pages, last);
    if (page.kind === "offer") {
      const quest = questsOffered(view, npcId, this.definitions).find((q) => q.id === page.questId);
      return quest && paged(offerPages(quest, this.refusalFor(ActionType.AcceptQuest, quest.id)), this.offerChoices(quest));
    }
    if (page.kind === "ready") {
      const ready = questsReadyFor(view, npcId, this.definitions).find((q) => q.definition.id === page.questId);
      return (
        ready &&
        paged(turnInPages(ready.definition, this.refusalFor(ActionType.TurnInQuest, page.questId)), this.turnInChoices(ready.definition))
      );
    }
    if (page.kind === "talk") {
      // from the definition, not the list: the talk's own progress must not take the card from the player
      const pages = this.talkPagesFor(npcId, page.questId);
      return pages && paged(pages, [FAREWELL]);
    }
    const held = questsInProgressFor(view, npcId, this.definitions).find((q) => q.definition.id === page.questId);
    return held && paged(progressPages(held), [FAREWELL]);
  }

  /** The talk card's pages for a quest's talk objective naming this NPC, from its definition; none without one. */
  private talkPagesFor(npcId: string, questId: string): string[] | undefined {
    const quest = this.definitions(questId);
    const objective = quest && talkObjective(quest, npcId);
    return objective && talkPages(quest, objective);
  }

  /**
   * One page of a quest's card (R2, R55): a page before the last offers only *Go on*, as a telling's
   * passage does (Esc still closes the card); the last carries the card's own choices.
   */
  private paged(npcId: string, first: Dialogue<H, P>, page: QuestPage, pages: string[], last: DialogueChoice<H, P>[]): Dialogue<H, P> {
    const at = Math.min(page.passage, pages.length - 1);
    const choices: DialogueChoice<H, P>[] =
      at < pages.length - 1
        ? [{ id: "on", label: "Go on", register: "actionable", next: () => this.arrive(npcId, first, { ...page, passage: at + 1 }) }]
        : last;
    return { role: first.role, line: pages[at], choices };
  }

  /**
   * The player turned to a page of a quest's card, by its row or by *Go on*: reaching a talk line's last
   * page is the talk, reported once as it is reached (R56); then the page is drawn. A redraw draws the
   * page again through {@link enter} and sends nothing.
   */
  private arrive(npcId: string, first: Dialogue<H, P>, page: QuestPage): Dialogue<H, P> {
    if (page.kind === "talk") {
      const pages = this.talkPagesFor(npcId, page.questId);
      if (pages && page.passage >= pages.length - 1) this.quests.talked(npcId);
    }
    return this.enter(npcId, first, page);
  }

  /**
   * The NPC's own page with the quest rows after its own choices (R55), but for those of its own marked to
   * come after the rows (the notice board's Leave, FS-S7HGK R19). A choice of its own that turns the page
   * turns to a page that carries them too. The notice board's page has its tabs, the shown tab's rows, and
   * its empty line where that tab has none ({@link boardPage}).
   */
  private withRows(npcId: string, first: Dialogue<H, P>, own: Dialogue<H, P>): Dialogue<H, P> {
    const turning = own.choices.map((choice): DialogueChoice<H, P> => {
      const next = choice.next;
      return next ? { ...choice, next: (host) => this.enter(npcId, first, { kind: "npc", own: next(host) }) } : choice;
    });
    const rows = questRows(this.quests.view(), npcId, this.definitions, this.boardTab).map((row): DialogueChoice<H, P> => {
      if (row.kind === "done") {
        // the notice board's done row only tells: faint, never picked, nothing sent (FS-S7HGK R22)
        return { id: `done-${row.quest.id}`, label: ROW_LABEL.done(row.quest.name), register: "faint" };
      }
      const quest = row.kind === "offer" ? row.quest : row.quest.definition;
      const id = quest.id;
      return {
        id: `quest-${id}`,
        label: ROW_LABEL[row.kind](quest.name),
        register: "actionable",
        next: () => this.arrive(npcId, first, { kind: row.kind, questId: id, passage: 0 }),
      };
    });
    const page: { rows: DialogueChoice<H, P>[]; tabs?: DialogueTab<H, P>[]; line?: string } =
      npcId === NOTICE_BOARD ? this.boardPage(npcId, first, own, rows) : { rows };
    return {
      ...own,
      line: page.line ?? own.line,
      choices: [...turning.filter((c) => !c.afterRows), ...page.rows, ...turning.filter((c) => c.afterRows)],
      ...(page.tabs ? { tabs: page.tabs } : {}),
    };
  }

  /**
   * The notice board's tabs over the shown tab's rows (FS-S7HGK §Change X22, owner 2026-12-12): a tab not
   * shown turns to the board's page with its rows, sending nothing; a tab with no rows shows its faint line,
   * which only tells, as a done row does. Its opening line with the countdown to the shown tab's rollover
   * under it (X21); the line alone without `board_rollovers`.
   */
  private boardPage(
    npcId: string,
    first: Dialogue<H, P>,
    own: Dialogue<H, P>,
    rows: DialogueChoice<H, P>[],
  ): { rows: DialogueChoice<H, P>[]; tabs: DialogueTab<H, P>[]; line: string } {
    const tabs = boardTabs(this.quests.view(), this.boardTab, this.definitions).map(
      ({ tab, label, mark, chosen }): DialogueTab<H, P> => ({
        id: `tab-${tab}`,
        label,
        ...(mark ? { mark } : {}),
        chosen,
        next: () => {
          this.boardTab = tab;
          return this.enter(npcId, first, { kind: "npc", own });
        },
      }),
    );
    const empty: DialogueChoice<H, P> = { id: "board-empty", label: BOARD_TAB_EMPTY[this.boardTab], register: "faint" };
    const moment = this.boardMoment();
    const line = moment === undefined ? own.line : `${own.line}\n${boardCountdown(moment, this.clock.now())}`;
    return { rows: rows.length > 0 ? rows : [empty], tabs, line };
  }

  /** An available quest's choices, on its card's last page (R55): Accept, held while its send is unanswered, and Not now. */
  private offerChoices(quest: QuestDef): DialogueChoice<H, P>[] {
    return [
      {
        id: "accept",
        label: "Accept",
        register: "actionable",
        act: () => this.send(ActionType.AcceptQuest, () => this.quests.accept(quest.id)),
        stays: true,
        enabled: () => this.waiting === undefined,
        // a yes that commits the player (FS-WDM0X § Change M12)
        sound: "confirm",
      },
      { id: "not_now", label: "Not now", register: "cancel" },
    ];
  }

  /** A ready quest's choices, on its card's last page (R55): Turn in, held while its send is unanswered, and Not now. */
  private turnInChoices(quest: QuestDef): DialogueChoice<H, P>[] {
    return [
      {
        id: "turn_in",
        label: "Turn in",
        register: "actionable",
        act: () => this.send(ActionType.TurnInQuest, () => this.quests.turnIn(quest.id)),
        stays: true,
        enabled: () => this.waiting === undefined,
        // a yes that commits the player, as Accept (FS-WDM0X § Change M12)
        sound: "confirm",
      },
      { id: "not_now", label: "Not now", register: "cancel" },
    ];
  }

  /** The server's words refusing this command for this quest, if that is the refusal standing. */
  private refusalFor(command: QuestCommand, questId: string): string | undefined {
    const refusal = this.quests.view().refusal;
    if (!refusal || refusal.command !== command || refusal.quest_id !== questId) return undefined;
    return refusal.message;
  }

  /**
   * A card's command sent, its choice held until the answer: a new quest list (every list replaces the
   * available ids; a `quest_progress` does not) or a new refusal.
   */
  private send(command: QuestCommand, sending: () => void): void {
    const { available, refusal } = this.quests.view();
    this.waiting = { command, available, refusal };
    sending();
  }

  /**
   * The quest list or a refusal changed under the open card: the page drawn again as it now stands, the
   * bust as it was cut (R55). A new list or refusal answers a waiting accept or turn in. A card the conversation did
   * not draw (the Spire's door, a price card redrawn by its world) is left alone.
   */
  private redraw(): void {
    const talking = this.talking;
    const open = this.card.open;
    if (!talking || !open || open.dialogue !== talking.shown) return;
    const { available, refusal } = this.quests.view();
    const answered = this.waiting && (available !== this.waiting.available || refusal !== this.waiting.refusal) ? this.waiting : undefined;
    if (answered) this.waiting = undefined;
    // a turn in answered by a list that no longer holds the quest ready (done, or paying out) ends the
    // conversation, as the genre does (owner, 2026-12-11, at the browser check); a refusal keeps it up
    if (answered?.command === ActionType.TurnInQuest && refusal === answered.refusal && talking.page.kind === "ready") {
      const questId = talking.page.questId;
      if (!questsReadyFor(this.quests.view(), talking.npcId, this.definitions).some((q) => q.definition.id === questId)) {
        this.card.close();
        return;
      }
    }
    // an accept answered by a list that no longer offers the quest ends the conversation too, so the
    // player sets off at once (owner, 2026-12-11, at the browser check); a refusal keeps it up
    if (answered?.command === ActionType.AcceptQuest && refusal === answered.refusal && talking.page.kind === "offer") {
      const questId = talking.page.questId;
      if (!available.includes(questId)) {
        this.card.close();
        return;
      }
    }
    const shown = this.enter(talking.npcId, talking.first, talking.page);
    this.card.stand({ ...open, dialogue: shown });
    this.card.send();
  }
}
