/**
 * Quests in an NPC's dialogue (FS-VHYYH §G R55, R56), the town's and a field's alike: the card a world
 * opens for an NPC gains, after the NPC's own rows, a row per quest it has for this player, and opening
 * it reports the talk.
 *
 * - An available quest the NPC gives: its row opens a card with the giver's offer line, the quest's
 *   name, objectives and quest rewards, and Accept or Not now. Accept sends `accept_quest` and keeps
 *   the card up, held until the server answers; the quest list that answers a success turns the card
 *   back to the NPC's own, the row gone. A refusal's words stand under the offer line and the card
 *   stays, as the Confessor's price card does.
 * - A held quest in progress whose turn-in NPC this is, when its definition has an in-progress line:
 *   its row opens a card with that line and each objective's progress, and one choice to close it.
 * - A held quest ready to turn in to this NPC (R55's second bullet) is the next slice's (I-VHYYH-17):
 *   its row joins {@link questRows} between the two above, and its card beside theirs.
 *
 * The rows are drawn from the quest store as it stands (R58), and drawn again whenever it changes while
 * the card is up. The NPC's own dialogue is the world's, untouched: the rows are added after it, on every
 * page its own choices turn to. The words of a quest are the golden's (R59); the refusal's the server's.
 * Phaser-free: the world hands it its dialogue card and a {@link QuestsPort}.
 */

import { ActionType } from "@/assets/types/client";
import { questDefinition, type QuestDef, type QuestRewards } from "@/data/quests";
import {
  questsInProgressFor,
  questsOffered,
  type HeldQuestView,
  type QuestCommand,
  type QuestCommandRefusal,
  type QuestDefinitions,
  type QuestListView,
} from "@/stores/questStore";
import type { QuestsPort } from "./questPort";
import type { Dialogue, DialogueCard, DialogueChoice, Speaker } from "./telling";

/** One quest row on an NPC's card (R55), in the order they are drawn. */
export type QuestRow = { kind: "offer"; quest: QuestDef } | { kind: "progress"; quest: HeldQuestView };

/**
 * The quest rows for the NPC with this id (R55): one per quest it gives that is available, then one per
 * held quest in progress whose turn-in NPC it is and whose definition has an in-progress line.
 */
export function questRows(view: QuestListView, npcId: string, definitions: QuestDefinitions = questDefinition): QuestRow[] {
  return [
    ...questsOffered(view, npcId, definitions).map((quest): QuestRow => ({ kind: "offer", quest })),
    // the rows of quests ready to turn in to it go here (R55's second bullet, I-VHYYH-17)
    ...questsInProgressFor(view, npcId, definitions).map((quest): QuestRow => ({ kind: "progress", quest })),
  ];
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
 * The offer card's words (R55): the giver's offer line, a refusal's words right under it when there is
 * one, then the quest's name, each objective (its count after a colon when more than one) and its quest
 * rewards.
 */
export function offerLine(quest: QuestDef, refusal?: string): string {
  const said = refusal ? `${quest.quest_lines.offer}\n${refusal}` : quest.quest_lines.offer;
  const objectives = quest.objectives.map((o) => (o.count > 1 ? `${o.label}: ${o.count}` : o.label));
  const rewards = rewardsLine(quest.rewards);
  return [said, "", quest.name, ...objectives, ...(rewards ? ["", rewards] : [])].join("\n");
}

/** The in-progress card's words (R55): the turn-in NPC's in-progress line, the name, each objective's `n / count`. */
export function progressLine(held: HeldQuestView): string {
  const objectives = held.objectives.map((o) => `${o.label}: ${o.progress} / ${o.count}`);
  return [held.definition.quest_lines.in_progress ?? "", "", held.definition.name, ...objectives].join("\n");
}

/** The commands a quest card sends, whose refusals it shows and clears (R55). */
const CARD_COMMANDS: readonly QuestCommand[] = [ActionType.AcceptQuest, ActionType.TurnInQuest];

/** Which page of the conversation is up: the NPC's own (one of its pages), or one quest's card. */
type Page<H, P> = { kind: "npc"; own: Dialogue<H, P> } | { kind: "offer" | "progress"; questId: string };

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
  /** An accept sent and not yet answered: the list and refusal it was sent under. */
  private waiting?: { available: readonly string[]; refusal: QuestCommandRefusal | null };

  constructor(
    private readonly card: DialogueCard<H, P>,
    private readonly quests: QuestsPort,
    private readonly definitions: QuestDefinitions = questDefinition,
  ) {}

  /**
   * The player spoke to an NPC (R56): with an NPC id the talk is reported, then its card opens with the
   * quest rows after its own (R55). Without one it opens as it always did, nothing sent.
   */
  talk(speaker: Speaker, npcId: string | undefined, own: Dialogue<H, P>): void {
    if (!npcId) {
      this.card.talk(speaker, own);
      return;
    }
    this.quests.talked(npcId);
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
      return quest && this.offerCard(first, quest, this.refusalFor(quest.id));
    }
    const held = questsInProgressFor(view, npcId, this.definitions).find((q) => q.definition.id === page.questId);
    return held && { role: first.role, line: progressLine(held), choices: [{ id: "farewell", label: "Farewell", register: "cancel" }] };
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
      const id = row.kind === "offer" ? row.quest.id : row.quest.definition.id;
      const name = row.kind === "offer" ? row.quest.name : row.quest.definition.name;
      return {
        id: `quest-${id}`,
        label: row.kind === "offer" ? name : `${name} (in progress)`,
        register: "actionable",
        next: () => this.enter(npcId, first, { kind: row.kind, questId: id }),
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
          act: () => this.accept(quest.id),
          stays: true,
          enabled: () => this.waiting === undefined,
          // a yes that commits the player (FS-WDM0X § Change M12)
          sound: "confirm",
        },
        { id: "not_now", label: "Not now", register: "cancel" },
      ],
    };
  }

  /** The server's words refusing this quest's accept, if that is the refusal standing. */
  private refusalFor(questId: string): string | undefined {
    const refusal = this.quests.view().refusal;
    if (!refusal || refusal.command !== ActionType.AcceptQuest || refusal.quest_id !== questId) return undefined;
    return refusal.message;
  }

  private accept(questId: string): void {
    const { available, refusal } = this.quests.view();
    this.waiting = { available, refusal };
    this.quests.accept(questId);
  }

  /**
   * The quest list or a refusal changed under the open card: the page drawn again as it now stands, the
   * bust as it was cut (R55). A new list or refusal answers a waiting accept. A card the conversation did
   * not draw (the Spire's door, a price card redrawn by its world) is left alone.
   */
  private redraw(): void {
    const talking = this.talking;
    const open = this.card.open;
    if (!talking || !open || open.dialogue !== talking.shown) return;
    const { available, refusal } = this.quests.view();
    if (this.waiting && (available !== this.waiting.available || refusal !== this.waiting.refusal)) this.waiting = undefined;
    const shown = this.enter(talking.npcId, talking.first, talking.page);
    this.card.stand({ ...open, dialogue: shown });
    this.card.send();
  }
}
