/**
 * The quest log's window (FS-VHYYH §G R48–R51): a window on the UI scene (ADR-0084; ADR-0086 rules 1.1,
 * 1.2), drawn from `questLogModel`'s view into `questLogLayout`'s frame. Every window's frame and title
 * (`drawPanelFrame`, `drawPanelTitle`), then two panes with a rule between them (owner, 2026-12-11).
 *
 * The list, on the left: held / cap under the title band, then one row per held quest, its name alone,
 * with a short mark at its right for a quest ready to turn in (the safe tone of a met objective) or paying
 * out. The chosen quest's row is lit as the letter panel's chosen letter is; a row under the pointer is lit
 * faintly. A press on a row chooses it, through the slot. Titles that do not fit fall onto further pages,
 * turned at the list's foot (the cap is 20, R21). With no quest held, the empty log's words stand in it.
 *
 * The pane, on the right: the chosen quest alone, as the log showed each quest before: its name; a board
 * quest's "Posted by" line under it (FS-S7HGK R21); its ready
 * mark naming its turn-in NPC, or its paying-out line (R49); its description and its notes under it, an
 * objective note for each objective met (owner, 2026-12-11); each objective's label and
 * `n / count`, a met one in the safe tone, and under a collecting objective not yet met its source line in
 * smaller type (FS-JSMBB R27); its quest rewards; its Track control, a box ticked while the quest
 * is in the quest tracker, held with a hint while three others are; and at the foot of its words the Abandon
 * control while it may be abandoned (R50), or, once pressed, its confirm: the question and [Abandon] [Keep].
 * Its words stand in one Layer masked once by the pane (ADR-0057 §Masks, as the chat's lines), so a quest
 * longer than the pane is clipped there and the wheel over the pane scrolls it, kept to its ends, a slim
 * scroll mark down its right edge while there is more (the letter body's track and thumb). The scroll goes
 * back to the top as another quest is chosen, and holds while the store redraws the same one. A refused
 * abandon's words stand in the foot under the pane.
 *
 * It stands in the windows' band at 1400 (ADR-0086 Decision 4): over the class book (1300), the controls
 * panel (1200) and the party panel (1110), under the settlement record (1600) and the letter panel (1800),
 * with its own interactive ground over its rect (`uiGround`), so a press, a hover or the wheel on it never
 * reaches the world or a piece under it. Its pointer is handed in by the UI scene in logical units
 * (`uiSceneQuests.ts`), hit-tested by hand; what a press does is the slot's, through its wiring. It is
 * built again whenever what it shows changes (`questLogKey`), as the passive tree is; the wheel only moves
 * what is built. Every colour is a palette token (ADR-0013, ADR-0025).
 */

import type Phaser from "phaser";
import { fillMaskArea, maskInView, viewport } from "@/render/viewport";
import { CANVAS_FONT, palette, toCss } from "@/utils/canvasPalette";
import type { Rect } from "./hudCornerLayout";
import { bodyScrollThumb } from "./letterPanelLayout";
import { drawPanelFrame, drawPanelTitle, lightClose, type FrameRect } from "./panelFrame";
import { ABANDON, ABANDON_ASK, KEEP, QUEST_LOG_TITLE, TRACK, listPage, questLogKey, type QuestEntryView, type QuestLogView } from "./questLogModel";
import { DETAIL_STEP, detailScroll, detailWrap, questLogFrame, type QuestLogFrame } from "./questLogLayout";
import { fitTextWidth } from "./fitText";
import { uiGround } from "./uiGround";
import type { QuestLogPiece, QuestLogWiring } from "./uiSceneQuests";

/** The window's depths (ADR-0086 Decision 4): its ground and frame, then its words and controls over them. */
export const QUEST_LOG_DEPTH = 1400;
const CONTENT_DEPTH = QUEST_LOG_DEPTH + 1;

/** The Abandon control, and the confirm's two answers. */
const CONTROL = { width: 64, height: 20 };
const ANSWER = { width: 64, height: 22 };
/** The Track control's box, and the gap to its word. */
const TICK = 12;
const TICK_GAP = 6;
/** Between the lines of the chosen quest, and before its objectives and its controls. */
const LINE_GAP = 4;
const PART_GAP = 8;
/** A row's title inset, and the gap kept between the title and its mark. */
const ROW_INSET = 8;
const MARK_GAP = 8;
/** The rows' corner, as the letter list's wells. */
const ROW_RADIUS = 3;

type Text = Phaser.GameObjects.Text;
type Kind = "row" | "track" | "abandon" | "yes" | "no" | "previous" | "next";

/** A press target: what pressing it does, where it stands, and its label, lit under the pointer. */
interface Hit {
  kind: Kind;
  box: Rect;
  /** A control's label; a row has none, it is lit by its ground. */
  label?: Text;
  questId?: string;
}

/** A control in the pane: its box at the pane's top scroll, moved as the pane scrolls. */
interface PaneControl {
  kind: Kind;
  box: Rect;
  label: Text;
  questId: string;
}

/** The pane as built: its words and controls at their unscrolled places, the content's height, and its mask. */
interface Pane {
  rect: Rect;
  content: number;
  /** Each object in the pane with the y it stands at unscrolled (a Graphics at 0: it draws in place). */
  placed: { object: { setY(y: number): unknown }; y: number }[];
  controls: PaneControl[];
  bar: Phaser.GameObjects.Graphics;
  shape: Phaser.GameObjects.Graphics;
  /** The render scale the shape was last drawn on. */
  scale: number;
}

interface TextLook {
  px: number;
  ink: number;
  italic?: boolean;
  bold?: boolean;
  wrap?: number;
}

type Write = (x: number, y: number, s: string, look: TextLook, origin?: [number, number]) => Text;

export class QuestLogPanel implements QuestLogPiece {
  private shown = false;
  private view?: QuestLogView;
  private drawnKey = "";
  /** The list's page shown, kept across redraws and held to the pages there are. */
  private page = 0;
  /** Px the pane is scrolled down; kept across redraws of the same quest. */
  private scroll = 0;
  /** The quest the pane last showed; undefined until it is first built after opening. */
  private shownSelected: string | null | undefined;
  private pointer = { x: -1, y: -1 };
  /** Where it stands, as last built. */
  private frame?: QuestLogFrame;
  private parts: Phaser.GameObjects.GameObject[] = [];
  private ground?: { destroy(): void };
  private closeMark?: { box: FrameRect; glyph: Text; lit: boolean };
  /** The list's and the foot's targets; the pane's are its own, moved as it scrolls. */
  private hits: Hit[] = [];
  private pane?: Pane;
  /** The faint ground of the row under the pointer. */
  private rowLight?: Phaser.GameObjects.Graphics;
  /** The target under the pointer, so a control's hover sounds once as the pointer comes onto it. */
  private lit?: Hit;
  private unwatchScale?: () => void;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly wiring: QuestLogWiring,
  ) {}

  isOpen(): boolean {
    return this.shown;
  }

  open(): void {
    if (this.shown) return;
    this.shown = true;
    this.shownSelected = undefined;
    this.build();
  }

  close(): void {
    if (!this.shown) return;
    this.shown = false;
    this.teardown();
  }

  show(view: QuestLogView): void {
    this.view = view;
    if (this.shown && questLogKey(view) !== this.drawnKey) this.rebuild();
  }

  pointerMove(x: number, y: number): void {
    this.pointer = { x, y };
    this.updateHover();
  }

  /** A press: the × closes it, a row or a control does its part, and every press on the panel is the log's. */
  pointerDown(x: number, y: number): boolean {
    if (!this.shown || !this.frame) return false;
    if (this.closeMark && inside(this.closeMark.box, x, y)) {
      this.wiring.dismiss();
      return true;
    }
    if (!inside(this.frame.panel, x, y)) return false;
    const hit = this.hitAt(x, y);
    if (!hit) return true;
    if (hit.kind === "row" && hit.questId) this.wiring.select(hit.questId);
    else if (hit.kind === "track" && hit.questId) this.wiring.track(hit.questId);
    else if (hit.kind === "abandon" && hit.questId) this.wiring.ask(hit.questId);
    else if (hit.kind === "yes") this.wiring.answer(true);
    else if (hit.kind === "no") this.wiring.answer(false);
    else if (hit.kind === "previous" || hit.kind === "next") this.turn(hit.kind === "next" ? 1 : -1);
    return true;
  }

  /** The wheel: over the pane it scrolls the chosen quest; anywhere on the panel it is the log's. */
  pointerWheel(x: number, y: number, dy: number): boolean {
    if (!this.shown || !this.frame || !inside(this.frame.panel, x, y)) return false;
    if (dy && this.pane && inside(this.pane.rect, x, y)) {
      this.scrollTo(this.scroll + Math.sign(dy) * DETAIL_STEP);
      this.updateHover();
    }
    return true;
  }

  owns(object: unknown): boolean {
    return !!this.ground && object === this.ground;
  }

  relayout(): void {
    if (this.shown) this.rebuild();
  }

  destroy(): void {
    this.shown = false;
    this.teardown();
  }

  private turn(by: number): void {
    this.page += by;
    this.wiring.paged();
    this.rebuild();
  }

  private rebuild(): void {
    this.teardown();
    this.build();
  }

  private build(): void {
    const view = this.view;
    if (!view) return;
    this.drawnKey = questLogKey(view);
    // the controls' labels join these as they are made
    this.parts = [];
    const frame = questLogFrame(viewport);
    this.frame = frame;
    const { panel, rule } = frame;
    this.ground = uiGround(this.scene, QUEST_LOG_DEPTH)(panel);
    const chromeGraphics = this.scene.add.graphics();
    const { close, glyph } = drawPanelFrame(this.scene, chromeGraphics, panel);
    this.closeMark = { box: close, glyph, lit: false };
    // the rule between the list and the pane
    chromeGraphics.lineStyle(1, palette.frame, 0.35);
    chromeGraphics.lineBetween(rule.x + 0.5, rule.top, rule.x + 0.5, rule.bottom);
    const chrome = this.scene.add.container(0, 0, [chromeGraphics, drawPanelTitle(this.scene, panel, QUEST_LOG_TITLE), glyph]);
    chrome.setDepth(QUEST_LOG_DEPTH).setScrollFactor(0);

    const g = this.scene.add.graphics();
    this.rowLight = this.scene.add.graphics();
    const words: Text[] = [];
    const text: Write = (x, y, s, look, origin = [0, 0]) => {
      const t = this.scene.add.text(x, y, s, textStyle(look)).setOrigin(...origin);
      words.push(t);
      return t;
    };
    if (view.held) text(frame.held.x, frame.held.y, view.held, { px: 11, ink: palette.hudLabel }, [1, 0.5]);
    this.hits = [];
    if (view.empty)
      text(frame.list.x + frame.list.width / 2, frame.list.y + 40, view.empty, { px: 13, ink: palette.hudLabel, italic: true, wrap: frame.list.width }, [0.5, 0.5]);

    // the chosen quest changed (or the log just opened): its page shown, its pane at the top
    const chosen = view.selected !== this.shownSelected;
    const at = listPage(view.entries.length, frame.rows.length, this.page, chosen ? view.entries.findIndex((e) => e.id === view.selected) : undefined);
    this.page = at.page;
    if (chosen) {
      this.scroll = 0;
      this.shownSelected = view.selected;
    }
    for (let i = 0; i < at.count; i++) this.buildRow(g, frame.rows[i], view.entries[at.first + i], view.selected, text);
    this.buildFoot(frame, view, at.pages, g, text);

    const content = this.scene.add.container(0, 0, [g, this.rowLight, ...words]);
    content.setDepth(CONTENT_DEPTH).setScrollFactor(0);
    this.parts.push(chrome, content);

    const entry = view.entries.find((e) => e.id === view.selected);
    if (entry) this.pane = this.buildPane(frame, entry, view);
    this.scrollTo(this.scroll);
    this.lit = undefined;
    this.updateHover();
  }

  /** One title's row: lit while it is the chosen quest, its mark at its right, a press on it choosing it. */
  private buildRow(g: Phaser.GameObjects.Graphics, row: Rect, entry: QuestEntryView, selected: string | null, text: Write): void {
    const chosen = entry.id === selected;
    if (chosen) {
      g.fillStyle(palette.hudPanelDeep, 0.75);
      g.fillRoundedRect(row.x, row.y + 1, row.width, row.height - 2, ROW_RADIUS);
      g.lineStyle(1, palette.frame, 0.45);
      g.strokeRoundedRect(row.x + 0.5, row.y + 1.5, row.width - 1, row.height - 3, ROW_RADIUS);
    }
    const mid = row.y + row.height / 2;
    let room = row.width - 2 * ROW_INSET;
    if (entry.mark) {
      const ready = entry.state === "ready_to_turn_in";
      const mark = text(row.x + row.width - ROW_INSET, mid, entry.mark, { px: 11, ink: ready ? palette.safe : palette.hudLabel, italic: !ready }, [1, 0.5]);
      room -= mark.width + MARK_GAP;
    }
    const name = text(row.x + ROW_INSET, mid, entry.name, { px: 13, ink: chosen ? palette.hudText : palette.hudLabel }, [0, 0.5]);
    fitTextWidth(name, entry.name, room);
    this.hits.push({ kind: "row", box: row, questId: entry.id });
  }

  /**
   * The chosen quest's words and controls, in one Layer masked by the pane (R49, R50): its name, a board
   * quest's "Posted by" line (FS-S7HGK R21) and its time left (§Change X20), its ready
   * mark or paying-out line, its description, its objectives, its rewards, and the Abandon or its confirm.
   */
  private buildPane(frame: QuestLogFrame, entry: QuestEntryView, view: QuestLogView): Pane {
    const rect = frame.detail;
    const wrap = detailWrap(rect);
    const right = rect.x + wrap;
    const shape = this.scene.make.graphics({}, false).setScrollFactor(0);
    const layer = Object.assign(this.scene.add.layer(), { scrollFactorX: 0, scrollFactorY: 0 }).setDepth(CONTENT_DEPTH);
    maskInView(layer, shape, this.scene.cameras.main);
    const boxes = this.scene.add.graphics().setScrollFactor(0);
    layer.add(boxes);
    const placed: Pane["placed"] = [{ object: boxes, y: 0 }];
    const controls: PaneControl[] = [];
    let y = rect.y;
    const line = (s: string, look: TextLook, x = rect.x, origin: [number, number] = [0, 0]) => {
      const t = this.scene.add.text(x, y, s, textStyle(look)).setOrigin(...origin).setScrollFactor(0);
      layer.add(t);
      placed.push({ object: t, y });
      return t;
    };
    const control = (kind: Kind, box: Rect, words: string) => {
      const label = this.scene.add
        .text(box.x + box.width / 2, box.y + box.height / 2, words, textStyle({ px: 11, ink: palette.interactable }))
        .setOrigin(0.5)
        .setScrollFactor(0);
      layer.add(label);
      placed.push({ object: label, y: box.y + box.height / 2 });
      drawControl(boxes, box, kind);
      controls.push({ kind, box, label, questId: entry.id });
    };

    y += line(entry.name, { px: 16, ink: palette.hudText, bold: true, wrap }).height + LINE_GAP;
    // who pinned a board quest's notice, right under its name (FS-S7HGK R21)
    if (entry.postedBy) y += line(entry.postedBy, { px: 12, ink: palette.hudLabel, italic: true, wrap }).height + LINE_GAP;
    // a board quest's time left, after its Posted by line (FS-S7HGK §Change X20)
    // red in its last 30 minutes (owner, 2026-12-12)
    if (entry.timeLeft)
      y += line(entry.timeLeft, { px: 12, ink: entry.timeLeftUrgent ? palette.timeLeftUrgent : palette.hudLabel, wrap }).height + LINE_GAP;
    if (entry.status) {
      const ready = entry.state === "ready_to_turn_in";
      y += line(entry.status, { px: 12, ink: ready ? palette.interactable : palette.hudLabel, italic: !ready, wrap }).height + LINE_GAP;
    }
    y += line(entry.description, { px: 12, ink: palette.hudLabel, italic: true, wrap }).height + PART_GAP;
    // the quest's notes: each objective met, in the description's words, as it is met (owner, 2026-12-11)
    for (const note of entry.notes) y += line(note, { px: 12, ink: palette.hudLabel, italic: true, wrap }).height + PART_GAP;
    for (const objective of entry.objectives) {
      const progress = line(objective.progress, { px: 12, ink: objective.met ? palette.safe : palette.frameBright }, right, [1, 0]);
      const label = line(objective.label, { px: 12, ink: palette.hudText, wrap: wrap - progress.width - 12 });
      y += Math.max(label.height, progress.height) + LINE_GAP;
      // where a collecting objective's item comes from, in smaller type, until it is met (FS-JSMBB R27)
      if (objective.source) y += line(objective.source, { px: 11, ink: palette.hudLabel, italic: true, wrap }).height + LINE_GAP;
    }
    if (entry.rewards) y += LINE_GAP + line(entry.rewards, { px: 11, ink: palette.frame, wrap }).height + LINE_GAP;
    y += PART_GAP + this.trackRow(entry, view, rect.x, y, wrap, boxes, layer, placed, controls) + LINE_GAP;
    if (view.asking === entry.id) {
      y += PART_GAP;
      const ask = line(ABANDON_ASK, { px: 11, ink: palette.hudText, wrap: wrap - 2 * ANSWER.width - 16 });
      const no = { x: right - ANSWER.width, y, width: ANSWER.width, height: ANSWER.height };
      control("yes", { ...no, x: no.x - ANSWER.width - 8 }, ABANDON);
      control("no", no, KEEP);
      y += Math.max(ask.height, ANSWER.height) + LINE_GAP;
    } else if (entry.abandonable) {
      y += PART_GAP;
      control("abandon", { x: right - CONTROL.width, y, width: CONTROL.width, height: CONTROL.height }, ABANDON);
      y += CONTROL.height + LINE_GAP;
    }
    // over the Layer, unmasked: the scroll mark down the pane's right edge
    const bar = this.scene.add.graphics().setScrollFactor(0).setDepth(CONTENT_DEPTH);
    this.parts.push(layer, bar);
    const pane: Pane = { rect, content: y - LINE_GAP - rect.y, placed, controls, bar, shape, scale: 0 };
    this.shapeMask(pane);
    this.unwatchScale = viewport.onChange((now) => {
      if (this.pane && now.renderScale !== this.pane.scale) this.shapeMask(this.pane);
    });
    return pane;
  }

  /**
   * The Track control (owner 2026-12-11): a box, ticked while the quest is in the quest tracker, and its
   * word; held, faint and with its hint, for an untracked quest while three are tracked. Its height.
   */
  private trackRow(
    entry: QuestEntryView,
    view: QuestLogView,
    x: number,
    y: number,
    wrap: number,
    boxes: Phaser.GameObjects.Graphics,
    layer: Phaser.GameObjects.Layer,
    placed: Pane["placed"],
    controls: PaneControl[],
  ): number {
    const held = !entry.tracked && view.trackFull !== null;
    const mid = y + TICK / 2 + 2;
    const word = this.scene.add
      .text(x + TICK + TICK_GAP, mid, TRACK, textStyle({ px: 12, ink: held ? palette.hudFaint : palette.interactable }))
      .setOrigin(0, 0.5)
      .setScrollFactor(0);
    layer.add(word);
    placed.push({ object: word, y: mid });
    boxes.lineStyle(1, held ? palette.hudFaint : palette.frame, held ? 0.6 : 0.9);
    boxes.strokeRect(x + 0.5, mid - TICK / 2 + 0.5, TICK - 1, TICK - 1);
    if (entry.tracked) {
      boxes.lineStyle(2, palette.interactable, 1);
      boxes.lineBetween(x + 3, mid, x + 5.5, mid + 3);
      boxes.lineBetween(x + 5.5, mid + 3, x + 9.5, mid - 3.5);
    }
    const reach = TICK + TICK_GAP + word.width;
    let height = TICK + 4;
    if (held && view.trackFull) {
      const hint = this.scene.add
        .text(x + reach + 10, mid, view.trackFull, textStyle({ px: 11, ink: palette.hudFaint, italic: true, wrap: wrap - reach - 10 }))
        .setOrigin(0, 0.5)
        .setScrollFactor(0);
      layer.add(hint);
      placed.push({ object: hint, y: mid });
      height = Math.max(height, hint.height);
    } else controls.push({ kind: "track", box: { x, y, width: reach, height: TICK + 4 }, label: word, questId: entry.id });
    return height;
  }

  /** Fills the pane's shape on the backing px grid of the render scale now (`fillMaskArea`). */
  private shapeMask(pane: Pane): void {
    pane.scale = viewport.renderScale;
    pane.shape.clear();
    // a mask's colour is never drawn, only its alpha; any token keeps the fence's literal ban
    fillMaskArea(pane.shape, pane.rect, palette.hudText, pane.scale);
  }

  /** The pane's words and controls `offset` px up, kept to its ends, and its scroll mark with them. */
  private scrollTo(offset: number): void {
    const pane = this.pane;
    if (!pane || !this.frame) {
      this.scroll = 0;
      return;
    }
    this.scroll = detailScroll(offset, pane.content, pane.rect.height);
    for (const { object, y } of pane.placed) object.setY(y - this.scroll);
    const { track } = this.frame;
    const g = pane.bar;
    g.clear();
    const thumb = bodyScrollThumb(track, pane.content, this.scroll, pane.rect.height);
    if (!thumb) return;
    g.fillStyle(palette.frame, 0.18);
    g.fillRoundedRect(track.x, track.y, track.width, track.height, 2);
    g.fillStyle(palette.frame, 0.75);
    g.fillRoundedRect(thumb.x, thumb.y, thumb.width, thumb.height, 2);
  }

  /** A control's label, centred on its box: amber, lit under the pointer; taken down with the panel. */
  private controlLabel(box: Rect, words: string): Text {
    const label = this.scene.add
      .text(box.x + box.width / 2, box.y + box.height / 2, words, textStyle({ px: 11, ink: palette.interactable }))
      .setOrigin(0.5)
      .setDepth(CONTENT_DEPTH + 1)
      .setScrollFactor(0);
    this.parts.push(label);
    return label;
  }

  /** The foot: a refused abandon's words under the pane; the list's page turn while there is more than one page. */
  private buildFoot(frame: QuestLogFrame, view: QuestLogView, pages: number, g: Phaser.GameObjects.Graphics, text: Write): void {
    if (view.refusal) text(frame.foot.x, frame.foot.y, view.refusal, { px: 11, ink: palette.hudLabel, wrap: frame.foot.width }, [0, 0.5]);
    if (pages < 2) return;
    text(frame.page.x, frame.page.y, `${this.page + 1} / ${pages}`, { px: 11, ink: palette.hudLabel }, [0.5, 0.5]);
    const turns: [Kind, Rect, string, boolean][] = [
      ["previous", frame.previous, "‹", this.page > 0],
      ["next", frame.next, "›", this.page < pages - 1],
    ];
    for (const [kind, box, mark, live] of turns) {
      if (!live) continue;
      drawControl(g, box, kind);
      this.hits.push({ kind, box, label: this.controlLabel(box, mark) });
    }
  }

  /** The target at a point: a row or the page turn, or a pane control in view inside the pane. */
  private hitAt(x: number, y: number): Hit | undefined {
    const hit = this.hits.find((h) => inside(h.box, x, y));
    if (hit) return hit;
    const pane = this.pane;
    if (!pane || !inside(pane.rect, x, y)) return undefined;
    return pane.controls.find((c) => inside({ ...c.box, y: c.box.y - this.scroll }, x, y));
  }

  /**
   * The × and the target under the pointer lit: a control's label brightens and its hover sounds as the
   * pointer comes onto it; a row's ground is lit faintly, silently.
   */
  private updateHover(): void {
    if (!this.shown) return;
    const { x, y } = this.pointer;
    const mark = this.closeMark;
    if (mark) {
      const lit = inside(mark.box, x, y);
      if (lit !== mark.lit) lightClose(mark.glyph, (mark.lit = lit));
    }
    const hit = this.hitAt(x, y);
    if (hit === this.lit) return;
    this.lit?.label?.setColor(toCss(palette.interactable));
    this.rowLight?.clear();
    this.lit = hit;
    if (!hit) return;
    if (hit.kind === "row") {
      if (hit.questId === this.view?.selected) return;
      this.rowLight?.fillStyle(palette.hudPanelDeep, 0.4);
      this.rowLight?.fillRoundedRect(hit.box.x, hit.box.y + 1, hit.box.width, hit.box.height - 2, ROW_RADIUS);
      return;
    }
    hit.label?.setColor(toCss(palette.interactableBright));
    this.wiring.hovered();
  }

  private teardown(): void {
    this.unwatchScale?.();
    this.unwatchScale = undefined;
    for (const p of this.parts) p.destroy();
    this.parts = [];
    // the masked Layer went first, so its mask's shape is never destroyed under it
    this.pane?.shape.destroy();
    this.pane = undefined;
    this.ground?.destroy();
    this.ground = undefined;
    this.closeMark = undefined;
    this.rowLight = undefined;
    this.hits = [];
    this.lit = undefined;
    this.frame = undefined;
    this.drawnKey = "";
  }
}

function textStyle(look: TextLook): Phaser.Types.GameObjects.Text.TextStyle {
  const style = [look.bold ? "bold" : "", look.italic ? "italic" : ""].filter(Boolean).join(" ");
  return {
    fontFamily: CANVAS_FONT.body,
    fontSize: `${look.px}px`,
    color: toCss(look.ink),
    fontStyle: style || undefined,
    wordWrap: look.wrap ? { width: look.wrap, useAdvancedWrap: true } : undefined,
  };
}

/** A control's box: the HUD button's brass hairline, the confirm's answers on a deep ground. */
function drawControl(g: Phaser.GameObjects.Graphics, box: Rect, kind: Kind): void {
  if (kind === "yes" || kind === "no") {
    g.fillStyle(palette.hudPanelDeep, 0.9);
    g.fillRoundedRect(box.x, box.y, box.width, box.height, 3);
    g.lineStyle(1, palette.interactable, 1);
  } else g.lineStyle(1, palette.frame, 0.8);
  g.strokeRoundedRect(box.x + 0.5, box.y + 0.5, box.width - 1, box.height - 1, 3);
}

function inside(r: Rect, x: number, y: number): boolean {
  return x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height;
}

/** The quest log for its world on `scene` (the UI scene), as `uiSceneQuests.ts` keeps it. */
export function mountQuestLog(scene: Phaser.Scene, wiring: QuestLogWiring): QuestLogPiece {
  return new QuestLogPanel(scene, wiring);
}
