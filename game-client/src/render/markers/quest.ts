/**
 * Quest markers (FS-VHYYH §G R54; game-client CONTEXT "Quest marker"): the mark over an NPC that has
 * something for this player, an exclamation mark for a quest it gives that is available, a question
 * mark for a held quest ready to turn in to it, and the question mark too over an NPC a held quest in
 * progress still asks the player to talk to (owner, 2026-12-11, at the browser check: the player was left
 * to find the Bellringer unmarked); ready wins, then the talk, then available; a quest in progress shows
 * none over its giver. The
 * player's own, read from the quest store, unlike the function marker (FS-MRZH7), which everyone sees
 * alike.
 *
 * Drawn in the function marker's style: amber shapes outlined in the marker stroke, at the marker
 * depth, through {@link paintMarkerShapes}, the one routine the sigil is drawn by too. Phaser-free:
 * which mark, its shapes and its placing, tested without a canvas. Scenes draw them.
 */

import { questsOffered, questsReadyFor, questsToTalkAbout, type QuestDefinitions, type QuestListView } from "@/stores/questStore";
import { questDefinition } from "@/data/quests";
import { palette } from "@/utils/canvasPalette";

/** Which mark an NPC wears for this player: `talk` is one a held quest sends the player to, drawn as `ready` is. */
export type QuestMarkKind = "available" | "ready" | "talk";

/**
 * The mark over the NPC with this NPC id (R54): `ready` when a held quest is ready to turn in to it, else
 * `talk` when a held quest in progress still asks the player to talk to it (R55's talk row), else
 * `available` when a quest it gives is available, else none. An NPC without an id wears none.
 */
export function questMarkKind(
  view: QuestListView,
  npcId: string | undefined,
  definitions: QuestDefinitions = questDefinition,
): QuestMarkKind | null {
  if (!npcId) return null;
  if (questsReadyFor(view, npcId, definitions).length > 0) return "ready";
  if (questsToTalkAbout(view, npcId, definitions).length > 0) return "talk";
  if (questsOffered(view, npcId, definitions).length > 0) return "available";
  return null;
}

type Pt = { x: number; y: number };

/** Screen px between the mark's foot and what it stands on: the sigil's top, or the name's. */
export const QUEST_MARK_GAP = 3;

/** The mark's height in px at 1x, a step taller than the sigil's 11 so it reads from across the square. */
export const QUEST_MARK_H = 18;

/** The dot under either mark: the sigil's lozenge, small (FS-MRZH7 req 4). */
function dot(x: number, y: number): Pt[] {
  const w = 5;
  const h = 5;
  return [
    { x, y: y - h },
    { x: x + w / 2, y: y - h / 2 },
    { x, y },
    { x: x - w / 2, y: y - h / 2 },
  ];
}

/** An arc's points about (`cx`, `cy`) at radius `r`, from `from`° to `to`° (maths angles, y up). */
function arc(cx: number, cy: number, r: number, from: number, to: number, steps: number): Pt[] {
  const points: Pt[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = ((from + ((to - from) * i) / steps) * Math.PI) / 180;
    points.push({ x: cx + r * Math.cos(a), y: cy - r * Math.sin(a) });
  }
  return points;
}

/**
 * The mark's shapes, each a closed outline, standing with its foot on (`x`, `y`): the caller puts the
 * foot just above the sigil, or the name where there is none.
 *
 * - `available`, the exclamation mark: a bar tapering to its foot over the dot.
 * - `ready` and `talk`, the question mark: a hook over the top and down the right to a short stem, over
 *   the dot.
 */
export function questMarkShapes(kind: QuestMarkKind, x: number, y: number): Pt[][] {
  const top = y - QUEST_MARK_H;
  if (kind === "available") {
    return [
      [
        { x: x - 3, y: top },
        { x: x + 3, y: top },
        { x: x + 1.5, y: y - 6.8 },
        { x: x - 1.5, y: y - 6.8 },
      ],
      dot(x, y),
    ];
  }
  // the hook: a band between two circles about one centre, open at its lower left, its right end
  // run down into the stem
  const cx = x;
  const cy = top + 5.2;
  const outer = 5.2;
  const inner = 2;
  const stem = 1.6;
  const hook = [
    ...arc(cx, cy, outer, 165, -50, 14),
    { x: x + stem, y: cy + outer * 0.9 },
    { x: x + stem, y: y - 6.8 },
    { x: x - stem, y: y - 6.8 },
    { x: x - stem, y: cy + inner * 0.95 },
    ...arc(cx, cy, inner, -60, 165, 10),
  ];
  return [hook, dot(x, y)];
}

/** What a marker's shapes are painted with: a Phaser Graphics, or a recording in a test. */
export interface MarkerPainter {
  fillStyle(color: number, alpha?: number): unknown;
  fillPoints(points: Pt[], closeShape?: boolean): unknown;
  lineStyle(width: number, color: number, alpha?: number): unknown;
  strokePoints(points: Pt[], closeShape?: boolean): unknown;
}

/** The marker stroke's width round a sigil or quest mark, in px (FS-MRZH7 req 4). */
export const MARKER_SHAPE_STROKE = 1.5;

/**
 * The quest mark's outline in a field world, in px (FS-X2F2H R54; the owner's quests browser check,
 * I-VHYYH-19): the town's own marker stroke, not the 3 px every other field marker wears
 * (`FIELD_MARKER_OUTLINE`). A name's stroke lies under its fill, so only its outer half shows; a shape's
 * is painted over its fill, centred on the edge, and at 3 px it covered the mark's 3 px stem, leaving it
 * near black. At 1.5 the dark rim still parts the amber from the daylit grass, and the amber stays the
 * most of the mark (1 px read no better at 1x or 2x).
 */
export const FIELD_QUEST_MARK_STROKE = MARKER_SHAPE_STROKE;

/**
 * Paints `shapes` as the function marker is painted (FS-MRZH7 req 4): each filled amber
 * (`palette.markerFunction`), then each outlined in the marker stroke ink, {@link MARKER_SHAPE_STROKE}
 * wide unless `stroke` says otherwise (a field passes {@link FIELD_QUEST_MARK_STROKE}). The sigil and the
 * quest marks are drawn by this one routine.
 */
export function paintMarkerShapes<G extends MarkerPainter>(g: G, shapes: Pt[][], stroke = MARKER_SHAPE_STROKE): G {
  g.fillStyle(palette.markerFunction, 1);
  for (const shape of shapes) g.fillPoints(shape, true);
  g.lineStyle(stroke, palette.markerStroke, 1);
  for (const shape of shapes) g.strokePoints(shape, true);
  return g;
}
