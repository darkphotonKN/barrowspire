/**
 * The mailbox presenter (FS-1GZGD R35–R38, R40; D12, D14; S8): what the envelope's wax seal shows,
 * when it pulses, which letter opens first, and every word and slot the letter panel draws.
 * Phaser-free, so the copy and the rules are tested without a canvas; `MailboxEnvelope` and
 * `LetterPanel` draw what this returns. Vocabulary: game-client/CONTEXT.md § Mailbox terms. The
 * screen says letter, mailbox and Take, never "mail" or "claim"; the API's names stay as they are.
 */

import type { components } from "@/api/generated/schema";
import { itemIcon, type ItemIconName } from "@/render/art/itemIcons";
import { getItemType, type ItemState } from "@/types/gameState";

export type MailboxSummary = components["schemas"]["MailboxSummary"];
export type Letter = components["schemas"]["Letter"];
export type Enclosure = components["schemas"]["Enclosure"];
export type ItemSnapshot = components["schemas"]["ItemSnapshot"];
export type ClaimedLetter = components["schemas"]["ClaimedLetter"];

/** The right side of an empty mailbox (R40). */
export const EMPTY_MAILBOX = "No letters wait for you.";
/**
 * A letter the server no longer shows: mark read answered `LETTER_EXPIRED` (an unread broadcast that
 * expired while the panel stood open; §Change: Delete letters L17). It leaves the list.
 */
export const LETTER_CRUMBLED = "This letter has crumbled to dust.";
/** An expired letter's time in the list and its days-left line (§Change: Delete letters L15). */
export const EXPIRED_LABEL = "Expired";
/** The letters could not be read: the gateway or notification-service is down. */
export const MAILBOX_UNREACHABLE =
  "The letters cannot be reached. Open the mailbox again.";

/** The Take button's words: pressable, then in flight (R39, A5). */
export const TAKE_LABEL = "Take";
export const TAKING_LABEL = "Taking…";
/** The wax stamp over a taken letter's dimmed slots (A5). */
export const TAKEN_STAMP = "Taken";
/** A Take refused for any reason but a full stash, an expired letter or one already taken (R39). */
export const SEAL_WOULD_NOT_BREAK = "The seal would not break. Try again.";

/** The Delete button's word (§Change: Delete letters L18, L23): never trash, discard or burn. */
export const DELETE_LABEL = "Delete";
/** A press on a faint Delete, or a delete refused `LETTER_HAS_ENCLOSURES` (L19, L22). */
export const TAKE_ENCLOSED_FIRST = "Take what is enclosed first.";
/** A delete refused or failed for any other reason (L22). */
export const DELETE_FAILED = "The letter could not be deleted. Try again.";

/** The warning a full stash shows: room for every item the letter holds (R39, D7). */
function stashNeeds(slots: number): string {
  return `Your stash needs ${slots} free ${slots === 1 ? "slot" : "slots"}`;
}

/** Who a letter is from, as the panel names them (R36). */
export function senderName(sender: Letter["sender"]): string {
  return sender === "official" ? "The Barrowspire Wardens" : "System";
}

/** Days left at or under which the panel warns (R36). */
export const EXPIRY_WARNING_DAYS = 3;

export interface SealState {
  /** Lit while anything is unread or holds untaken enclosures; dark otherwise (D12). */
  lit: boolean;
  /** The number on the lit seal: the summary's `waitingCount` (S6). */
  count: number;
}

export function sealState(summary: MailboxSummary | null): SealState {
  const count = summary?.waitingCount ?? 0;
  return { lit: count > 0, count };
}

/**
 * The pulse rule (R35): the newest letter is newer than the last one this player saw. With
 * nothing seen (or an unreadable value) there is nothing to be newer than: the caller records
 * the value without pulsing.
 */
export function isNewerLetter(
  newest: string | undefined,
  lastSeen: string | null | undefined,
): boolean {
  if (!newest || !lastSeen) return false;
  const now = Date.parse(newest);
  const seen = Date.parse(lastSeen);
  if (Number.isNaN(now) || Number.isNaN(seen)) return false;
  return now > seen;
}

/** Enclosures still to be taken: a claim in progress counts as untaken (API surface, Letter). */
export function untaken(letter: Letter): boolean {
  return letter.claimState === "unclaimed" || letter.claimState === "claiming";
}

/**
 * An expired letter (§Change: Delete letters L15): its `expiresAt` is at or before `now`, or a Take
 * of it answered `LETTER_EXPIRED` (`byAnswer`, the ids the store marked so). The one rule the row,
 * the open letter, the Take button, the first-unread choice and the local count all read. An
 * unreadable `expiresAt` is left to the server, which judges every Take anyway.
 */
export function isExpired(
  letter: Letter,
  now: number,
  byAnswer: readonly string[] = [],
): boolean {
  return byAnswer.includes(letter.id) || Date.parse(letter.expiresAt) <= now;
}

/**
 * The letter can be deleted (§Change: Delete letters L6, L19): it has no enclosures, they are taken,
 * or it has expired. One with enclosures still to take (a claim half done included) cannot.
 */
export function deletable(
  letter: Letter,
  now: number,
  byAnswer: readonly string[] = [],
): boolean {
  return !untaken(letter) || isExpired(letter, now, byAnswer);
}

/** What `waitingCount` counts (S6): unread, or holding untaken enclosures. */
function waiting(letter: Letter): boolean {
  return !letter.read || untaken(letter);
}

/**
 * The letter the panel opens on (R38, §Change: Delete letters L16): the first unread that is not
 * expired (the seal never counted an expired one), else the newest; none when empty.
 */
export function initialLetter(
  letters: readonly Letter[],
  now: number,
  byAnswer: readonly string[] = [],
): string | null {
  const first = letters.find((l) => !l.read && !isExpired(l, now, byAnswer));
  return (first ?? letters[0])?.id ?? null;
}

const less = (n: number) => Math.max(0, n - 1);

/**
 * The summary once `letter` is read, so the seal lowers at once without another fetch (R38). An
 * expired letter counted nowhere (§Change: Delete letters L4, L16): reading it lowers nothing.
 */
export function afterRead(
  summary: MailboxSummary,
  letter: Letter,
  now: number,
  byAnswer: readonly string[] = [],
): MailboxSummary {
  if (letter.read || isExpired(letter, now, byAnswer)) return summary;
  return {
    ...summary,
    unreadCount: less(summary.unreadCount),
    waitingCount: untaken(letter)
      ? summary.waitingCount
      : less(summary.waitingCount),
  };
}

/**
 * The summary once `letter` is deleted, so the seal drops at once by whatever it still counted
 * (§Change: Delete letters L21): normally nothing, and nothing at all for an expired one (L4).
 */
export function afterDelete(
  summary: MailboxSummary,
  letter: Letter,
  now: number,
  byAnswer: readonly string[] = [],
): MailboxSummary {
  return isExpired(letter, now, byAnswer)
    ? summary
    : uncounted(summary, letter);
}

/**
 * The letter the panel opens once `deletedId` leaves the list (L21): the one after it (the next
 * older), else the one before it; none when it was the last, or not in the list.
 */
export function nextLetter(
  letters: readonly Letter[],
  deletedId: string,
): string | null {
  const i = letters.findIndex((l) => l.id === deletedId);
  if (i < 0) return null;
  return (letters[i + 1] ?? letters[i - 1])?.id ?? null;
}

/** The summary once `letter` has left the mailbox (it expired): it counts nowhere (R9). */
export function withoutLetter(
  summary: MailboxSummary,
  letter: Letter,
): MailboxSummary {
  return uncounted(summary, letter);
}

/**
 * The summary once `letter`'s enclosures are taken, so the seal lowers at once (R39). Taking also
 * reads the letter, so a taken letter counts nowhere, as one that left the mailbox does.
 */
export function afterTake(
  summary: MailboxSummary,
  letter: Letter,
): MailboxSummary {
  return uncounted(summary, letter);
}

/** `summary` with `letter` taken out of every count it is in. */
function uncounted(summary: MailboxSummary, letter: Letter): MailboxSummary {
  return {
    ...summary,
    unreadCount: letter.read ? summary.unreadCount : less(summary.unreadCount),
    unclaimedCount: untaken(letter)
      ? less(summary.unclaimedCount)
      : summary.unclaimedCount,
    waitingCount: waiting(letter)
      ? less(summary.waitingCount)
      : summary.waitingCount,
  };
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** How long ago a letter was sent, as a list row says it (R36). */
export function relativeTime(sentAt: string, now: number): string {
  const ago = now - Date.parse(sentAt);
  if (!(ago >= MINUTE)) return "just now";
  if (ago < HOUR) return `${Math.floor(ago / MINUTE)}m ago`;
  if (ago < DAY) return `${Math.floor(ago / HOUR)}h ago`;
  return `${Math.floor(ago / DAY)}d ago`;
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** The day a letter was sent, in the player's own time zone: "4 Nov 2026" (R36). */
export function sentDate(sentAt: string): string {
  const d = new Date(sentAt);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** Whole days until a letter expires, any part of a day counting as one; never below 0. */
export function daysLeft(expiresAt: string, now: number): number {
  return Math.max(0, Math.ceil((Date.parse(expiresAt) - now) / DAY));
}

/**
 * Past this many days a letter is one kept until it is taken, not one counting down: an owed quest
 * reward's letter never expires (ADR-0124), and "2900000 days left" says nothing a player can use.
 */
export const KEPT_UNTIL_TAKEN_DAYS = 3650;

/**
 * The days-left line, in the warning tone at three days or fewer (R36); "Expired", out of the
 * warning tone, once the letter has expired (§Change: Delete letters L15); "Kept until taken" past ten years.
 */
export function expiryLine(
  days: number,
  expired = false,
): { text: string; warning: boolean } {
  if (expired) return { text: EXPIRED_LABEL, warning: false };
  if (days > KEPT_UNTIL_TAKEN_DAYS) return { text: "Kept until taken", warning: false };
  return {
    text: `${days} ${days === 1 ? "day" : "days"} left`,
    warning: days <= EXPIRY_WARNING_DAYS,
  };
}

/** The stash slots a letter's items take: the sum of their quantities (R39). Gold takes none. */
function slotCount(letter: Letter): number {
  return letter.enclosures.reduce(
    (n, e) => (e.kind === "item" ? n + (e.quantity ?? 1) : n),
    0,
  );
}

/** What a Take's answer does to the open letter (R39; Edge States). */
export type TakeOutcome =
  /** Taken: its slots dim under the stamp and the button goes. */
  | { kind: "taken" }
  /** It expired: it stays in the list, shown expired, with no warning (§Change: Delete letters L17). */
  | { kind: "expired" }
  /** Nothing was taken: a warning line, and the button stays. */
  | { kind: "refused"; warning: string };

/**
 * A refused Take, by the gateway's error `code` (undefined for a failure that never reached it).
 * A letter already taken (another tab, a double press) is shown taken.
 */
export function takeOutcome(
  code: string | undefined,
  letter: Letter,
): TakeOutcome {
  switch (code) {
    case "LETTER_ALREADY_CLAIMED":
      return { kind: "taken" };
    case "LETTER_EXPIRED":
      return { kind: "expired" };
    case "STASH_FULL":
      return { kind: "refused", warning: stashNeeds(slotCount(letter)) };
    default:
      return { kind: "refused", warning: SEAL_WOULD_NOT_BREAK };
  }
}

/** What a failed Delete's answer does (§Change: Delete letters L21, L22). */
export type DeleteOutcome =
  /** The letter is gone: it leaves the list. */
  | { kind: "deleted" }
  /** Nothing was deleted: a warning line, and the letter stays open. */
  | { kind: "refused"; warning: string };

/**
 * A failed delete, by the gateway's error `code` (undefined for a failure that never reached it).
 * A letter already gone (`NOT_FOUND`: deleted in another tab) is the player's aim met: deleted.
 */
export function deleteOutcome(code: string | undefined): DeleteOutcome {
  switch (code) {
    case "NOT_FOUND":
      return { kind: "deleted" };
    case "LETTER_HAS_ENCLOSURES":
      return { kind: "refused", warning: TAKE_ENCLOSED_FIRST };
    default:
      return { kind: "refused", warning: DELETE_FAILED };
  }
}

/** One row of the letter list (R36). */
export interface LetterRow {
  id: string;
  title: string;
  time: string;
  /** Unread rows are bright with a lit seal dot; read rows dim. Never on an expired row. */
  unread: boolean;
  /** Expired (L15): grey, "Expired" in place of its time. */
  expired: boolean;
  /** The enclosure glyph: lit while untaken, dim once taken or expired, absent without enclosures. */
  glyph: "none" | "lit" | "dim";
}

export function letterRow(
  letter: Letter,
  now: number,
  byAnswer: readonly string[] = [],
): LetterRow {
  const expired = isExpired(letter, now, byAnswer);
  return {
    id: letter.id,
    title: letter.title,
    time: expired ? EXPIRED_LABEL : relativeTime(letter.sentAt, now),
    unread: !letter.read && !expired,
    expired,
    glyph:
      letter.enclosures.length === 0
        ? "none"
        : untaken(letter) && !expired
          ? "lit"
          : "dim",
  };
}

/** One slot of the Enclosed row (R37, S8). */
export type EnclosureSlot =
  | {
      kind: "item";
      /** The snapshot in the run's item shape: the item tip is built from it (`itemView`). */
      item: ItemState;
      icon: ItemIconName;
      /** "x3" for a quantity above 1, empty otherwise. */
      quantity: string;
    }
  | { kind: "gold"; icon: "coins"; amount: string };

/** The open letter as the right side of the panel draws it (R36, R37). */
export interface LetterDetail {
  id: string;
  title: string;
  sender: string;
  sent: string;
  expiry: { text: string; warning: boolean };
  body: string;
  /** Empty on a letter without enclosures: the panel draws no Enclosed row. */
  enclosed: EnclosureSlot[];
  /**
   * The enclosures are still to be taken: the seam the Take button (I-1GZGD-7) reads. False on a
   * letter without enclosures. Still true on an expired letter: its Take is held, not gone.
   */
  untaken: boolean;
  /** Expired (L15): "Expired", its enclosures faded, its Take held. */
  expired: boolean;
  /** Its Delete can be pressed (§Change: Delete letters L19); faint otherwise. */
  deletable: boolean;
}

export function letterDetail(
  letter: Letter,
  now: number,
  byAnswer: readonly string[] = [],
): LetterDetail {
  const expired = isExpired(letter, now, byAnswer);
  return {
    id: letter.id,
    title: letter.title,
    sender: senderName(letter.sender),
    sent: sentDate(letter.sentAt),
    expiry: expiryLine(daysLeft(letter.expiresAt, now), expired),
    body: letter.body,
    enclosed: letter.enclosures.flatMap(enclosureSlot),
    untaken: letter.enclosures.length > 0 && untaken(letter),
    expired,
    deletable: deletable(letter, now, byAnswer),
  };
}

function enclosureSlot(enclosure: Enclosure): EnclosureSlot[] {
  if (enclosure.kind === "gold")
    return [
      {
        kind: "gold",
        icon: "coins",
        amount: (enclosure.gold ?? 0).toLocaleString("en-US"),
      },
    ];
  if (!enclosure.item) return [];
  const item = snapshotItem(enclosure.item);
  const quantity = enclosure.quantity ?? 1;
  return [
    {
      kind: "item",
      item,
      // the bag's own rule (`satchelIcon`): the stats name the item's type where the snapshot does not
      icon: itemIcon({ ...item, item_type: getItemType(item) }),
      quantity: quantity > 1 ? `x${quantity}` : "",
    },
  ];
}

/**
 * A stored snapshot in the run's item shape, so the bag's icon rule and the item tip read it as
 * they read any item (A2). It has no instance yet: the claim mints one. Zero and empty fields are
 * left out, as the loadout's instances leave them (`instanceItem`).
 */
export function snapshotItem(snapshot: ItemSnapshot): ItemState {
  const item: ItemState = {
    item_id: snapshot.templateId,
    entity_id: "",
    name: snapshot.name,
    quantity: 1,
  };
  const optional: Partial<ItemState> = {
    item_type: snapshot.itemType,
    rarity: snapshot.rarity,
    item_level: snapshot.itemLevel,
    required_level: snapshot.requiredLevel,
    affixes: snapshot.affixes?.length ? snapshot.affixes : undefined,
    unique_effect: snapshot.uniqueEffectText,
    attack_power: snapshot.attackPower,
    critical_rate: snapshot.criticalRate,
    weapon_type: snapshot.weaponType,
    defense_rating: snapshot.defenseRating,
    magic_resistance: snapshot.magicResistance,
    armor_slot: snapshot.armorSlot,
    healing_amount: snapshot.healingAmount,
    mana_amount: snapshot.manaAmount,
    description: snapshot.description,
  };
  for (const [key, value] of Object.entries(optional))
    if (value) Object.assign(item, { [key]: value });
  return item;
}

/** The Take button and the Taken stamp, as the open letter draws them. */
export interface TakeView {
  /** Null once taken, and on a letter without enclosures. */
  button: { label: string; enabled: boolean } | null;
  /** The "Taken" wax stamp over the dimmed slots. */
  stamp: boolean;
}

/**
 * The Take controls for the open letter (R39): "Take" while its enclosures are untaken,
 * "Taking…" and not pressable while its claim is in flight, and the stamp once taken. `taking`
 * is the letter whose claim is in flight, if any: one take at a time per panel, so while another
 * letter's is, this one's Take cannot be pressed either; nor while a delete (`deleting`) is in
 * flight (§Change: Delete letters L19). An expired letter's Take is held: drawn, never pressable
 * (L15).
 */
export function takeView(
  detail: Pick<LetterDetail, "id" | "enclosed" | "untaken" | "expired">,
  taking: string | null,
  deleting: string | null,
): TakeView {
  if (detail.enclosed.length === 0) return { button: null, stamp: false };
  if (!detail.untaken) return { button: null, stamp: true };
  return {
    button:
      taking === detail.id
        ? { label: TAKING_LABEL, enabled: false }
        : {
            label: TAKE_LABEL,
            enabled: taking === null && deleting === null && !detail.expired,
          },
    stamp: false,
  };
}

/** The Delete button as the open letter draws it (§Change: Delete letters L18, L19). */
export interface DeleteView {
  label: string;
  /**
   * `lit`: a press deletes. `faint`: enclosures still wait, and a press only shows
   * `TAKE_ENCLOSED_FIRST`. `held`: a delete or a Take is in flight, and a press does nothing.
   */
  state: "lit" | "faint" | "held";
}

/**
 * The Delete control for the open letter (L19): one delete at a time per panel, and none while any
 * Take is in flight (`taking`, `deleting`: the letter whose request is in flight, if any).
 */
export function deleteView(
  detail: Pick<LetterDetail, "deletable">,
  taking: string | null,
  deleting: string | null,
): DeleteView {
  const state =
    taking !== null || deleting !== null
      ? "held"
      : detail.deletable
        ? "lit"
        : "faint";
  return { label: DELETE_LABEL, state };
}
