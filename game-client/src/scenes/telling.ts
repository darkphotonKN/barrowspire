/**
 * One telling, shared by the town and the fields (FS-6J5F3 §B R15, R16): the Elder's way of telling
 * (FS-0XMCP R23–R24; FS-B0H2D R27) and the dialogue card it rides (FS-TQZ5J A2 R29–R31), moved out
 * of the town so a field's resident tells theirs through the same code.
 *
 * A dialogue is one shape, a line and a row of choices, generic over the world that hosts it (`H`,
 * what a choice's doings act on) and what its choices wait on (`P`, read live each time one is drawn
 * or picked). {@link DialogueCard} holds the one open: it shows it to the UI scene as plain data, with
 * the bust cut from the figure spoken to, and acts on the choice the UI scene hands back. Phaser-free:
 * the world hands it its UI bridge, its figures' bodies and its pending replies through a port.
 */

import type { DialogueSound, DialogueSpeaker, WorldUi } from "@/ui/uiBridge";
import type { TownLines } from "./townLines";

/** One choice in a dialogue (FS-NSV3D §Requirements 3). */
export interface DialogueChoice<H = unknown, P = unknown> {
  id: string;
  label: string;
  /**
   * Amber for a thing the player can do, the cancel register for closing the box; `faint` for a row that
   * only tells, drawn dim and never picked (the notice board's done row, FS-S7HGK R22).
   */
  register: "actionable" | "cancel" | "faint";
  /** What picking it does; without one, picking it only closes the dialogue. */
  act?: (host: H) => void;
  /** The dialogue stays up after the pick: a reply is being waited for. */
  stays?: boolean;
  /** Whether it can be picked now, read each time the dialogue is shown or a choice picked; omitted means always. */
  enabled?: (pending: P) => boolean;
  /** Picking it turns the page: the same speaker goes on with this, instead of the box closing. */
  next?: (host: H) => Dialogue<H, P>;
  /** How it sounds as it is picked, where not its register's (FS-WDM0X § Change: Menu, dialog and notice sounds, M15). */
  sound?: DialogueSound;
  /** An NPC's own choice that stands after its quest rows, not before them: the notice board's Leave (FS-S7HGK R19). */
  afterRows?: true;
}

/**
 * A tab over a dialogue's rows: the notice board's Daily and Weekly (FS-S7HGK §Change X22, owner 2026-12-12).
 * Picking one that is not shown turns the page to its rows, as a choice's `next` does; it sends nothing.
 */
export interface DialogueTab<H = unknown, P = unknown> {
  id: string;
  label: string;
  /** The board's mark beside its label: "?" for a quest ready to turn in under it, else "!" for one available. */
  mark?: "?" | "!";
  /** The tab whose rows are shown. */
  chosen: boolean;
  /** The page with this tab's rows. */
  next: (host: H) => Dialogue<H, P>;
}

/** What someone says and offers: a line and its choices, any number of them, and tabs over them when it has any. */
export interface Dialogue<H = unknown, P = unknown> {
  /** Who they are, under their name on the card. Residents have none. */
  role?: string;
  line: string;
  choices: DialogueChoice<H, P>[];
  /** Tabs between the line and the choices, the choices being the chosen tab's (the notice board's alone). */
  tabs?: DialogueTab<H, P>[];
}

/**
 * One passage of a telling, the Elder's way: *Go on* turns to the next, *Farewell* ends it, and
 * the last offers only *Farewell*. No memory: every telling starts at the first passage. The
 * Elder and the town folk (FS-B0H2D R27) tell theirs alike, and so does a field's resident
 * (FS-6J5F3 R15); none of them offers the queue, queued or not; the Spire's door does that. A
 * teller with an offer (the town's `TOWN_OFFERS`) makes it first on every passage, so E and Enter
 * pick it and *Go on* turns the page by its press (FS-3R0CV R1, R3).
 */
export function telling<H = unknown, P = unknown>(
  lines: TownLines,
  passage = 0,
  offer?: DialogueChoice<H, P>,
): Dialogue<H, P> {
  const { role, passages } = lines;
  const farewell: DialogueChoice<H, P> = { id: "farewell", label: "Farewell", register: "cancel" };
  const last = passage >= passages.length - 1;
  const ends: DialogueChoice<H, P>[] = last
    ? [farewell]
    : [
        { id: "on", label: "Go on", register: "actionable", next: () => telling(lines, passage + 1, offer) },
        farewell,
      ];
  return {
    role,
    line: passages[Math.min(passage, passages.length - 1)],
    choices: offer ? [offer, ...ends] : ends,
  };
}

/**
 * Who speaks: their name, the figure the player walked up to, if they are one, and whether it is the
 * Spire's door, whose panel walking out of the gate closes and which holds no movement (FS-0XMCP R8–R10;
 * FS-TQZ5J § Change: A conversation holds the player still, R143). Kept with the card, so every redraw
 * and turned page of it says so itself.
 */
export interface Speaker {
  name: string;
  entityId?: string;
  door?: true;
}

/**
 * The dialogue a world has open (FS-TQZ5J A2 R29): who speaks, cut once as it opens, and what they
 * say and offer. The UI scene draws it from the data the world shows of it; the choices' doings stay
 * with the world.
 */
export interface OpenDialogue<H = unknown, P = unknown> {
  /** Who was spoken to: a turned page cuts their bust again, as a fresh card always has. */
  who: Speaker;
  speaker: DialogueSpeaker;
  dialogue: Dialogue<H, P>;
}

/** The frame a bust is cut from: a figure's body as it shows now, baked or placeholder. */
export interface BustSource {
  texture: { key: string };
  frame: { name: string | number };
}

/** What of the world's UI bridge the card speaks through: the card shown and taken down, `dialog_open`. */
export type DialogueUi = Pick<WorldUi, "showDialogue" | "closeDialogue" | "play">;

/** What the card asks of the world that hosts it. */
export interface DialoguePort<P> {
  /** The world's UI bridge, as it stands now: the card is shown and taken down through it. */
  ui(): DialogueUi;
  /** The body of the figure with this entity id, if one is drawn: the bust is cut from its frame. */
  bodyOf(entityId: string): BustSource | null | undefined;
  /** The replies the choices wait on, as they stand now. */
  pending(): P;
  /** The world's own keys that the card's answer, read and dropped as a pick or a close spends them. */
  dropKeys?(): void;
  /** Called on every close, whether or not a dialogue was open: what the world lets go with it. */
  closed?(): void;
  /**
   * A conversation with the figure of this entity id began: a card opened on them (FS-29KSH § Change: A
   * resident stops while a player talks to them, R48). Once per conversation: a turned page, a choice that
   * keeps the card up, a redraw and the dialogue stood again are the same one. A card on no figure (the
   * Spire's door) begins none.
   */
  began?(entityId: string): void;
  /** The conversation {@link began} with this figure ended: its card closed, however, or one opened on someone else. Once. */
  ended?(entityId: string): void;
}

/**
 * The dialogue card a world has open, one at a time (FS-TQZ5J A2 R29–R31): shown to the UI scene as
 * plain data, which draws it and hands back the choice picked (`pick`) or its close (`dismiss`).
 */
export class DialogueCard<H, P> {
  /** The dialogue open now; none, no card. Written only here: a world stands one through {@link stand}. */
  private current?: OpenDialogue<H, P>;
  /** The entity id of the figure the conversation is with, while one is (R48); kept over turned pages. */
  private with?: string;

  constructor(
    private readonly host: H,
    private readonly port: DialoguePort<P>,
  ) {}

  /** The dialogue open now; none, no card. */
  get open(): OpenDialogue<H, P> | undefined {
    return this.current;
  }

  /**
   * Stands `open` as the dialogue open now, as it was cut, without showing it again; none is the card's
   * {@link close}, so the UI scene's card is taken down and the world hears it close.
   */
  stand(open: OpenDialogue<H, P> | undefined): void {
    if (open) this.current = open;
    else this.close();
  }

  /** The player spoke to someone: their dialogue opens with `dialog_open` (FS-WDM0X § Change M11). */
  talk(speaker: Speaker, dialogue: Dialogue<H, P>): void {
    this.show(speaker, dialogue);
    this.port.ui().play("dialog_open");
  }

  /**
   * Opens a dialogue: who speaks (with their bust when they are a figure; the Spire's door is not),
   * their line, and a row of choices, shown to the UI scene as data (FS-TQZ5J A2 R29). A choice with
   * `next` turns the page: the same speaker goes on in a fresh card.
   */
  show(speaker: Speaker, dialogue: Dialogue<H, P>): void {
    // The bust is cut from whatever frame they are showing, so it is the same figure the
    // player just walked up to, baked or placeholder; read once, as the card opens.
    const body = speaker.entityId ? this.port.bodyOf(speaker.entityId) : undefined;
    this.current = {
      who: speaker,
      speaker: {
        name: speaker.name,
        ...(dialogue.role ? { role: dialogue.role } : {}),
        ...(body ? { portrait: { texture: body.texture.key, frame: body.frame.name } } : {}),
      },
      dialogue,
    };
    this.converse(speaker.entityId);
    this.send();
  }

  /**
   * The open dialogue to the UI scene, whole, as plain data (FS-TQZ5J A2 R29): sent as it opens and
   * again whenever what can be picked changes under it, each choice's `enabled` read now.
   */
  send(): void {
    const open = this.open;
    if (!open) return;
    this.port.ui().showDialogue({
      speaker: open.speaker,
      text: open.dialogue.line,
      options: open.dialogue.choices.map((choice) => ({
        id: choice.id,
        label: choice.label,
        register: choice.register,
        enabled: this.canPick(choice),
        ...(choice.sound ? { sound: choice.sound } : {}),
      })),
      ...(open.dialogue.tabs
        ? { tabs: open.dialogue.tabs.map((tab) => ({ id: tab.id, label: tab.label, chosen: tab.chosen, ...(tab.mark ? { mark: tab.mark } : {}) })) }
        : {}),
    });
  }

  /** Whether a choice can be picked now: its replies awaited, read live (FS-NSV3D, FS-BJNYC R21); a faint one never. */
  canPick(choice: DialogueChoice<H, P>): boolean {
    if (choice.register === "faint") return false;
    return choice.enabled?.(this.port.pending()) ?? true;
  }

  /**
   * The UI scene's word that a choice was picked, by the pointer or its key (FS-TQZ5J A2 R30), acted
   * on as the pick always was: nothing while it cannot be picked; a page turned; or done, the card
   * closing first unless it stays up for a reply, then shown again with what can be picked now. A tab's id
   * turns to that tab's page. An id not on the dialogue open now is ignored. The world's keys that picked it are spent here too.
   */
  pick(id: string): void {
    const open = this.open;
    const choice = open?.dialogue.choices.find((c) => c.id === id);
    const tab = open?.dialogue.tabs?.find((t) => t.id === id);
    this.port.dropKeys?.();
    // a tab not shown turns the page to its rows; the one shown does nothing
    if (open && tab) {
      if (!tab.chosen) this.turn(open.who, tab.next);
      return;
    }
    if (!open || !choice || !this.canPick(choice)) return;
    if (choice.next) {
      this.turn(open.who, choice.next);
      return;
    }
    if (!choice.stays) this.close();
    choice.act?.(this.host);
    // what was picked may have changed what can be picked
    if (choice.stays) this.send();
  }

  /**
   * The UI scene's close of the dialogue: Esc's step (FS-TQZ5J R17), or E or Enter on a card with
   * nothing to confirm (A2 R31). Its keys are spent with it.
   */
  dismiss(): void {
    this.port.dropKeys?.();
    this.close();
  }

  /**
   * Takes the open dialogue down, its card with it (FS-TQZ5J A2 R29), and ends the conversation with it
   * (R48); nothing open, nothing sent.
   */
  close(): void {
    this.takeDown();
    this.converse(undefined);
  }

  /** A page turned: the same conversation goes on, so the card is taken down without ending it. */
  private turn(who: Speaker, next: (host: H) => Dialogue<H, P>): void {
    this.takeDown();
    this.show(who, next(this.host));
  }

  /** The card taken down, its close heard, the conversation left as it is: a turned page's first half. */
  private takeDown(): void {
    const open = this.current;
    this.current = undefined;
    this.port.closed?.();
    if (open) this.port.ui().closeDialogue();
  }

  /** The conversation is with the figure of this entity id now, or none: the one before ends, this one begins. */
  private converse(entityId: string | undefined): void {
    if (entityId === this.with) return;
    const was = this.with;
    this.with = entityId;
    if (was !== undefined) this.port.ended?.(was);
    if (entityId !== undefined) this.port.began?.(entityId);
  }
}
