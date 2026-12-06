/**
 * A tomb's personal container on the canvas (FS-RSRDG §Change: Tomb loot 2026-12-06 TL9): drawn as
 * the dressing it stands in place of, from the tomb kit's own sheets. The burial urn shows `closed`
 * until opened and `open` after, as a sack does; the open sarcophagus always shows its `open` frame.
 * A spent one (open with nothing left for me, until my loot lockout ends) is drawn faint. Until the
 * kit's sheets are baked, the sack's and the chest's placeholders stand in.
 *
 * Phaser-free: the scene draws what {@link personalLook} names.
 */

import type { PersonalKind } from "@/types/gameState";
import { CHEST } from "./chest";
import { SACK, sackFrame } from "./sack";
import { TOMB_KIT } from "./tombDressing";

/** How faint a spent personal container is drawn. */
export const SPENT_PERSONAL_ALPHA = 0.5;

/** What one personal container shows: its sheet and frame, the placeholder texture without the sheet, and its alpha. */
export interface PersonalLook {
  sheet: string;
  frame: string;
  fallback: string;
  alpha: number;
}

/** The look of a personal container of the kind, open or not, spent or not. */
export function personalLook(kind: PersonalKind, isOpen: boolean, spent: boolean): PersonalLook {
  const alpha = spent ? SPENT_PERSONAL_ALPHA : 1;
  if (kind === "urn") {
    const frame = sackFrame(isOpen);
    return { sheet: TOMB_KIT.dressing.urn.sheet, frame, fallback: SACK.placeholder[frame], alpha };
  }
  const open = TOMB_KIT.dressing.sarcophagus_open;
  return { sheet: open.sheet, frame: open.animation ?? "open", fallback: CHEST.placeholder.open, alpha };
}
