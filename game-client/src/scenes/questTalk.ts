/**
 * Quests in an NPC's dialogue (FS-VHYYH §G R55, R56), the town's and a field's alike: the card a world
 * opens for an NPC gains, after the NPC's own rows, a row per quest it has for this player. Opening the
 * card reports nothing; a talk is reported only by pressing a quest's talk row.
 *
 * - An available quest the NPC gives: its row opens a card with the giver's offer line, the quest's
 *   name, objectives and quest rewards, and Accept or Not now. Accept sends `accept_quest` and keeps
 *   the card up, held until the server answers; the quest list that answers a success turns the card
 *   back to the NPC's own, the row gone. A refusal's words stand under the offer line and the card
 *   stays, as the Confessor's price card does.
 * - A held quest ready to turn in to this NPC: its row opens a card with the turn-in line, the quest's
 *   name and quest rewards, and Turn in or Not now. Turn in sends `turn_in_quest` and is held as Accept
 *   is; the quest list that answers a success no longer holds the quest ready (done, or paying out), so
 *   the conversation closes (owner, 2026-12-11). A refusal (a full bag among them) stands under
 *   the turn-in line, the card up and the quest still ready.
 * - A held quest in progress with a talk objective naming this NPC, not yet met, that has a line: its row,
 *   by the quest's name, reports the talk (`talk_to_npc`, once a press) and opens a card with that line
 *   and the quest's name, and one choice to close it. The card is drawn from the definition, not the
 *   quest list, so it stays up as the talk's progress lands and the row stops standing; it is gone when
 *   the card is next opened, and the quest ready to turn in.
 * - A held quest in progress whose turn-in NPC this is, when its definition has an in-progress line:
 *   its row opens a card with that line and each objective's progress, and one choice to close it.
 *
 * The rows are drawn from the quest store as it stands (R58), and drawn again whenever it changes while
 * the card is up. The NPC's own dialogue is the world's, untouched: the rows are added after it, on every
 * page its own choices turn to. The words of a quest are the golden's (R59); the refusal's the server's.
 * Phaser-free: the world hands it its dialogue card and a {@link QuestsPort}.
 */

import { ActionType } from "@/assets/types/client";
import { questDefinition, type QuestDef, type QuestLine, type QuestObjectiveDef, type QuestRewards } from "@/data/quests";
import {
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
} from "@/stores/questStore";
import type { QuestsPort } from "./questPort";
import type { Dialogue, DialogueCard, DialogueChoice, Speaker } from "./telling";

/** One quest row on an NPC's card (R55), in the order they are drawn. */
export type QuestRow = { kind: "offer"; quest: QuestDef } | { kind: "ready" | "talk" | "progress"; quest: HeldQuestView };

/**
 * The quest rows for the NPC with this id (R55): one per quest it gives that is available, then one per
 * held quest ready to turn in to it, then one per held quest in progress that still asks for a talk with
 * it, then one per held quest in progress whose turn-in NPC it is and whose definition has an in-progress
 * line.
 */
export function questRows(view: QuestListView, npcId: string, definitions: QuestDefinitions = questDefinition): QuestRow[] {
  return [
    ...questsOffered(view, npcId, definitions).map((quest): QuestRow => ({ kind: "offer", quest })),
    ...questsReadyFor(view, npcId, definitions).map((quest): QuestRow => ({ kind: "ready", quest })),
    ...questsToTalkAbout(view, npcId, definitions).map((quest): QuestRow => ({ kind: "talk", quest })),
    ...questsInProgressFor(view, npcId, definitions).map((quest): QuestRow => ({ kind: "progress", quest })),
  ];
}

/** A quest line's pages as one passage. */
const whole = (line: QuestLine | undefined): string => (line ?? []).join("\n");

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
 * The offer card's words (R55): the giver's offer line, a refusal's words right under it when there is
 * one, then the quest's name, each objective (its count after a colon when more than one) and its quest
 * rewards.
 */
export function offerLine(quest: QuestDef, refusal?: string): string {
  const said = refusal ? `${whole(quest.quest_lines.offer)}\n${refusal}` : whole(quest.quest_lines.offer);
  const objectives = quest.objectives.map((o) => (o.count > 1 ? `${o.label}: ${o.count}` : o.label));
  const rewards = rewardsLine(quest.rewards);
  return [said, "", quest.name, ...objectives, ...(rewards ? ["", rewards] : [])].join("\n");
}

/** The turn-in card's words (R55): the turn-in line, a refusal's words right under it, the quest's name and its quest rewards. */
export function turnInLine(quest: QuestDef, refusal?: string): string {
  const said = refusal ? `${whole(quest.quest_lines.turn_in)}\n${refusal}` : whole(quest.quest_lines.turn_in);
  const rewards = rewardsLine(quest.rewards);
  return [said, "", quest.name, ...(rewards ? ["", rewards] : [])].join("\n");
}

/** The talk card's words (R55): what the talk objective's NPC says about the quest, then the quest's name. */
export function talkLine(quest: QuestDef, objective: QuestObjectiveDef): string {
  return [whole(objective.line), "", quest.name].join("\n");
}

/** The in-progress card's words (R55): the turn-in NPC's in-progress line, the name, each objective's `n / count`. */
export function progressLine(held: HeldQuestView): string {
  const objectives = held.objectives.map((o) => `${o.label}: ${o.progress} / ${o.count}`);
  return [whole(held.definition.quest_lines.in_progress), "", held.definition.name, ...objectives].join("\n");
}

/** The commands a quest card sends, whose refusals it shows and clears (R55). */
const CARD_COMMANDS: readonly QuestCommand[] = [ActionType.AcceptQuest, ActionType.TurnInQuest];

/** Which page of the conversation is up: the NPC's own (one of its pages), or one quest's card. */
type Page<H, P> = { kind: "npc"; own: Dialogue<H, P> } | { kind: QuestRow["kind"]; questId: string };

/** How a quest row is labelled on the NPC's card (R55): an offer or a talk by its name, a held quest with its state. */
const ROW_LABEL: Record<QuestRow["kind"], (name: string) => string> = {
  offer: (name) => name,
  ready: (name) => `${name} (ready to turn in)`,
  talk: (name) => name,
  progress: (name) => `${name} (in progress)`,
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

  constructor(
    private readonly card: DialogueCard<H, P>,
    private readonly quests: QuestsPort,
    private readonly definitions: QuestDefinitions = questDefinition,
  ) {}

  /**
   * The player spoke to an NPC: with an NPC id its card opens with the quest rows after its own (R55).
   * Without one it opens as it always did. Nothing is sent either way: a talk is reported by its row (R56).
   */
  talk(speaker: Speaker, npcId: string | undefined, own: Dialogue<H, P>): void {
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
    return shown;
  }

  /** A page as the quest list stands now; none for a quest card whose quest is no longer there. */
  private draw(npcId: string, first: Dialogue<H, P>, page: Page<H, P>): Dialogue<H, P> | undefined {
    const view = this.quests.view();
    if (page.kind === "npc") return this.withRows(npcId, first, page.own);
    if (page.kind === "offer") {
      const quest = questsOffered(view, npcId, this.definitions).find((q) => q.id === page.questId);
      return quest && this.offerCard(first, quest, this.refusalFor(ActionType.AcceptQuest, quest.id));
    }
    if (page.kind === "ready") {
      const ready = questsReadyFor(view, npcId, this.definitions).find((q) => q.definition.id === page.questId);
      return ready && this.turnInCard(first, ready.definition, this.refusalFor(ActionType.TurnInQuest, page.questId));
    }
    if (page.kind === "talk") {
      // from the definition, not the list: the talk's own progress must not take the card from the player
      const quest = this.definitions(page.questId);
      const objective = quest && talkObjective(quest, npcId);
      return objective && this.farewellCard(first, talkLine(quest, objective));
    }
    const held = questsInProgressFor(view, npcId, this.definitions).find((q) => q.definition.id === page.questId);
    return held && this.farewellCard(first, progressLine(held));
  }

  /** A card of words with one choice to close it: the talk and in-progress cards (R55). */
  private farewellCard(first: Dialogue<H, P>, line: string): Dialogue<H, P> {
    return { role: first.role, line, choices: [{ id: "farewell", label: "Farewell", register: "cancel" }] };
  }

  /**
   * The NPC's own page with the quest rows after its own choices (R55). A choice of its own that turns
   * the page turns to a page that carries them too.
   */
  private withRows(npcId: string, first: Dialogue<H, P>, own: Dialogue<H, P>): Dialogue<H, P> {
    const turning = own.choices.map((choice): DialogueChoice<H, P> => {
      const next = choice.next;
      return next ? { ...choice, next: (host) => this.enter(npcId, first, { kind: "npc", own: next(host) }) } : choice;
    });
    const rows = questRows(this.quests.view(), npcId, this.definitions).map((row): DialogueChoice<H, P> => {
      const quest = row.kind === "offer" ? row.quest : row.quest.definition;
      const id = quest.id;
      return {
        id: `quest-${id}`,
        label: ROW_LABEL[row.kind](quest.name),
        register: "actionable",
        next: () => {
          // a talk row's press is the talk (R56); a redraw draws the page again and sends nothing
          if (row.kind === "talk") this.quests.talked(npcId);
          return this.enter(npcId, first, { kind: row.kind, questId: id });
        },
      };
    });
    return { ...own, choices: [...turning, ...rows] };
  }

  /** An available quest's card (R55): Accept, held while its send is unanswered, and Not now. */
  private offerCard(first: Dialogue<H, P>, quest: QuestDef, refusal?: string): Dialogue<H, P> {
    return {
      role: first.role,
      line: offerLine(quest, refusal),
      choices: [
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
      ],
    };
  }

  /** A ready quest's card (R55): Turn in, held while its send is unanswered, and Not now. */
  private turnInCard(first: Dialogue<H, P>, quest: QuestDef, refusal?: string): Dialogue<H, P> {
    return {
      role: first.role,
      line: turnInLine(quest, refusal),
      choices: [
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
      ],
    };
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
    const shown = this.enter(talking.npcId, talking.first, talking.page);
    this.card.stand({ ...open, dialogue: shown });
    this.card.send();
  }
}
