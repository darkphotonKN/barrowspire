/**
 * The quest log's window (FS-VHYYH §G R48–R51): a window on the UI scene (ADR-0084; ADR-0086 rules 1.1,
 * 1.2), drawn from `questLogModel`'s view into `questLogLayout`'s frame. Every window's frame and title
 * (`drawPanelFrame`, `drawPanelTitle`), held / cap under the title band, then each held quest flowed down
 * the body: its name, with the Abandon control at its right while it may be abandoned (R50); its ready
 * mark naming its turn-in NPC, or its paying-out line (R49); its description; each objective's label and
 * `n / count`, a met one in the safe tone; its quest rewards. A rule parts two quests. Under the Abandon
 * pressed, its confirm stands in the quest: the question and [Abandon] [Keep]. With no quest held, the
 * empty log's words. Quests that do not fit fall onto further pages, turned at the foot (the cap is 20,
 * R21), where a refused abandon's words stand too.
 *
 * It stands in the windows' band at 1400 (ADR-0086 Decision 4): over the class book (1300), the controls
 * panel (1200) and the party panel (1110), under the settlement record (1600) and the letter panel (1800),
 * with its own interactive ground over its rect (`uiGround`), so a press or a hover on it never reaches the
 * world or a piece under it. Its pointer is handed in by the UI scene in logical units
 * (`uiSceneQuests.ts`), hit-tested by hand; what a press does is the slot's, through its wiring. It is
 * built again whenever what it shows changes (`questLogKey`), as the passive tree is. Every colour is a
 * palette token (ADR-0013, ADR-0025).
 */

import type Phaser from "phaser";
import { viewport } from "@/render/viewport";
import { CANVAS_FONT, palette, toCss } from "@/utils/canvasPalette";
import type { Rect } from "./hudCornerLayout";
import { drawPanelFrame, drawPanelTitle, lightClose, type FrameRect } from "./panelFrame";
import { ABANDON, ABANDON_ASK, KEEP, QUEST_LOG_TITLE, questLogKey, questPages, type QuestEntryView, type QuestLogView } from "./questLogModel";
import { QUEST_GAP, questLogFrame, type QuestLogFrame } from "./questLogLayout";
import { uiGround } from "./uiGround";
import type { QuestLogPiece, QuestLogWiring } from "./uiSceneQuests";

/** The window's depths (ADR-0086 Decision 4): its ground and frame, then its words and controls over them. */
export const QUEST_LOG_DEPTH = 1400;
const CONTENT_DEPTH = QUEST_LOG_DEPTH + 1;

/** The Abandon control beside a quest's name, and the confirm's two answers. */
const CONTROL = { width: 64, height: 20 };
const ANSWER = { width: 64, height: 22 };
/** Between the lines of one quest. */
const LINE_GAP = 4;

type Text = Phaser.GameObjects.Text;

/** A press target: what pressing it does, where it stands, and its label, lit under the pointer. */
interface Hit {
  kind: "abandon" | "yes" | "no" | "previous" | "next";
  box: Rect;
  label: Text;
  questId?: string;
}

/** One quest built: its words at their offsets from its top, its height, and its controls at their offsets. */
interface BuiltEntry {
  texts: { text: Text; dy: number }[];
  height: number;
  controls: { kind: Hit["kind"]; box: Rect; label: Text; questId: string }[];
}

interface TextLook {
  px: number;
  ink: number;
  italic?: boolean;
  wrap?: number;
}

export class QuestLogPanel implements QuestLogPiece {
  private shown = false;
  private view?: QuestLogView;
  private drawnKey = "";
  /** The page shown, kept across redraws and held to the pages there are. */
  private page = 0;
  private pointer = { x: -1, y: -1 };
  /** Where it stands, as last built. */
  private frame?: QuestLogFrame;
  private parts: Phaser.GameObjects.GameObject[] = [];
  private ground?: { destroy(): void };
  private closeMark?: { box: FrameRect; glyph: Text; lit: boolean };
  private hits: Hit[] = [];
  /** The control under the pointer, so its hover sounds once as the pointer comes onto it. */
  private lit?: Hit;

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
    this.page = 0;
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

  /** A press: the × closes it, a control does its part, and every press on the panel is the log's. */
  pointerDown(x: number, y: number): boolean {
    if (!this.shown || !this.frame) return false;
    if (this.closeMark && inside(this.closeMark.box, x, y)) {
      this.wiring.dismiss();
      return true;
    }
    if (!inside(this.frame.panel, x, y)) return false;
    const hit = this.hits.find((h) => inside(h.box, x, y));
    if (!hit) return true;
    if (hit.kind === "abandon" && hit.questId) this.wiring.ask(hit.questId);
    else if (hit.kind === "yes") this.wiring.answer(true);
    else if (hit.kind === "no") this.wiring.answer(false);
    else this.turn(hit.kind === "next" ? 1 : -1);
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
    const { panel, body } = frame;
    this.ground = uiGround(this.scene, QUEST_LOG_DEPTH)(panel);
    const chromeGraphics = this.scene.add.graphics();
    const { close, glyph } = drawPanelFrame(this.scene, chromeGraphics, panel);
    this.closeMark = { box: close, glyph, lit: false };
    const chrome = this.scene.add.container(0, 0, [chromeGraphics, drawPanelTitle(this.scene, panel, QUEST_LOG_TITLE), glyph]);
    chrome.setDepth(QUEST_LOG_DEPTH).setScrollFactor(0);

    const g = this.scene.add.graphics();
    const words: Text[] = [];
    const text = (x: number, y: number, s: string, look: TextLook, origin: [number, number] = [0, 0]) => {
      const t = this.scene.add
        .text(x, y, s, {
          fontFamily: CANVAS_FONT.body,
          fontSize: `${look.px}px`,
          color: toCss(look.ink),
          fontStyle: look.italic ? "italic" : undefined,
          wordWrap: look.wrap ? { width: look.wrap } : undefined,
        })
        .setOrigin(...origin);
      words.push(t);
      return t;
    };
    if (view.held) text(frame.held.x, frame.held.y, view.held, { px: 11, ink: palette.hudLabel }, [1, 0.5]);
    this.hits = [];
    if (view.empty) text(panel.x + panel.width / 2, body.y + 40, view.empty, { px: 13, ink: palette.hudLabel, italic: true }, [0.5, 0.5]);

    const built = view.entries.map((entry) => this.buildEntry(entry, view, body, text));
    const pages = questPages(
      built.map((b) => b.height),
      body.height,
      QUEST_GAP,
    );
    this.page = Math.max(0, Math.min(this.page, pages.length - 1));
    const onPage = new Set(pages[this.page]);
    let y = body.y;
    built.forEach((b, i) => {
      if (!onPage.has(i)) {
        for (const { text: t } of b.texts) t.setVisible(false);
        for (const c of b.controls) c.label.setVisible(false);
        return;
      }
      // the rule between this quest and the one above it
      if (y > body.y) {
        g.lineStyle(1, palette.frame, 0.35);
        g.lineBetween(body.x, y - QUEST_GAP / 2, body.x + body.width, y - QUEST_GAP / 2);
      }
      for (const { text: t, dy } of b.texts) t.setY(y + dy);
      for (const c of b.controls) {
        const box = { ...c.box, y: y + c.box.y };
        c.label.setY(box.y + box.height / 2);
        this.drawControl(g, box, c.kind);
        this.hits.push({ kind: c.kind, box, label: c.label, questId: c.questId });
      }
      y += b.height + QUEST_GAP;
    });
    this.buildFoot(frame, view, pages.length, g, text);

    const content = this.scene.add.container(0, 0, [g, ...words]);
    content.setDepth(CONTENT_DEPTH).setScrollFactor(0);
    this.parts.push(chrome, content);
    this.lit = undefined;
    this.updateHover();
  }

  /**
   * One quest's words and controls, each at its offset from the quest's top (R49, R50): its name with the
   * Abandon control at its right, its ready mark or paying-out line, its description, its objectives, its
   * rewards, and the confirm while it is the one asked about.
   */
  private buildEntry(
    entry: QuestEntryView,
    view: QuestLogView,
    body: Rect,
    text: (x: number, y: number, s: string, look: TextLook, origin?: [number, number]) => Text,
  ): BuiltEntry {
    const texts: BuiltEntry["texts"] = [];
    const controls: BuiltEntry["controls"] = [];
    const right = body.x + body.width;
    let dy = 0;
    const line = (s: string, look: TextLook, x = body.x, origin: [number, number] = [0, 0]) => {
      const t = text(x, 0, s, look, origin);
      texts.push({ text: t, dy });
      return t;
    };
    const asking = view.asking === entry.id;
    const control = entry.abandonable && !asking;
    const name = line(entry.name, { px: 14, ink: palette.hudText, wrap: control ? body.width - CONTROL.width - 8 : body.width });
    if (control) {
      const box = { x: right - CONTROL.width, y: dy, width: CONTROL.width, height: CONTROL.height };
      controls.push({ kind: "abandon", box, label: this.controlLabel(box, ABANDON), questId: entry.id });
    }
    dy += Math.max(name.height, control ? CONTROL.height : 0) + LINE_GAP;
    if (entry.status) {
      const ready = entry.state === "ready_to_turn_in";
      dy += line(entry.status, { px: 12, ink: ready ? palette.interactable : palette.hudLabel, italic: !ready, wrap: body.width }).height + LINE_GAP;
    }
    dy += line(entry.description, { px: 11, ink: palette.hudLabel, italic: true, wrap: body.width }).height + LINE_GAP;
    for (const objective of entry.objectives) {
      const progress = line(objective.progress, { px: 12, ink: objective.met ? palette.safe : palette.frameBright }, right, [1, 0]);
      const label = line(objective.label, { px: 12, ink: palette.hudText, wrap: body.width - progress.width - 12 });
      dy += Math.max(label.height, progress.height) + LINE_GAP;
    }
    if (entry.rewards) dy += line(entry.rewards, { px: 11, ink: palette.frame, wrap: body.width }).height + LINE_GAP;
    if (asking) {
      const ask = line(ABANDON_ASK, { px: 11, ink: palette.hudText, wrap: body.width - 2 * ANSWER.width - 16 });
      const no = { x: right - ANSWER.width, y: dy, width: ANSWER.width, height: ANSWER.height };
      const yes = { ...no, x: no.x - ANSWER.width - 8 };
      controls.push({ kind: "yes", box: yes, label: this.controlLabel(yes, ABANDON), questId: entry.id });
      controls.push({ kind: "no", box: no, label: this.controlLabel(no, KEEP), questId: entry.id });
      dy += Math.max(ask.height, ANSWER.height) + LINE_GAP;
    }
    return { texts, height: dy - LINE_GAP, controls };
  }

  /** A control's label, centred on its box: amber, lit under the pointer; taken down with the panel. */
  private controlLabel(box: Rect, words: string): Text {
    const label = this.scene.add
      .text(box.x + box.width / 2, box.y + box.height / 2, words, {
        fontFamily: CANVAS_FONT.body,
        fontSize: "11px",
        color: toCss(palette.interactable),
      })
      .setOrigin(0.5)
      .setDepth(CONTENT_DEPTH + 1)
      .setScrollFactor(0);
    this.parts.push(label);
    return label;
  }

  /** A control's box: the HUD button's brass hairline, the confirm's answers on a deep ground. */
  private drawControl(g: Phaser.GameObjects.Graphics, box: Rect, kind: Hit["kind"]): void {
    if (kind === "yes" || kind === "no") {
      g.fillStyle(palette.hudPanelDeep, 0.9);
      g.fillRoundedRect(box.x, box.y, box.width, box.height, 3);
      g.lineStyle(1, palette.interactable, 1);
    } else g.lineStyle(1, palette.frame, 0.8);
    g.strokeRoundedRect(box.x + 0.5, box.y + 0.5, box.width - 1, box.height - 1, 3);
  }

  /** The foot: a refused abandon's words at its left; the page turn at its right while there is more than one page. */
  private buildFoot(
    frame: QuestLogFrame,
    view: QuestLogView,
    pages: number,
    g: Phaser.GameObjects.Graphics,
    text: (x: number, y: number, s: string, look: TextLook, origin?: [number, number]) => Text,
  ): void {
    if (view.refusal) text(frame.foot.x, frame.foot.y, view.refusal, { px: 11, ink: palette.hudLabel, wrap: frame.foot.width }, [0, 0.5]);
    if (pages < 2) return;
    text(frame.page.x, frame.page.y, `${this.page + 1} / ${pages}`, { px: 11, ink: palette.hudLabel }, [0.5, 0.5]);
    const turns: [Hit["kind"], Rect, string, boolean][] = [
      ["previous", frame.previous, "‹", this.page > 0],
      ["next", frame.next, "›", this.page < pages - 1],
    ];
    for (const [kind, box, mark, live] of turns) {
      if (!live) continue;
      this.drawControl(g, box, kind);
      const label = this.controlLabel(box, mark);
      this.hits.push({ kind, box, label });
    }
  }

  /** The × and the control under the pointer lit; a control's hover sounds as the pointer comes onto it. */
  private updateHover(): void {
    if (!this.shown) return;
    const { x, y } = this.pointer;
    const mark = this.closeMark;
    if (mark) {
      const lit = inside(mark.box, x, y);
      if (lit !== mark.lit) lightClose(mark.glyph, (mark.lit = lit));
    }
    const hit = this.hits.find((h) => inside(h.box, x, y));
    if (hit === this.lit) return;
    this.lit?.label.setColor(toCss(palette.interactable));
    this.lit = hit;
    if (!hit) return;
    hit.label.setColor(toCss(palette.interactableBright));
    this.wiring.hovered();
  }

  private teardown(): void {
    for (const p of this.parts) p.destroy();
    this.parts = [];
    this.ground?.destroy();
    this.ground = undefined;
    this.closeMark = undefined;
    this.hits = [];
    this.lit = undefined;
    this.frame = undefined;
    this.drawnKey = "";
  }
}

function inside(r: Rect, x: number, y: number): boolean {
  return x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height;
}

/** The quest log for its world on `scene` (the UI scene), as `uiSceneQuests.ts` keeps it. */
export function mountQuestLog(scene: Phaser.Scene, wiring: QuestLogWiring): QuestLogPiece {
  return new QuestLogPanel(scene, wiring);
}
