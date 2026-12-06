/**
 * What the world says of a sealed floor (FS-5FZ4J §J R53, as changed by FS-310T5 §A R1, R6): lore
 * lines in their tones, the words the client's. Pure, so the copy is tested and tuned without a
 * canvas; the run scene says what these return through its lore lines (`loreLine.ts`).
 *
 * Two sources: the interact replies with the seal's reasons (§I R49), and the events read off the
 * state against the previous broadcast (§I R48), a first broadcast being the baseline (a connect,
 * a reconnect, a new floor) that says nothing but an arrival's seal.
 */

import type { SealState } from "@/types/gameState";
import type { InteractReply, NoticeTone } from "./floor";
import type { LoreLine } from "./loreLine";

/**
 * One line on the HUD notice: the interface's and an ability's (the contract's end, a cast's
 * refusal), never the world's, which are lore lines (FS-310T5 §A R5).
 */
export interface SealNotice {
  text: string;
  tone: NoticeTone;
}

/** The seals' names on screen (CONTEXT.md "Seal"). */
const SEAL_NAMES: Record<string, string> = {
  lever_order: "Lever Order",
  weighted_plates: "Weighted Plates",
  hidden_key: "The Hidden Key",
  chasm: "The Chasm",
  braziers: "Braziers",
};

/** Words of a wire name, each capitalised: `sunken_bell` reads "Sunken Bell". */
const titled = (name: string) =>
  name
    .split("_")
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");

/** A seal's kind as the screen names it; a kind this client does not know, by its own words. */
export function sealKindName(kind: string): string {
  return SEAL_NAMES[kind] ?? titled(kind);
}

/** The interact replies' reasons on a sealed floor (§I R49), and a challenge vault's (FS-9TR4A §E R37): each the world's, a lore line or nothing. */
export const SEAL_REPLY_REASONS = ["stairs_sealed", "gate_sealed", "lever_down", "lever_wrong", "mural", "shrine", "door_open", "portcullis_shut"] as const;

/** A lore shrine's three lines (R53), said in turn. */
export const SHRINE_LINES = [
  "Names cut small, and scratched out. The Spire keeps no dead but its own.",
  "A candle no hand lit. Something here still tends the climb.",
  "Whoever knelt here climbed on. No stone says they came down.",
] as const;

// refusals and reads in the lore tone (FS-310T5 §A R4, R6)
const REPLY_LINES: Record<(typeof SEAL_REPLY_REASONS)[number], (reply: InteractReply, seal: SealState | undefined, pick: number) => LoreLine | null> = {
  stairs_sealed: (_, seal) => barred(seal),
  gate_sealed: (_, seal) => barred(seal),
  // a lever already down: E did nothing, and nothing is said
  lever_down: () => null,
  lever_wrong: () => ({ text: "Wrong. The levers spring back.", tone: "lore" }),
  mural: (reply) => {
    const glyphs = reply.glyphs ?? [];
    return glyphs.length ? { text: `The mural shows: ${glyphs.map(titled).join(", ")}.`, tone: "lore" } : null;
  },
  shrine: (_, __, pick) => ({ text: SHRINE_LINES[((pick % 3) + 3) % 3], tone: "lore" }),
  // a secret door already open: E did nothing, and nothing is said (FS-5FZ4J §F R38)
  door_open: () => null,
  // a challenge vault's portcullis takes no hand: its winch, or Heave, raises it (FS-9TR4A §F R41)
  portcullis_shut: () => ({ text: "The portcullis will not lift by hand. A winch, somewhere.", tone: "lore" }),
};

/** "The seal holds. Lever Order bars the way.", or the seal unnamed with none in sight (FS-310T5 §A R6). */
function barred(seal: SealState | undefined): LoreLine {
  const text = seal ? `The seal holds. ${sealKindName(seal.kind)} bars the way.` : "The seal holds. Nothing here will give.";
  return { text, tone: "lore" };
}

/**
 * The lore line an interact reply with one of the seal's reasons raises, or `null`: for a reason
 * that says nothing, and for any reply that is not the seal's. `seal` is the last state's, which
 * names the kind; `pick` turns the shrine's line.
 */
export function sealReplyLine(reply: InteractReply, seal: SealState | undefined, pick: number): LoreLine | null {
  const reason = reply.reason as (typeof SEAL_REPLY_REASONS)[number] | undefined;
  if (!reason || !Object.hasOwn(REPLY_LINES, reason)) return null;
  return REPLY_LINES[reason](reply, seal, pick);
}

/** Arriving on a floor: its seal named, or nothing on a floor with none. */
function arrived(seal: SealState | undefined): LoreLine[] {
  // a kept floor's seal broken before the party left it holds nothing on return (FS-2A6D8 §G R40)
  return seal && !seal.broken ? [{ text: `The stairs are sealed: ${sealKindName(seal.kind)}.`, tone: "lore" }] : [];
}

/**
 * The seal's reply lines as a run says them (§J R53): {@link sealReplyLine}'s, the lore shrine's
 * line turning with each shrine read this run.
 */
export class SealReplies {
  private shrineReads = 0;

  /** The lore line for `reply`, or `null`; `seal` is the last state's, which names the kind. */
  line(reply: InteractReply, seal: SealState | undefined): LoreLine | null {
    const line = sealReplyLine(reply, seal, this.shrineReads);
    if (reply.reason === "shrine") this.shrineReads++;
    return line;
  }
}

/** A broadcast as the watch reads it. */
interface Seen {
  floor?: number;
  seal?: SealState;
}

/**
 * The seal's events, read off each broadcast against the one before (§I R48): arriving on a
 * sealed floor, a stage rising, the seal broken, the key taken, a Braziers window ending unbroken.
 * The first broadcast it sees, and the first of each new floor, is the baseline: arriving on a
 * floor says its seal, and nothing else of the floor's past is said. A first broadcast says the
 * seal only when it is an arrival's (floor 1 of a fresh run, FS-PQ2TW R8); a return's (a
 * reconnect) says nothing.
 */
export class SealWatch {
  private last?: Seen;

  /** This broadcast's lines, in order; `arrival` when it is the first broadcast of an arrival. */
  see(state: Seen, arrival = false): LoreLine[] {
    const before = this.last;
    this.last = { floor: state.floor, seal: state.seal && { ...state.seal } };
    const now = state.seal;
    if (!before) return arrival ? arrived(now) : [];
    if (before.floor !== state.floor) return arrived(now);
    const was = before.seal;
    if (!was || !now) return [];

    // progress and the key taken in hope, the window lost in the lore tone (FS-310T5 §A R4, R6)
    const lines: LoreLine[] = [];
    const broke = !was.broken && now.broken;
    const rose = now.stage > was.stage;
    if (broke) lines.push({ text: "The seal breaks.", tone: "hope" });
    else if (rose) lines.push({ text: "The first seal breaks. Another holds.", tone: "hope" });
    if (!was.key_carried && now.key_carried) lines.push({ text: "The stair key. Now the gate.", tone: "hope" });
    if (was.window_ends_in !== undefined && now.window_ends_in === undefined && !broke && !rose)
      lines.push({ text: "The braziers gutter out.", tone: "lore" });
    return lines;
  }

  /** Forget the last broadcast: the next one is a first. */
  reset(): void {
    this.last = undefined;
  }
}
