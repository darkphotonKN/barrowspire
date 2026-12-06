/**
 * The open bar (FS-MQYEX §D): how far along the player's own timed open is, drawn in the world
 * over the shut container they stand at. It borrows the countdown's bar (`drawCountdownBar`) so
 * the canvas keeps one bar look, but it is not a countdown: it fills from the left, carries no
 * number, and sits over a thing in the world, not along a panel's foot (the design guideline,
 * UI Chrome → Open bar).
 *
 * The server counts the timed open; this only draws what a state said. Between states the fill
 * may run on with real time so it reads smooth, never past full, and the next state corrects it.
 * A full bar opens nothing: the container opens on the state that shows it open.
 *
 * Phaser-free: it draws through the slice of a graphics object `drawCountdownBar` asks for.
 */

import type { TimedOpenState } from "@/types/gameState";
import { COUNTDOWN_BAR_H, drawCountdownBar } from "./countdownBar";
import type { Rect } from "./partyPanelLayout";

/** The bar's size, and how far its foot stands above the container's sprite (R24; tunable, D15). */
export const OPEN_BAR = { width: 44, height: COUNTDOWN_BAR_H, gap: 10 } as const;

/** The bar over a container: centred on its sprite's bounds, its foot `gap` above their top (R24). */
export function openBarRect(sprite: Rect): Rect {
  return {
    x: sprite.x + sprite.width / 2 - OPEN_BAR.width / 2,
    y: sprite.y - OPEN_BAR.gap - OPEN_BAR.height,
    width: OPEN_BAR.width,
    height: OPEN_BAR.height,
  };
}

/**
 * How full the bar is, 0 to 1: the state's `elapsed / duration`, run on by the real time since
 * that state arrived (R22). Never past full, never behind the state, and empty for a timed open
 * that makes no sense (no duration), so a bad state never shows a finished bar.
 */
export function openBarFraction(open: TimedOpenState, sinceStateMs = 0): number {
  if (!(open.duration > 0) || !Number.isFinite(open.elapsed)) return 0;
  const since = sinceStateMs > 0 ? sinceStateMs / 1000 : 0;
  return Math.min(1, Math.max(0, (open.elapsed + since) / open.duration));
}

/** The open bar over a container's sprite, `fraction` full, in the countdown bar's look (R24). */
export function drawOpenBar(
  g: Parameters<typeof drawCountdownBar>[0],
  sprite: Rect,
  fraction: number,
): void {
  drawCountdownBar(g, openBarRect(sprite), fraction);
}

/**
 * The words over the bar for what the timed interact is for (FS-5FZ4J §I R49, §J R54): a search
 * of a secret door, a prayer at the hallowed altar, the forcing of a locked reliquary (FS-9TR4A
 * §F R41), the shift of a mystery wall (FS-36KZS §F R35) and an offering at the Altar of
 * Transferring Light (FS-544VP §E R30) say so; a container's open carries
 * none, as it never did, and neither does a kind this client does not know.
 */
export function openBarLabel(targetKind: string | undefined): string | null {
  if (targetKind === "search") return "Searching…";
  if (targetKind === "pray") return "Praying…";
  if (targetKind === "force") return "Forcing…";
  if (targetKind === "shift") return "Shifting…";
  if (targetKind === "offer") return "Offering…";
  return null;
}

/**
 * What the bar stands over: the bounds of every sprite drawn for its target, as one rect. A
 * container is one sprite; a secret door's cracks are one decal per wall piece of its face
 * (FS-5FZ4J §J R54).
 */
export function openBarOver(sprites: readonly Rect[]): Rect {
  const x0 = Math.min(...sprites.map((r) => r.x));
  const y0 = Math.min(...sprites.map((r) => r.y));
  const x1 = Math.max(...sprites.map((r) => r.x + r.width));
  const y1 = Math.max(...sprites.map((r) => r.y + r.height));
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}
