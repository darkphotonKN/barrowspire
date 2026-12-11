/**
 * The quests section's marks canvas (the owner's quests browser check, 2026-12-11; FS-VHYYH R54): the quest
 * mark over an NPC, an exclamation mark for a quest it gives that is available, a question mark for a quest
 * ready to turn in to it, or one in progress that sends the player to it (owner, 2026-12-11), none over the
 * giver of one in progress. Each NPC is the town's folk figure (`buildFolkFigure`,
 * the field's residents' too), stood and marked as the town and a field place theirs: in the town over the
 * sigil, or the name where there is none (`HubScene.placeMarker`); in a field over the outlined name
 * (`fieldResidentViews`). Which mark is the game's own rule (`questMarkCell`), painted by the game's own
 * routine (`paintMarkerShapes`, `questMarkShapes`).
 */

import * as Phaser from "phaser";
import { preloadArt, registerArt } from "@/render/art/phaser";
import { installRecolour } from "@/render/art/recolourNode";
import { RESIDENT_ART } from "@/render/art/sceneArt";
import type { ArtLibrary } from "@/render/art/library";
import {
  FIELD_MARKER_OUTLINE,
  FIELD_QUEST_MARK_STROKE,
  QUEST_MARK_GAP,
  SIGIL_H,
  isFunctionNPC,
  markerBase,
  paintMarkerShapes,
  questMarkShapes,
  sigilPoints,
  MARKER_DEPTH,
} from "@/render/markers";
import { MEADOWS_LOOK } from "@/render/world/fieldLook";
import { buildFolkFigure, type FolkFigure } from "@/scenes/folkFigure";
import { CANVAS_FONT, palette, toCss } from "@/utils/canvasPalette";
import { QUEST_MARK_COLUMNS, QUEST_MARK_ROWS, questMarkCell, type QuestMarkRow } from "./questCards";

/**
 * The gaps the town stands a name and its sigil by (`HubScene`: `NAME_GAP`, `SIGIL_GAP`) and a field its
 * name by (`fieldResidentViews`: `NAME_GAP`). `questMarksSheet.test.ts` holds them to the scenes'.
 */
export const NAME_GAP = 4;
export const SIGIL_GAP = 3;

/** The folk the town draws them with: the art the hub and the fields hold beyond the resident. */
const MARKS_ART = ["folk"] as const;

const LABEL_W = 230;
const CELL_W = 180;
/** Tall enough for a field's name, which stands over its sheet's whole frame (`fieldResidentViews`). */
const CELL_H = 210;
const HEAD_H = 34;
const PAD = 16;
/** Where a figure's feet stand in its cell, down from the cell's top. */
const FOOT_Y = 185;

export const QUEST_MARKS_SHEET = {
  width: PAD * 2 + LABEL_W + QUEST_MARK_COLUMNS.length * CELL_W,
  height: PAD * 2 + HEAD_H + QUEST_MARK_ROWS.length * CELL_H,
} as const;

/** One NPC drawn: its figure, its sigil, its mark, and where it stands. */
interface Drawn {
  row: QuestMarkRow;
  figure: FolkFigure;
  sprite: Phaser.GameObjects.Container;
  sigil?: Phaser.GameObjects.Graphics;
  mark: Phaser.GameObjects.Graphics;
}

export class QuestMarksScene extends Phaser.Scene {
  private art!: ArtLibrary;
  private drawn: Drawn[] = [];

  constructor() {
    super({ key: "QuestMarksScene" });
  }

  preload(): void {
    // its own game: the recolour installed before any art is queued, so the masks come with it
    installRecolour(this.game);
    preloadArt(this, [...RESIDENT_ART, ...MARKS_ART]);
  }

  create(): void {
    this.art = registerArt(this, [...RESIDENT_ART, ...MARKS_ART]);
    const label = (x: number, y: number, text: string, size: number, colour = palette.hudLabel) =>
      this.add.text(x, y, text, { fontFamily: CANVAS_FONT.body, fontSize: `${size}px`, color: toCss(colour), wordWrap: { width: LABEL_W - 16 } });
    QUEST_MARK_COLUMNS.forEach((column, c) => label(PAD + LABEL_W + c * CELL_W + 8, PAD, column.name, 12));
    QUEST_MARK_ROWS.forEach((row, r) => {
      const top = PAD + HEAD_H + r * CELL_H;
      label(PAD, top + CELL_H / 2 - 10, row.name, 12);
      QUEST_MARK_COLUMNS.forEach((column, c) => {
        const x = PAD + LABEL_W + c * CELL_W + CELL_W / 2;
        const g = this.add.graphics().setDepth(-1);
        // a field's ground is daylit (the Meadows' grass), which its names' outline is for
        if (row.world === "field") g.fillStyle(MEADOWS_LOOK.ground.tint, 0.55);
        else g.fillStyle(palette.hudPanel, 0.5);
        g.fillRect(x - CELL_W / 2 + 4, top + 4, CELL_W - 8, CELL_H - 8);
        this.drawn.push(this.npcAt(row, questMarkCell(row, column), x, top + FOOT_Y));
      });
    });
  }

  update(time: number, delta: number): void {
    for (const d of this.drawn) {
      const { anim, body } = d.figure;
      if (anim.baked) anim.show(body, anim.step({ x: d.sprite.x, y: d.sprite.y }, time, delta, false));
      this.place(d);
    }
  }

  /** The row's NPC standing with its feet at (x, y), wearing `kind`'s mark, built as its world builds it. */
  private npcAt(row: QuestMarkRow, kind: ReturnType<typeof questMarkCell>, x: number, y: number): Drawn {
    const field = row.world === "field";
    const figure = buildFolkFigure(this, this.art, row.npc, "se", field ? FIELD_MARKER_OUTLINE : undefined);
    const sprite = this.add.container(x, y, [figure.body]);
    const sigil = !field && isFunctionNPC(row.npc) ? paintMarkerShapes(this.add.graphics(), [sigilPoints(0, 0)]).setDepth(MARKER_DEPTH.name) : undefined;
    const mark = this.add.graphics().setDepth(MARKER_DEPTH.name);
    if (kind) paintMarkerShapes(mark, questMarkShapes(kind, 0, 0), field ? FIELD_QUEST_MARK_STROKE : undefined);
    const d = { row, figure, sprite, sigil, mark };
    this.place(d);
    return d;
  }

  /** Its name, sigil and mark over its head, as its world places them. */
  private place({ row, figure, sprite, sigil, mark }: Drawn): void {
    const { anim, body, name } = figure;
    if (row.world === "field") {
      name.setPosition(sprite.x, sprite.y - body.displayHeight - NAME_GAP);
      mark.setPosition(name.x, name.y - name.height / 2 - QUEST_MARK_GAP);
      return;
    }
    const base = markerBase({ y: sprite.y + body.y, displayOriginY: body.displayOriginY, scaleY: body.scaleY }, anim.crown, false, anim.artScale);
    name.setPosition(sprite.x + body.x, (base ?? sprite.y) - NAME_GAP);
    sigil?.setPosition(name.x, name.y - name.height / 2 - SIGIL_GAP);
    const under = name.y - name.height / 2 - (sigil ? SIGIL_GAP + SIGIL_H : 0);
    mark.setPosition(name.x, under - QUEST_MARK_GAP);
  }
}

/** The canvas's own game on `parent`, at `zoom`. `unmount` ends it. */
export function mountQuestMarks(parent: HTMLElement, background: string, zoom: number): { unmount(): void } {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: QUEST_MARKS_SHEET.width,
    height: QUEST_MARKS_SHEET.height,
    zoom,
    backgroundColor: background,
    render: { roundPixels: true, antialias: true, pixelArt: false },
    scene: [new QuestMarksScene()],
  });
  return { unmount: () => game.destroy(true) };
}
