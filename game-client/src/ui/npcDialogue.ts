/**
 * The card a hub NPC speaks through: a compact carved panel at the lower right, sized to what is
 * said, never a box floating in the middle of the world. A medallion bust and the speaker's name
 * head it, the line follows, and the answers are rows below it, top to bottom.
 *
 * Game palette, not the menus' Bone & Soot: it is a panel in the world (design-guideline "UI
 * Chrome"), so dark vellum on carved stone with a brass rule. Each answer is the shared menu row
 * (`menuOption`), so its colour, its key on the label, its dimming and its camera-fixed hit area
 * are the same as every other canvas menu's.
 */

import type Phaser from "phaser";
import { anchorAt, crispen } from "@/render/viewport";
import { CANVAS_FONT, palette, toCss } from "@/utils/canvasPalette";
import { BARROW_HEX } from "@/utils/theme";
import { maskedBust, type Portrait } from "./bustPortrait";
import { carvedPanel } from "./carvedPanel";
import { INVENTORY_TAB_GAP } from "./gearOverlayLayout";
import { MENU_DEPTH, menuOption, type MenuFeedback, type MenuOption, type MenuTones } from "./menuPanel";

/** One answer: its label already carries its key, e.g. "Challenge the Spire Alone  [1]". */
export interface DialogueCardRow {
  id: string;
  label: string;
  colour: number;
  onPick: () => void;
  /** Whether it can be picked now, read live; omitted means always. An inert row never can. */
  enabled?: () => boolean;
  /**
   * A row that only tells, never picked (the notice board's done row, FS-S7HGK R22): drawn dim, no hover,
   * and a press on it is not told refused. `inert` alone is enough; any `enabled` it is given is ignored.
   */
  inert?: boolean;
}

/** A tab between the card's line and its rows (the notice board's Daily and Weekly, FS-S7HGK §Change X22). */
export interface DialogueCardTab {
  id: string;
  label: string;
  /** The board's mark beside the word: "?" or "!". */
  mark?: "?" | "!";
  /** The tab whose rows are shown: bright and underlined; the other faint, as the bag's tabs (FS-JSMBB R15). */
  chosen: boolean;
  onPick: () => void;
}

export interface DialogueCardSpec {
  name: string;
  /** A few words of who they are, under the name. Residents have none. */
  role?: string;
  line: string;
  rows: DialogueCardRow[];
  /** Tabs between the line and the rows; most cards have none. */
  tabs?: DialogueCardTab[];
  /** The frame to cut the medallion bust from: whatever the speaker is showing. */
  portrait?: Portrait;
  tones: Pick<MenuTones, "panel" | "text" | "dim">;
  /** Told a hover on a row that can be picked, and a press on a dimmed one (FS-WDM0X § Change M5, M10). */
  feedback?: MenuFeedback;
}

/** The scene slice the card draws with; the portrait needs the textures and an unlisted mask. */
type CardStage = Pick<Phaser.Scene, "add"> & Partial<Pick<Phaser.Scene, "make" | "textures">>;

export interface DialogueCard {
  /** Camera-fixed, in the popup band; destroying it takes the rows' hit areas and the mask too. */
  container: Phaser.GameObjects.Container;
  /** Redraws each row's colour when whether it can be picked changes under the open card. */
  retone(): void;
  /** The logical view changed: the card, its hit areas and its mask, back to the corner (FS-ZAJMH R13). */
  relayout(): void;
}

const hex = BARROW_HEX;
const MARGIN = 20;
const WIDTH = 372;
const PAD = 22;
const HEAD_H = 76;
const ROW_H = 38;
const MEDALLION_R = 27;
/** The tabs' band between the line and the rows, when the card has tabs (FS-S7HGK §Change X22). */
const TAB_BAND = 26;
/** The active tab's underline: its gap under the word, as the bag's (FS-JSMBB R15). */
const TAB_UNDERLINE_GAP = 2;
/** A tab's mark: its gap after the word. */
const TAB_MARK_GAP = 4;
/** Draws the card and its rows; the caller keeps the container and closes it by destroying it. */
export function showDialogueCard(scene: CardStage, spec: DialogueCardSpec): DialogueCard {
  const line = scene.add.text(0, 0, spec.line, {
    fontFamily: CANVAS_FONT.body,
    fontSize: "15px",
    color: toCss(hex.vellum),
    lineSpacing: 5,
    wordWrap: { width: WIDTH - PAD * 2, useAdvancedWrap: true },
  });
  const tabBand = spec.tabs?.length ? TAB_BAND : 0;
  const h = HEAD_H + 16 + line.height + 18 + tabBand + spec.rows.length * ROW_H + 14;
  // anchored by its bottom-right corner (FS-ZAJMH R12)
  const corner = () => anchorAt({ anchor: "bottom-right", dx: -MARGIN - WIDTH, dy: -MARGIN - h });
  const { x, y } = corner();

  const panel = scene.add.graphics();
  carvedPanel(panel, x, y, WIDTH, h);
  // A darker head band, like a page's running head.
  panel.fillStyle(hex.pitch, 0.55);
  panel.fillRect(x + 5, y + 5, WIDTH - 10, HEAD_H - 5);
  panel.lineStyle(1, hex.brass, 0.45);
  panel.lineBetween(x + 5, y + HEAD_H + 0.5, x + WIDTH - 5, y + HEAD_H + 0.5);
  const parts: Phaser.GameObjects.GameObject[] = [panel];

  // The medallion: a round bust in a brass ring.
  const r = MEDALLION_R;
  const mx = x + PAD + r;
  const my = y + 5 + (HEAD_H - 5) / 2;
  const disc = scene.add.graphics();
  disc.fillStyle(hex.charcoal, 1);
  disc.fillCircle(mx, my, r);
  parts.push(disc);
  const figure = spec.portrait && maskedBust(scene, spec.portrait, mx, my, r);
  const mask = figure ? figure.mask : undefined;
  if (figure && figure.mask) parts.push(figure.image);
  const ring = scene.add.graphics();
  ring.lineStyle(2, hex.brass, 0.9);
  ring.strokeCircle(mx, my, r);
  ring.lineStyle(1, hex.brassBright, 0.5);
  ring.strokeCircle(mx, my, r + 3);
  parts.push(ring);

  const nx = mx + r + 16;
  parts.push(
    scene.add
      .text(nx, my - (spec.role ? 10 : 0), spec.name.toUpperCase(), {
        fontFamily: CANVAS_FONT.body,
        fontSize: "16px",
        color: toCss(hex.brassBright),
        letterSpacing: 3,
      })
      .setOrigin(0, 0.5),
  );
  if (spec.role) {
    parts.push(
      scene.add
        .text(nx, my + 12, spec.role, {
          fontFamily: CANVAS_FONT.body,
          fontSize: "13px",
          fontStyle: "italic",
          color: toCss(hex.vellumDark),
        })
        .setOrigin(0, 0.5),
    );
  }

  line.setPosition(x + PAD, y + HEAD_H + 16);
  parts.push(line);

  // The tabs, if any, under the line; the rows below them.
  const tabs = spec.tabs?.length ? drawTabs(scene, spec.tabs, x + PAD, y + HEAD_H + 16 + line.height + 12) : undefined;
  if (tabs) parts.push(...tabs.parts);

  // The rows, top to bottom in the order given, a brass hairline above each.
  const top = y + HEAD_H + 16 + line.height + 18 + tabBand;
  const rules = scene.add.graphics();
  rules.lineStyle(1, hex.brass, 0.18);
  spec.rows.forEach((_, i) => rules.lineBetween(x + PAD, top + i * ROW_H + 0.5, x + WIDTH - PAD, top + i * ROW_H + 0.5));
  parts.push(rules);
  // The card sits at the screen's origin, so a row's place in it is its place on the screen.
  const options: MenuOption[] = spec.rows.map((row, i) =>
    menuOption(scene, {
      x: x + WIDTH / 2,
      y: top + i * ROW_H + ROW_H / 2,
      label: row.label,
      colour: row.colour,
      onPick: row.onPick,
      name: `choice-${row.id}`,
      origin: { x: 0, y: 0 },
      enabled: row.inert ? () => false : row.enabled,
      hit: { width: WIDTH - 12, height: ROW_H },
      tones: spec.tones,
      feedback: row.inert ? undefined : spec.feedback,
    }),
  );
  parts.push(...options);

  const container = scene.add.container(0, 0, parts).setScrollFactor(0).setDepth(MENU_DEPTH);
  // the mask lives outside the container, so it goes down with it by hand
  container.once("destroy", () => mask?.destroy());
  // built in screen coordinates with the card at the origin, so a move is one offset for all
  const relayout = () => {
    const at = corner();
    const offset = { x: at.x - x, y: at.y - y };
    container.setPosition(offset.x, offset.y);
    options.forEach((o) => o.place(offset));
    tabs?.place(offset);
    mask?.setPosition(offset.x, offset.y);
    crispen([container]);
  };
  return { container, retone: () => options.forEach((o) => o.retone()), relayout };
}

/**
 * The card's tabs (FS-S7HGK §Change X22, owner 2026-12-12), drawn as the bag's Bag | Quest tabs (FS-JSMBB
 * R15): each word in the panel header's type, `INVENTORY_TAB_GAP` apart from `left`, the one shown in the
 * bright frame ink and underlined in it, the other faint; a tab's mark ("?" or "!") after its word in the
 * quest mark's amber. Each tab has its own camera-fixed hit over its word and mark, as a row's is
 * (`menuOption`): a press picks it. `place` moves the hits with the card.
 */
function drawTabs(
  scene: CardStage,
  tabs: readonly DialogueCardTab[],
  left: number,
  bandTop: number,
): { parts: Phaser.GameObjects.GameObject[]; place: (offset: { x: number; y: number }) => void } {
  const parts: Phaser.GameObjects.GameObject[] = [];
  const hits: { hit: Phaser.GameObjects.Rectangle; at: { x: number; y: number } }[] = [];
  const ink = scene.add.graphics();
  parts.push(ink);
  const wordY = bandTop + 4;
  let at = left;
  for (const tab of tabs) {
    const word = scene.add.text(at, wordY, tab.label, {
      fontFamily: CANVAS_FONT.body,
      fontSize: "12px",
      color: toCss(tab.chosen ? palette.frameBright : palette.hudFaint),
      letterSpacing: 3,
    });
    parts.push(word);
    let w = word.width;
    if (tab.mark) {
      const mark = scene.add.text(at + w + TAB_MARK_GAP, wordY, tab.mark, {
        fontFamily: CANVAS_FONT.body,
        fontSize: "12px",
        fontStyle: "bold",
        color: toCss(palette.markerFunction),
      });
      parts.push(mark);
      w += TAB_MARK_GAP + mark.width;
    }
    if (tab.chosen) {
      const under = Math.round(wordY + word.height + TAB_UNDERLINE_GAP);
      ink.lineStyle(1, palette.frameBright, 0.9);
      ink.lineBetween(at, under, at + word.width, under);
    }
    const centre = { x: at + w / 2, y: bandTop + TAB_BAND / 2 };
    const hit = scene.add
      .rectangle(centre.x, centre.y, w + 8, TAB_BAND, palette.frameBright, 0)
      .setScrollFactor(0)
      .setDepth(MENU_DEPTH + 1)
      .setInteractive()
      .setName(`tab-${tab.id}`);
    hit.on("pointerup", () => tab.onPick());
    hits.push({ hit, at: centre });
    at += w + INVENTORY_TAB_GAP;
  }
  // the hits live outside the card's container, as a row's do, so they go down with the ink by hand
  ink.once("destroy", () => hits.forEach(({ hit }) => hit.destroy()));
  return { parts, place: (offset) => hits.forEach(({ hit, at: c }) => hit.setPosition(offset.x + c.x, offset.y + c.y)) };
}
