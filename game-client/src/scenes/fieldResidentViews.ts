/**
 * A field's residents (FS-6J5F3 §B R14, R15, R18; §F R38): each NPC the state sends is drawn as the
 * town's folk, facing its own way from the residents' table (`fieldResidents.ts`), and dropped once
 * it is no longer sent. E with one nearest (the field's reach, `fieldReach.ts`) opens its telling the
 * Elder's way on the UI scene's dialogue card, through the town's own card (`telling.ts`): every talk
 * from the first passage, with its quest rows after its own, found by the resident's NPC id (FS-VHYYH
 * R55, R56; `questTalk.ts`). While the card is open the resident turns to the player, and
 * back after; the card closes on *Farewell* or Esc, and also when the player's health drops, when they
 * fall, when the resident is no longer sent, or when they leave the world. Over each resident with an NPC
 * id stands this player's quest mark (FS-VHYYH R54), following the quest list as it changes.
 *
 * The class is Phaser-free: the scene hands it a stage to draw on and its UI bridge.
 * {@link fieldResidentsOnScene} is the field scene's stage.
 */

import type * as Phaser from "phaser";
import type { ArtLibrary } from "@/render/art/library";
import {
  FIELD_MARKER_OUTLINE,
  FIELD_QUEST_MARK_STROKE,
  MARKER_DEPTH,
  QUEST_MARK_GAP,
  paintMarkerShapes,
  questMarkKind,
  questMarkShapes,
  type QuestMarkKind,
} from "@/render/markers";
import { facingFrom, nearestScreenFacing, standAt, worldToScreen, type Facing8, type Point } from "@/render/iso";
import { facingVector } from "@/render/iso/facing";
import type { Occupant, Stamp } from "@/render/world";
import type { NPCState } from "@/types/gameState";
import { fieldResident, type ResidentLook } from "./fieldResidents";
import { buildFolkFigure } from "./folkFigure";
import type { QuestsPort } from "./questPort";
import { QuestTalk } from "./questTalk";
import { DialogueCard, telling, type BustSource, type DialogueUi } from "./telling";

/** How near, in world px, the player stands to talk to a resident: the server's NPC talk range (R15). */
export const RESIDENT_REACH = 80;

/** A resident as drawn. */
export interface ResidentFigure {
  /** What of it stands in a building as its own, for the indoor blackout's mask: never its plate. */
  readonly parts: readonly Stamp[];
  /** The body as it shows now, the bust's frame; none while it has none. */
  body(): BustSource | undefined;
  /** This frame: stood at `at`, idling, turned toward the world vector `toward`. */
  show(at: Point, toward: Point, time: number, delta: number): void;
  /** Shown or hidden whole, its plate and quest mark with it. */
  setVisible(visible: boolean): void;
  /** Its quest mark (FS-VHYYH R54): an exclamation mark, a question mark, or none. */
  mark(kind: QuestMarkKind | null): void;
  destroy(): void;
}

/**
 * Where residents are drawn: one figure from its NPC, first facing `facing`, at its look's alpha and
 * scale (each none, as baked).
 */
export interface ResidentStage {
  place(npc: NPCState, facing: Facing8, look: ResidentLook): ResidentFigure;
}

/** What the player's body says this state, for the card's closes (R18). */
export interface ResidentListener {
  health: number;
  fallen: boolean;
}

interface Drawn {
  npc: NPCState;
  figure: ResidentFigure;
  facing: Facing8;
}

export class FieldResidentViews {
  private readonly drawn = new Map<string, Drawn>();
  /** The card a talk rides, the town's own (R16): a resident's telling offers nothing but its pages. */
  private readonly card: DialogueCard<FieldResidentViews, undefined>;
  /** The player's health at the last state: a drop closes the card (R18). */
  private lastHealth?: number;
  /** Quests on the card (FS-VHYYH R55, R56): the quest rows after the resident's own. */
  private readonly questTalk: QuestTalk<FieldResidentViews, undefined>;
  /** The quest marks' hold on the quest list, until the visit is let go. */
  private unsubscribeQuests?: () => void;

  constructor(
    private readonly stage: ResidentStage,
    ui: () => DialogueUi,
    private readonly quests: QuestsPort,
  ) {
    // the marks follow the quest list as it changes, no reseat needed (FS-VHYYH R54, R58)
    this.unsubscribeQuests = quests.subscribe(() => this.markQuests());
    this.card = new DialogueCard<FieldResidentViews, undefined>(this, {
      ui,
      bodyOf: (entityId) => this.drawn.get(entityId)?.figure.body(),
      pending: () => undefined,
      closed: () => this.questTalk.closed(),
    });
    this.questTalk = new QuestTalk(this.card, quests);
  }

  /** A resident's card is open: the field holds movement, attacks, abilities and its E (R18). */
  get talking(): boolean {
    return this.card.open !== undefined;
  }

  /**
   * One state's NPCs are the whole truth (R38): each drawn once, facing its table's way at its table's
   * alpha (FS-94CK3 §I R48) and scale (FS-R1SG7 §G R31), and kept while it is sent; one no longer
   * sent is dropped, and a card open on it closes.
   */
  sync(npcs: readonly NPCState[]): void {
    const present = new Set(npcs.map((npc) => npc.entity_id));
    for (const [id, drawn] of this.drawn) {
      if (present.has(id)) continue;
      drawn.figure.destroy();
      this.drawn.delete(id);
      if (this.card.open?.who.entityId === id) this.card.close();
    }
    for (const npc of npcs) {
      const before = this.drawn.get(npc.entity_id);
      if (before) {
        before.npc = npc;
        continue;
      }
      const { facing, alpha, scale } = fieldResident(npc.name);
      const figure = this.stage.place(npc, facing, { alpha, scale });
      this.drawn.set(npc.entity_id, { npc, figure, facing });
      figure.mark(questMarkKind(this.quests.view(), npc.npc_id));
    }
  }

  /** Every resident's quest mark from the quest list as it stands (FS-VHYYH R54). */
  private markQuests(): void {
    const view = this.quests.view();
    for (const { npc, figure } of this.drawn.values()) figure.mark(questMarkKind(view, npc.npc_id));
  }

  /** The nearest resident within {@link RESIDENT_REACH} of `at`; none in reach, nothing. */
  nearest(at: Point): NPCState | undefined {
    let best: NPCState | undefined;
    let bestDistance = RESIDENT_REACH;
    for (const { npc } of this.drawn.values()) {
      const d = Math.hypot(at.x - npc.position.x, at.y - npc.position.y);
      if (d <= bestDistance) {
        best = npc;
        bestDistance = d;
      }
    }
    return best;
  }

  /**
   * E on a resident: their telling from its first passage, with `dialog_open` (R15), and its quest rows,
   * by its NPC id, after its own (FS-VHYYH R55, R56).
   */
  talk(npc: NPCState): void {
    this.questTalk.talk({ name: npc.name, entityId: npc.entity_id }, npc.npc_id, telling(fieldResident(npc.name).lines));
  }

  /** A row of the card picked, by the pointer or its key (FS-TQZ5J A2 R30). */
  pick(id: string): void {
    this.card.pick(id);
  }

  /** The UI scene's close of the card: Esc's step (FS-TQZ5J R17), or a key with nothing to confirm. */
  dismiss(): void {
    this.card.dismiss();
  }

  /** The player's body this state: a health drop or a fall closes an open card (R18). */
  follow(self: ResidentListener): void {
    const dropped = this.lastHealth !== undefined && self.health < this.lastHealth;
    this.lastHealth = self.health;
    if (this.talking && (dropped || self.fallen)) this.card.close();
  }

  /**
   * Each frame: every resident idles where it stands, facing its own way; the one spoken to, while the
   * card is open, turned toward the player at `player` (R14).
   */
  frame(time: number, delta: number, player: Point | undefined): void {
    const spoken = this.card.open?.who.entityId;
    for (const [id, { npc, figure, facing }] of this.drawn) {
      const at = { x: npc.position.x, y: npc.position.y };
      const toward =
        id === spoken && player && (player.x !== at.x || player.y !== at.y)
          ? { x: player.x - at.x, y: player.y - at.y }
          : facingVector(facing);
      figure.show(at, toward, time, delta);
    }
  }

  /**
   * The one hide rule (FS-6J5F3 §C R22, FS-B0H2D R20): each resident standing where `hidden` names is
   * hidden, name plate and all; the rest shown.
   */
  hideWhere(hidden: (at: Point) => boolean): void {
    for (const { npc, figure } of this.drawn.values()) figure.setVisible(!hidden(npc.position));
  }

  /** Every resident where it stands, for a building's blackout mask (FS-9PN7X §D). */
  *standing(): Iterable<Occupant> {
    for (const { npc, figure } of this.drawn.values()) yield { parts: figure.parts, at: npc.position };
  }

  /** Everything one visit drew is let go, an open card with it, as the field's scene ends. */
  release(): void {
    this.unsubscribeQuests?.();
    this.unsubscribeQuests = undefined;
    this.card.close();
    for (const { figure } of this.drawn.values()) figure.destroy();
    this.drawn.clear();
    this.lastHealth = undefined;
  }
}

/** Screen px between a figure's head and its name plate, as the field's players' plates stand. */
const NAME_GAP = 4;

/**
 * The field scene's residents (R14): each the town's folk figure, built by the town's own builder
 * (`folkFigure.ts`): from its appearance through `folkLook` (a bespoke sheet, else the default
 * villager), playing its idle clip, or the town's placeholder villager with no sheet, a shade's body at
 * its alpha (FS-94CK3 §I R48), a child's at its scale, its name plate standing over the smaller head
 * (FS-R1SG7 §G R31; the dialogue bust is cut from the body as any resident's); under the ambient name
 * plate, never faded (`palette.markerHub`, no sigil, FS-B0H2D R21), outlined as every field marker is
 * so it reads on daylit ground. Over the plate, this player's quest mark for a resident with an NPC id
 * (FS-VHYYH R54), its outline the field's too.
 */
export function fieldResidentsOnScene(
  scene: Phaser.Scene,
  art: ArtLibrary,
  ui: () => DialogueUi,
  quests: QuestsPort,
): FieldResidentViews {
  return new FieldResidentViews(
    {
      place: (npc, facing, { alpha, scale = 1 }) => {
        // the town's own folk builder, so a resident never drifts from the town's folk
        const { anim, villager, body, name } = buildFolkFigure(scene, art, npc, facing, FIELD_MARKER_OUTLINE);
        const sprite = scene.add.container(0, 0, [body]);
        if (alpha !== undefined) sprite.setAlpha(alpha);
        if (scale !== 1) sprite.setScale(scale);
        const questMark = npc.npc_id ? scene.add.graphics().setDepth(MARKER_DEPTH.name).setVisible(false) : undefined;
        let marked: QuestMarkKind | null = null;
        let turned = facing;
        return {
          parts: [sprite],
          body: () => body,
          setVisible: (visible) => {
            sprite.setVisible(visible);
            name.setVisible(visible);
            questMark?.setVisible(visible && marked !== null);
          },
          mark: (kind) => {
            if (!questMark || kind === marked) return;
            marked = kind;
            questMark.clear();
            if (kind) paintMarkerShapes(questMark, questMarkShapes(kind, 0, 0), FIELD_QUEST_MARK_STROKE);
            questMark.setVisible(kind !== null && name.visible);
          },
          show: (at, toward, time, delta) => {
            standAt(sprite, at, 1);
            if (anim.baked) {
              anim.holdAim(toward);
              anim.show(body, anim.step(at, time, delta, false));
            } else if (villager) {
              const next = facingFrom(toward.x, toward.y, turned);
              if (next !== turned) body.setTexture(`${villager}_${nearestScreenFacing(next)}`);
              turned = next;
            }
            const foot = worldToScreen(at.x, at.y);
            name.setPosition(foot.x, foot.y - body.displayHeight * scale - NAME_GAP);
            questMark?.setPosition(name.x, name.y - name.height / 2 - QUEST_MARK_GAP);
          },
          destroy: () => {
            sprite.destroy();
            name.destroy();
            questMark?.destroy();
          },
        };
      },
    },
    ui,
    quests,
  );
}
