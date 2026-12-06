/**
 * A field's lore objects (FS-6J5F3 §A R6-R10): each `lore_object` seal piece the state sends is drawn
 * as its key's look (`fieldLore.ts`) at its point, depth-sorted with the world, with the amber
 * interactable mark at its foot; one no longer sent is dropped. E reads the nearest in reach by
 * sending `interact { entity_id }` (the field's reach, `fieldReach.ts`, picks it among the piles),
 * and the reply is said as a lore line through the UI scene's lore slot, never a HUD notice: a
 * `lore_object` reply says its key's line, an out-of-reach reply to a reading the barrow's too-far
 * line (`loreCopy.ts`). The lore slot's queue drops a line equal to the one showing or waiting, so a
 * mashed E never stacks the same line (R9, `loreLine.ts`).
 *
 * The class is Phaser-free: the scene hands it a stage to draw on, a port for sends and lines, and a
 * clock. {@link fieldLoreOnScene} is the field scene's stage.
 */

import type * as Phaser from "phaser";
import { ActionType, type InteractPayload } from "@/assets/types/client";
import type { ArtLibrary } from "@/render/art/library";
import { worldToScreen, type Point } from "@/render/iso";
import { addProp, type Occupant, type Stamp } from "@/render/world";
import type { SealPieceState } from "@/types/gameState";
import { palette } from "@/utils/canvasPalette";
import { LORE_OBJECT, fieldLoreOf, type LoreLook } from "@/ui/fieldLore";
import type { InteractReply } from "@/ui/floor";
import { loreForReply } from "@/ui/loreCopy";
import type { LoreLine } from "@/ui/loreLine";

/** How near, in world px, the player stands to read a lore object: the server's lore piece reach (R2). */
export const LORE_REACH = 60;

/**
 * How long, in ms, after a reading its reply is waited for: a `too_far` inside it is the reading's,
 * said as a line; one after it (or with no reading sent) is some other reach's and not said here.
 */
export const READING_WINDOW_MS = 1000;

/** A lore object as drawn. */
export interface LoreSprite {
  /** What of it stands in a building as its own, for the indoor blackout's mask: its prop. */
  readonly parts: readonly Stamp[];
  /** Shown or hidden whole, its mark with it. */
  setVisible(visible: boolean): void;
  destroy(): void;
}

/** Where lore objects are drawn: one look, with its mark, at a world point. */
export interface LoreStage {
  place(look: LoreLook, at: Point): LoreSprite;
}

/** Messages to the server, and lines said through the UI scene's lore slot. */
export interface LorePort {
  send(action: typeof ActionType.Interact, payload: InteractPayload): void;
  say(line: LoreLine): void;
}

interface Drawn {
  piece: SealPieceState;
  sprite: LoreSprite;
}

export class FieldLoreObjects {
  private readonly drawn = new Map<string, Drawn>();
  /** Until when a reading's reply is waited for; none, no reading sent. */
  private readingUntil: number | undefined;

  constructor(
    private readonly stage: LoreStage,
    private readonly port: LorePort,
    private readonly now: () => number = Date.now,
  ) {}

  /**
   * One state's seal pieces are the whole truth: each `lore_object` among them drawn as its key's
   * look, kept while it is sent, redrawn should its key change; every other piece is not a field's.
   */
  sync(pieces: readonly SealPieceState[]): void {
    const objects = pieces.filter((p) => p.kind === LORE_OBJECT);
    const present = new Set(objects.map((p) => p.entity_id));
    for (const [id, drawn] of this.drawn) {
      if (present.has(id)) continue;
      drawn.sprite.destroy();
      this.drawn.delete(id);
    }
    for (const piece of objects) {
      const before = this.drawn.get(piece.entity_id);
      if (before && before.piece.key === piece.key) {
        before.piece = piece;
        continue;
      }
      before?.sprite.destroy();
      const at = { x: piece.position.x, y: piece.position.y };
      this.drawn.set(piece.entity_id, { piece, sprite: this.stage.place(fieldLoreOf(piece.key).look, at) });
    }
  }

  /** The nearest lore object within {@link LORE_REACH} of `at`; none in reach, nothing. */
  nearest(at: Point): SealPieceState | undefined {
    let best: SealPieceState | undefined;
    let bestDistance = LORE_REACH;
    for (const { piece } of this.drawn.values()) {
      const d = Math.hypot(at.x - piece.position.x, at.y - piece.position.y);
      if (d <= bestDistance) {
        best = piece;
        bestDistance = d;
      }
    }
    return best;
  }

  /** A reading: one interact with the object's id; its reply is waited for (R7). */
  read(piece: SealPieceState): void {
    this.port.send(ActionType.Interact, { entity_id: piece.entity_id });
    this.readingUntil = this.now() + READING_WINDOW_MS;
  }

  /**
   * An interact reply heard by the field: a `lore_object` reply says its key's line, and a `too_far`
   * answering a reading in its window says the too-far line (R8). Whether it was the lore objects'
   * to say; any other reply is left to the field's other pieces.
   */
  replied(reply: InteractReply): boolean {
    const reading = this.readingUntil !== undefined && this.now() <= this.readingUntil;
    const ours = reply.reason === LORE_OBJECT || (reply.reason === "too_far" && reading);
    if (!ours) return false;
    this.readingUntil = undefined;
    const line = loreForReply(reply);
    if (line) this.port.say(line);
    return true;
  }

  /** The one hide rule (FS-6J5F3 §C R22): each lore object standing where `hidden` names is hidden; the rest shown. */
  hideWhere(hidden: (at: Point) => boolean): void {
    for (const { piece, sprite } of this.drawn.values()) sprite.setVisible(!hidden(piece.position));
  }

  /** Every lore object where it stands, for a building's blackout mask (FS-9PN7X §D). */
  *standing(): Iterable<Occupant> {
    for (const { piece, sprite } of this.drawn.values()) yield { parts: sprite.parts, at: piece.position };
  }

  /** Everything one visit drew is let go, as the field's scene ends. */
  release(): void {
    for (const drawn of this.drawn.values()) drawn.sprite.destroy();
    this.drawn.clear();
    this.readingUntil = undefined;
  }
}

/** The mark's depth: over the field's ground, under everything standing. */
const LORE_MARK_DEPTH = 0.5;

/** The mark's ring on the ground round a lore object's foot, in screen px (an iso circle). */
const LORE_MARK = { width: 48, height: 24, line: 2, alpha: 0.7 } as const;

/**
 * The field scene's lore objects: each look a baked prop at its point, depth-sorted as props are,
 * under its optional tint; its mark a faint amber ring on the ground at its foot (amber means
 * interactable, design guideline "Gameplay accent"; the mark's form judged on a screenshot).
 */
export function fieldLoreOnScene(scene: Phaser.Scene, art: ArtLibrary, port: LorePort): FieldLoreObjects {
  return new FieldLoreObjects(
    {
      place: (look, at) => {
        const { sprite } = addProp(scene, art, look.sheet, at, look.animation ? { animation: look.animation } : {});
        if (look.tint !== undefined) sprite.setTint(look.tint);
        const foot = worldToScreen(at.x, at.y);
        const mark = scene.add.graphics();
        mark.lineStyle(LORE_MARK.line, palette.interactable, LORE_MARK.alpha);
        mark.strokeEllipse(foot.x, foot.y, LORE_MARK.width, LORE_MARK.height);
        mark.setDepth(LORE_MARK_DEPTH);
        return {
          parts: [sprite],
          setVisible: (visible) => {
            sprite.setVisible(visible);
            mark.setVisible(visible);
          },
          destroy: () => {
            sprite.destroy();
            mark.destroy();
          },
        };
      },
    },
    port,
  );
}
