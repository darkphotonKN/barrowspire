/**
 * What the world says inside the Spire (FS-XWHZP §D R16-R18): every Spire world message as a lore
 * line, its words the client's, keyed on the event or on the reply's reason, never on the server's
 * free text where a key exists. One table, pure, so the copy is tested and tuned without a canvas;
 * the run scene plays what these return through its lore lines (`loreLine.ts`).
 *
 * Interface messages (equip, the bag, the network) are not here: they stay HUD notices (R20).
 */

import { lootRefusalCopy } from "@/scenes/fieldRefusals";
import type { BarrierState, SealState } from "@/types/gameState";
import { CONTAINER_GUARDED, type InteractReply } from "./floor";
import type { LoreLine } from "./loreLine";
import { ENCOUNTER_REPLY_REASONS, encounterReplyLine } from "./encounterLines";
import { SEAL_REPLY_REASONS, sealReplyLine, type SealReplies } from "./sealLines";
import { WALL_CLUE_REPLY, clueLine } from "./clueLines";
import type { PickRefusal } from "./offering";
import { LORE_OBJECT, fieldLoreOf } from "./fieldLore";

/** The reason the server gives when the stairs refuse a party that has not gathered (FS-F6F88 req 22). */
export const PARTY_NOT_GATHERED = "party_not_gathered";

/** "The stair waits. 2 of your party are not yet with you." (FS-F6F88 req 31) */
function gatherLine(missing?: number): string {
  if (missing === undefined || missing < 1) return "The stair waits for the whole party.";
  const verb = missing === 1 ? "is" : "are";
  return `The stair waits. ${missing} of your party ${verb} not yet with you.`;
}

/**
 * What an in-run reply is said against: the last state's seal, which names its kind, and the run's
 * seal replies, which turn the lore shrine's line with each reading (none: the first line, every time).
 */
export interface ReplyContext {
  seal?: SealState;
  sealReplies?: SealReplies;
}

/**
 * What the Altar of Transferring Light says (FS-544VP §E R31): its two refusals on the wire, and the
 * client's own `nothing_to_send` for E with no find in the bag (R28).
 */
const OFFERING_LINES: Record<PickRefusal | "not_sendable", LoreLine> = {
  already_sent: { text: "The light has carried something of yours already.", tone: "lore" },
  nothing_to_send: { text: "The light carries only what this barrow gave you.", tone: "lore" },
  not_sendable: { text: "The light will not carry that.", tone: "lore" },
};

/**
 * The interact replies with a reason, and what each says (R16), or `null` for one that says
 * nothing. The stair's wait is worked out from the reply's `missing`.
 */
const REPLY_LINES: Record<string, ((reply: InteractReply, context: ReplyContext) => LoreLine | null) | null> = {
  [PARTY_NOT_GATHERED]: (reply) => ({ text: gatherLine(reply.missing), tone: "lore" }),
  // the monsters around the chest say why (FS-KE075 §J R60)
  [CONTAINER_GUARDED]: () => ({ text: "It will not open.", tone: "lore" }),
  // the field's words for the same reason (FS-X2F2H); none, no line
  loot_reserved: () => {
    const text = lootRefusalCopy("loot_reserved");
    return text ? { text, tone: "lore" } : null;
  },
  // FS-3103M R13, R16, R19 (Amendment A1): the tome and the altar
  tome_taken: () => ({ text: "Wonder if I can burn it.", tone: "lore" }),
  altar_without_tome: () => ({ text: "A tome was burned here once, they say, to insult a demon.", tone: "lore" }),
  altar_burned: null,
  // FS-5FZ4J §G R43: a hallowed altar already prayed at is refused quietly
  altar_prayed: null,
  // FS-0CQS4 §G R43: a wall clue read names the way to its target (`clueLines.ts`)
  [WALL_CLUE_REPLY]: clueLine,
  // FS-310T5 §A R1, R6: a sealed floor's and a challenge vault's replies are the world's (`sealLines.ts`),
  // `lever_down` and `door_open` saying nothing
  ...Object.fromEntries(
    SEAL_REPLY_REASONS.map((reason) => [
      reason,
      (reply: InteractReply, { seal, sealReplies }: ReplyContext) =>
        sealReplies ? sealReplies.line(reply, seal) : sealReplyLine(reply, seal, 0),
    ]),
  ),
  // FS-310T5 §A R2: the cage's refusals on an interact are the world's too, in their words (`encounterLines.ts`);
  // the same reasons on a cast's reply stay the HUD notice's
  ...Object.fromEntries(ENCOUNTER_REPLY_REASONS.map((reason) => [reason, encounterReplyLine])),
  // FS-310T5 §A R6, §F R28: the locked escape door and an out-of-reach press, in the barrow's words
  // (charter default A5: the server's text never reaches the screen on these)
  door_locked: () => ({ text: "The door will not give. Its lock holds fast.", tone: "lore" }),
  too_far: () => ({ text: "Out of reach. Come closer.", tone: "lore" }),
  // FS-544VP §E R31: an offering refused, in the light's words
  already_sent: () => ({ ...OFFERING_LINES.already_sent }),
  not_sendable: () => ({ ...OFFERING_LINES.not_sendable }),
  // FS-6J5F3 §A R5: a field's lore object read, its key's line from the field's table (`fieldLore.ts`)
  [LORE_OBJECT]: (reply) => fieldLoreOf(reply.key).line,
};

/**
 * The one lore line an in-run `interact` reply raises (R16-R18; FS-310T5 §A R3), or `null`; never a
 * HUD notice beside it. A reason the table knows is written by the client; any other reply that
 * carries words is the world's and keeps the server's words, as `lore`, until it has a reason
 * (R17); the empty frame that follows every reply says nothing (R18). `context` names the seal and
 * turns the shrine.
 */
export function loreForReply(reply: InteractReply, context: ReplyContext = {}): LoreLine | null {
  if (reply.reason && Object.hasOwn(REPLY_LINES, reply.reason)) return REPLY_LINES[reply.reason]?.(reply, context) ?? null;
  return reply.message ? { text: reply.message, tone: "lore" } : null;
}

/**
 * The lore line E on the Altar of Transferring Light raises when it opens no pick (FS-544VP §E R28,
 * R31): a sending already spent, in the `already_sent` reply's words, or no find to send.
 */
export function loreForPick(reason: PickRefusal): LoreLine {
  return { ...OFFERING_LINES[reason] };
}

/** The lore line a refused Fall raises (FS-9K8EZ req 4): the server's words, or the barrow's own. */
export function loreForFall(message: string | undefined): LoreLine {
  return { text: message || "The barrow will not take you yet.", tone: "lore" };
}

/**
 * What happens in the world that a line is said for (R16): the switch thrown, the server's
 * `exit_door_unlocked` one-shot, the escape door opening, a player escaping (`self` when it is the
 * player themself), the altar's burn heard (FS-3103M R26), the way out opening where the top
 * boss fell (FS-R82P4 §E R21), a mummy-king calling its court, once per wind-up seen (FS-RSRDG
 * §E R36), a mystery wall shifting open (FS-36KZS §F R35), and the player's own find sent home at
 * the Altar of Transferring Light (FS-544VP §E R31).
 */
export type LoreEvent =
  | { kind: "switch_thrown" }
  | { kind: "exit_door_unlocked" }
  | { kind: "door_opened" }
  | { kind: "escaped"; name: string; self: boolean }
  | { kind: "burn_heard" }
  | { kind: "way_out_opened" }
  | { kind: "wall_shifted" }
  | { kind: "sent_home" }
  | { kind: "court_called" };

/**
 * The lore line an event raises (R16). The switch and the one-shot name one event: one line, the
 * run-wide line of the pull that wakes the run's one escape door on another floor (FS-36KZS §A R7,
 * §F R36).
 */
export function loreForEvent(event: LoreEvent): LoreLine {
  switch (event.kind) {
    case "switch_thrown":
    case "exit_door_unlocked":
      return { text: "Far off, stone grinds on stone. A way out has woken.", tone: "hope" };
    case "door_opened":
      return { text: "The way out stands open.", tone: "hope" };
    case "escaped":
      return { text: event.self ? "You walk out of the dark." : `${event.name} walks out of the dark.`, tone: "hope" };
    case "burn_heard":
      return { text: "You hear a sound from hell", tone: "dread" };
    case "way_out_opened":
      return { text: "It falls. A way out opens where it lay.", tone: "hope" };
    case "wall_shifted":
      return { text: "You have shifted the balance of magick in the air.", tone: "lore" };
    case "sent_home":
      return { text: "The light takes it home. It waits in your stash.", tone: "hope" };
    case "court_called":
      return { text: "The king cries out, and its court stirs.", tone: "dread" };
  }
}

/**
 * Whether a broadcast flag turned on (R22): false on the previous broadcast, true on this one.
 * With no previous broadcast (`undefined`: after a connect, a reconnect, a restart, on a new
 * floor) this one is the baseline and says nothing (R23). The switch's `is_activated`, the escape
 * door's `is_open`, the altar's `burned`, whether `way_out` is sent (FS-R82P4 §E R21).
 */
export function turnedOn(previous: boolean | undefined, incoming: boolean): boolean {
  return previous === false && incoming;
}

/**
 * Whether the burn is heard (FS-3103M R26 as amended by A1): this state's altar is burned and the
 * previous state's was not. No previous altar (a connect, a reconnect, a new floor) is the
 * baseline, and a state with no altar hears nothing.
 */
export function burnHeard(
  previous: { burned: boolean } | undefined,
  incoming: { burned: boolean } | undefined,
): boolean {
  return turnedOn(previous?.burned, incoming?.burned === true);
}

/** The mystery walls a broadcast lists shut, by id: what the next broadcast's {@link wallShifted} weighs. */
export function shutWalls(barriers: readonly BarrierState[] | undefined): Set<string> {
  return new Set((barriers ?? []).filter((b) => b.kind === "mystery_wall" && !b.open).map((b) => b.entity_id));
}

/**
 * Whether a mystery wall shifted open (FS-36KZS §F R35): one the previous broadcast listed shut is
 * listed open on this one. One answer however many members worked it or walls opened together. No
 * previous broadcast (`undefined`: a connect, a reconnect, a new floor) is the baseline, and a wall
 * first sent open never shifted in sight.
 */
export function wallShifted(previousShut: ReadonlySet<string> | undefined, barriers: readonly BarrierState[] | undefined): boolean {
  if (!previousShut) return false;
  return (barriers ?? []).some((b) => b.kind === "mystery_wall" && b.open && previousShut.has(b.entity_id));
}

/** A player as the escape check reads them off a broadcast. */
export interface EscapingPlayer {
  id: string;
  username: string;
  escape?: boolean;
}

/**
 * The players who have escaped since the last broadcast, each said once a run (R24), and every
 * player said so far. With nothing said yet (`undefined`: the first broadcast) every player
 * already out is seeded as said and none is named (R23).
 */
export function newlyEscaped(
  said: ReadonlySet<string> | undefined,
  players: readonly EscapingPlayer[],
): { said: Set<string>; escaped: { id: string; name: string }[] } {
  const next = new Set(said);
  const escaped: { id: string; name: string }[] = [];
  for (const p of players) {
    if (!p.id || p.escape !== true || next.has(p.id)) continue;
    next.add(p.id);
    if (said) escaped.push({ id: p.id, name: p.username });
  }
  return { said: next, escaped };
}
