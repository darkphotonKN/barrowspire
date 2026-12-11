/**
 * The notice board window (FS-S7HGK §Change: The notice board window, W6–W13, W18): a window on the UI scene
 * (ADR-0084; ADR-0086 rule 1.1), drawn from `noticeBoardModel`'s view into `noticeBoardLayout`'s frame, all in
 * code: no baked art (W6). Every window's frame and title (`drawPanelFrame`, `drawPanelTitle`), titled
 * "Notice Board", with its ×.
 *
 * At its top the Daily and Weekly tabs, drawn as the bag's Bag | Quest tabs (FS-JSMBB R15): the one shown in
 * the bright frame ink and underlined, the other faint, a tab's mark ("?" or "!") after its word in the quest
 * marks' amber; the countdown beside them, at the board's right (W9). Under them the wooden board (W7) with the
 * shown tab's notices pinned on it, six to a page, three across and two down, in R22's order, a page turn at the
 * board's foot past six (W10); an empty tab's faint line on the board in place of notices (W12).
 *
 * Each notice ({@link drawNotice}, the one drawing the gallery's card reads too, W19): an old, worn paper (owner,
 * 2026-12-12), torn, stained and creased, in one of three hues of one brightness, tilted and worn by its quest
 * id; its name in its rarity's colour with a dark ink stroke, fitted to the paper; its summary under it in faded
 * ink, wrapped within the paper; its pin head, wax seal and border in its rarity's colour (W8), the paper never
 * filled with it. Its state (W11): a "Taken" stamp across it, a glow round the paper and a "?" on it in the quest
 * marks' colour when ready, faded with a "Done" stamp when done. The chosen notice is outlined in brass, a notice
 * under the pointer faintly (W13); no other is dimmed for it. The board ({@link drawBoard}) is old and dirty wood.
 *
 * On the right, the details pane (W13, W14), the chosen notice's, top to bottom: its name and its rarity in words,
 * each in its rarity's colour (W8); "Posted by" its poster; its time left while held; its description; its
 * objectives, while held each with `n / count` at the right, a met one in the safe tone and a collecting one's source
 * line under it in smaller type, as the quest log's pane draws them; its rewards: the coins icon and its gold, then
 * each reward item's icon in its look, in a well, with its quantity past one, the bag's item tip beside it on hover
 * at the tips' depth ({@link buildItemTip} for a sized potion; any other item, `generic` too, its name's tip). The
 * details stand in one Layer masked once by their rect (ADR-0057 §Masks, as the quest log's pane), so details
 * longer than it are clipped there and the wheel over them scrolls them, kept to their ends, a slim scroll mark down
 * their right edge while there is more; the scroll goes back to the top as another notice is chosen and holds while
 * the same one is redrawn. Under them, fixed, its action (W15): Accept or Turn in, drawn inert while a command
 * waits, and a refusal's words under it; none while in progress or done.
 *
 * It stands in the windows' band at 1450 (ADR-0086 Decision 4): over the quest log (1400), under the
 * settlement record (1600) and the letter panel (1800), with its own interactive ground over its rect
 * (`uiGround`), so a press, a hover or the wheel on it never reaches the world or a piece under it (W18). Its
 * pointer is handed in by the UI scene in logical units (`uiSceneNoticeBoard.ts`), hit-tested by hand; what a
 * press does is the slot's, through its wiring. It is built again whenever what it shows changes. Every colour
 * is a palette token (ADR-0013, ADR-0025).
 */

import type Phaser from "phaser";
import type { ArtLibrary } from "@/render/art/library";
import { iconSheet } from "@/render/art/itemIcons";
import { artSprite } from "@/render/art/phaser";
import { wearLook } from "@/render/art/potionLooks";
import { fillMaskArea, maskInView, viewport } from "@/render/viewport";
import { CANVAS_FONT, palette, toCss } from "@/utils/canvasPalette";
import { fitTextWidth } from "./fitText";
import { INVENTORY_TAB_GAP } from "./gearOverlayLayout";
import type { Rect } from "./hudCornerLayout";
import { buildItemTip, buildNameTip, type ItemTip } from "./itemTip";
import { bodyScrollThumb } from "./letterPanelLayout";
import { drawPanelFrame, drawPanelTitle, lightClose, type FrameRect } from "./panelFrame";
import { listPage } from "./questLogModel";
import { DETAIL_STEP, detailScroll, detailWrap } from "./questLogLayout";
import { NOTICES_PER_PAGE, noticeBoardFrame, paperIn, type NoticeBoardFrame } from "./noticeBoardLayout";
import {
  noticeBoardKey,
  noticeSeed,
  type BoardTab,
  type Notice,
  type NoticeBoardView,
  type NoticeCommand,
  type NoticeDetails,
  type NoticeRewardItem,
} from "./noticeBoardModel";
import { uiGround } from "./uiGround";
import type { NoticeBoardPiece, NoticeBoardWiring } from "./uiSceneNoticeBoard";

/** The window's depths (ADR-0086 Decision 4): its ground and frame, then the board, its notices and words over them. */
export const NOTICE_BOARD_DEPTH = 1450;
const CONTENT_DEPTH = NOTICE_BOARD_DEPTH + 1;

/** The window's title (W6). */
export const NOTICE_BOARD_TITLE = "Notice Board";

/** A tab's mark: its gap after the word; the underline's gap under it. */
const TAB_MARK_GAP = 4;
const TAB_UNDERLINE_GAP = 2;

/** The item tips' depth, over every window (W18). */
const TIP_DEPTH = 2200;
const TIP_GAP = 8;
/** Between the pane's lines, and before its parts (objectives, rewards). */
const LINE_GAP = 4;
const PART_GAP = 10;
/** A reward's icon well, and the gap between two. */
const REWARD = 30;
const REWARD_GAP = 8;
/** The coins icon beside the gold, and the gap to its amount. */
const COIN = 22;
const COIN_GAP = 6;

type Text = Phaser.GameObjects.Text;
type Kind = "tab" | "notice" | "previous" | "next" | "action";

/** A press target: what pressing it does, where it stands, and what lights under the pointer. */
interface Hit {
  kind: Kind;
  box: Rect;
  tab?: BoardTab;
  questId?: string;
  /** A page turn's mark, brightened under the pointer. */
  label?: Text;
  /** A notice, lit faintly under the pointer. */
  notice?: DrawnNotice;
  /** The pane's action: its command for its quest. */
  command?: NoticeCommand;
}

/** The pane's details as built: their objects at their unscrolled places, their height, their mask, and the reward wells. */
interface Pane {
  rect: Rect;
  content: number;
  /** Each object in the details with the y it stands at unscrolled (a Graphics at 0: it draws in place). */
  placed: { object: { setY(y: number): unknown }; y: number }[];
  /** Each reward item's well, at the details' top scroll, for its tip on hover. */
  rewards: { box: Rect; item: NoticeRewardItem }[];
  bar: Phaser.GameObjects.Graphics;
  shape: Phaser.GameObjects.Graphics;
  /** The render scale the shape was last drawn on. */
  scale: number;
}

export class NoticeBoardPanel implements NoticeBoardPiece {
  private shown = false;
  private view?: NoticeBoardView;
  private drawnKey = "";
  /** The board's page shown, kept across redraws and held to the pages there are. */
  private page = 0;
  /** The notice and tab last built: a new chosen notice or tab turns to its page. */
  private shownChosen: string | null | undefined;
  private shownTab: BoardTab | undefined;
  private pointer = { x: -1, y: -1 };
  private frame?: NoticeBoardFrame;
  private parts: Phaser.GameObjects.GameObject[] = [];
  private ground?: { destroy(): void };
  private closeMark?: { box: FrameRect; glyph: Text; lit: boolean };
  private hits: Hit[] = [];
  /** The target under the pointer, so a control's hover sounds once as the pointer comes onto it. */
  private lit?: Hit;
  /** Which target that is, kept across rebuilds: one built again under a resting pointer is no new coming. */
  private litKey?: string;
  /** The details pane as built; none on an empty tab. */
  private pane?: Pane;
  /** Px the details are scrolled down; kept across redraws of the same notice. */
  private scroll = 0;
  /** The reward under the pointer, and its item tip. */
  private tipped?: { item: NoticeRewardItem; tip: ItemTip };
  private unwatchScale?: () => void;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly art: () => ArtLibrary,
    private readonly wiring: NoticeBoardWiring,
  ) {}

  isOpen(): boolean {
    return this.shown;
  }

  open(): void {
    if (this.shown) return;
    this.shown = true;
    this.page = 0;
    this.scroll = 0;
    this.shownChosen = undefined;
    this.shownTab = undefined;
    this.build();
  }

  close(): void {
    if (!this.shown) return;
    this.shown = false;
    this.teardown();
    this.litKey = undefined;
  }

  show(view: NoticeBoardView): void {
    this.view = view;
    if (this.shown && noticeBoardKey(view) !== this.drawnKey) this.rebuild();
  }

  pointerMove(x: number, y: number): void {
    this.pointer = { x, y };
    this.updateHover();
  }

  /** A press: the × closes it, a tab or a notice or the page turn does its part, and every press on the window is its own. */
  pointerDown(x: number, y: number): boolean {
    if (!this.shown || !this.frame) return false;
    if (this.closeMark && inside(this.closeMark.box, x, y)) {
      this.wiring.dismiss();
      return true;
    }
    if (!inside(this.frame.panel, x, y)) return false;
    const hit = this.hitAt(x, y);
    if (hit?.kind === "tab" && hit.tab) this.wiring.tab(hit.tab);
    else if (hit?.kind === "notice" && hit.questId) this.wiring.choose(hit.questId);
    else if (hit?.kind === "previous" || hit?.kind === "next") this.turn(hit.kind === "next" ? 1 : -1);
    else if (hit?.kind === "action" && hit.command && hit.questId) this.wiring.act(hit.command, hit.questId);
    return true;
  }

  /** The wheel on the window is its own; over the pane's details it scrolls them (W14). */
  pointerWheel(x: number, y: number, dy = 0): boolean {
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
    this.drawnKey = noticeBoardKey(view);
    this.parts = [];
    this.hits = [];
    const frame = noticeBoardFrame(viewport);
    this.frame = frame;
    const { panel } = frame;
    this.ground = uiGround(this.scene, NOTICE_BOARD_DEPTH)(panel);
    const chromeGraphics = this.scene.add.graphics();
    const { close, glyph } = drawPanelFrame(this.scene, chromeGraphics, panel);
    this.closeMark = { box: close, glyph, lit: false };
    drawBoard(chromeGraphics, frame.board);
    const chrome = this.scene.add.container(0, 0, [chromeGraphics, drawPanelTitle(this.scene, panel, NOTICE_BOARD_TITLE), glyph]);
    chrome.setDepth(NOTICE_BOARD_DEPTH).setScrollFactor(0);
    this.parts.push(chrome);

    const words: Phaser.GameObjects.GameObject[] = [];
    const ink = this.scene.add.graphics();
    words.push(ink);
    this.buildTabs(frame, view, ink, words);
    if (view.countdown)
      words.push(
        // red in its last 30 minutes (owner, 2026-12-12)
        this.text(frame.countdown.x, frame.countdown.y, view.countdown, { px: 12, ink: view.countdownUrgent ? palette.timeLeftUrgent : palette.hudLabel }).setOrigin(1, 0.5),
      );
    if (view.empty)
      words.push(
        this.text(frame.empty.x, frame.empty.y, view.empty, { px: 13, ink: palette.hudFaint, italic: true }).setOrigin(0.5, 0.5),
      );

    // a new chosen notice or a tab flipped turns the board to the chosen notice's page; a redraw keeps the page
    const moved = view.chosen !== this.shownChosen || view.tab !== this.shownTab;
    if (view.chosen !== this.shownChosen) this.scroll = 0;
    const showing = moved ? view.notices.findIndex((n) => n.id === view.chosen) : undefined;
    const at = listPage(view.notices.length, NOTICES_PER_PAGE, this.page, showing);
    this.page = at.page;
    this.shownChosen = view.chosen;
    this.shownTab = view.tab;
    const pinned: Phaser.GameObjects.GameObject[] = [];
    for (let i = 0; i < at.count; i++) {
      const notice = view.notices[at.first + i];
      const cell = frame.cells[i];
      const paper = paperIn(cell);
      const drawn = drawNotice(this.scene, { x: paper.x + paper.width / 2, y: paper.y + paper.height / 2 }, paper, notice, notice.id === view.chosen);
      pinned.push(drawn.container);
      this.hits.push({ kind: "notice", box: cell, questId: notice.id, notice: drawn });
    }
    if (at.pages > 1) this.buildPageTurn(frame, at.pages, ink, words);
    if (view.details) this.buildAction(frame, view.details, ink, words);

    const content = this.scene.add.container(0, 0, [...pinned, ...words]);
    content.setDepth(CONTENT_DEPTH).setScrollFactor(0);
    this.parts.push(content);
    if (view.details) this.pane = this.buildPane(frame.details, view.details);
    this.scrollTo(this.scroll);
    this.lit = undefined;
    this.updateHover();
  }

  /**
   * The Daily and Weekly tabs (W9, X22), as the bag's Bag | Quest tabs (FS-JSMBB R15): each word in the panel
   * header's type, the one shown bright and underlined, the other faint, a tab's mark after its word in the
   * quest marks' amber; each a press target over its word and mark.
   */
  private buildTabs(frame: NoticeBoardFrame, view: NoticeBoardView, ink: Phaser.GameObjects.Graphics, words: Phaser.GameObjects.GameObject[]): void {
    const mid = frame.tabs.y + frame.tabs.height / 2;
    let at = frame.tabs.x;
    for (const tab of view.tabs) {
      const word = this.text(at, mid, tab.label.toUpperCase(), { px: 12, ink: tab.chosen ? palette.frameBright : palette.hudFaint, spacing: 3 }).setOrigin(0, 0.5);
      words.push(word);
      let width = word.width;
      if (tab.mark) {
        const mark = this.text(at + width + TAB_MARK_GAP, mid, tab.mark, { px: 12, ink: palette.markerFunction, bold: true }).setOrigin(0, 0.5);
        words.push(mark);
        width += TAB_MARK_GAP + mark.width;
      }
      if (tab.chosen) {
        const under = Math.round(mid + word.height / 2 + TAB_UNDERLINE_GAP);
        ink.lineStyle(1, palette.frameBright, 0.9);
        ink.lineBetween(at, under, at + word.width, under);
      }
      this.hits.push({ kind: "tab", tab: tab.tab, box: { x: at - 4, y: frame.tabs.y, width: width + 8, height: frame.tabs.height } });
      at += width + INVENTORY_TAB_GAP;
    }
  }

  /** The page turn at the board's foot (W10): the page count between its two marks, each live while there is a page that way. */
  private buildPageTurn(frame: NoticeBoardFrame, pages: number, ink: Phaser.GameObjects.Graphics, words: Phaser.GameObjects.GameObject[]): void {
    words.push(this.text(frame.page.x, frame.page.y, `${this.page + 1} / ${pages}`, { px: 11, ink: palette.hudText }).setOrigin(0.5, 0.5));
    const turns: [Kind, Rect, string, boolean][] = [
      ["previous", frame.previous, "‹", this.page > 0],
      ["next", frame.next, "›", this.page < pages - 1],
    ];
    for (const [kind, box, mark, live] of turns) {
      if (!live) continue;
      ink.fillStyle(palette.hudPanelDeep, 0.85);
      ink.fillRoundedRect(box.x, box.y, box.width, box.height, 3);
      ink.lineStyle(1, palette.frame, 0.8);
      ink.strokeRoundedRect(box.x + 0.5, box.y + 0.5, box.width - 1, box.height - 1, 3);
      const label = this.text(box.x + box.width / 2, box.y + box.height / 2, mark, { px: 13, ink: palette.interactable }).setOrigin(0.5, 0.5);
      words.push(label);
      this.hits.push({ kind, box, label });
    }
  }

  /**
   * The chosen notice's details (W14), in one Layer masked by their rect, top to bottom: its name and its rarity in
   * words in its rarity's colour (W8), "Posted by", its time left, its description, its objectives, its rewards.
   */
  private buildPane(rect: Rect, details: NoticeDetails): Pane {
    const scene = this.scene;
    const wrap = detailWrap(rect);
    const right = rect.x + wrap;
    const colour = palette.rarity[details.rarity];
    const shape = scene.make.graphics({}, false).setScrollFactor(0);
    const layer = Object.assign(scene.add.layer(), { scrollFactorX: 0, scrollFactorY: 0 }).setDepth(CONTENT_DEPTH);
    maskInView(layer, shape, scene.cameras.main);
    const wells = scene.add.graphics().setScrollFactor(0);
    layer.add(wells);
    const placed: Pane["placed"] = [{ object: wells, y: 0 }];
    const rewards: Pane["rewards"] = [];
    let y = rect.y + 4;
    const line = (words: string, look: TextLook, x = rect.x, origin: [number, number] = [0, 0], at = y) => {
      const t = this.text(x, at, words, look).setOrigin(...origin).setScrollFactor(0);
      layer.add(t);
      placed.push({ object: t, y: at });
      return t;
    };
    const icon = (x: number, mid: number, sheet: string) => {
      const sprite = artSprite(scene, this.art(), x, mid, sheet).setOrigin(0.5).setScrollFactor(0);
      layer.add(sprite);
      placed.push({ object: sprite, y: mid });
      return sprite;
    };

    y += line(details.name, { px: 16, ink: colour, bold: true, wrap }).height + 2;
    y += line(details.rarityWord.toUpperCase(), { px: 11, ink: colour, spacing: 2 }).height + LINE_GAP;
    // who pinned it (R21), and while it is held its time left (X20)
    if (details.postedBy) y += line(details.postedBy, { px: 12, ink: palette.hudLabel, italic: true, wrap }).height + LINE_GAP;
    if (details.timeLeft)
      y += line(details.timeLeft, { px: 12, ink: details.timeLeftUrgent ? palette.timeLeftUrgent : palette.hudLabel, wrap }).height + LINE_GAP;
    y += PART_GAP - LINE_GAP;
    y += line(details.description, { px: 12, ink: palette.hudLabel, italic: true, wrap }).height + PART_GAP;
    // its objectives, as the quest log's pane draws them: n / count at the right while held, a met one in the safe tone
    for (const objective of details.objectives) {
      const progress = objective.progress
        ? line(objective.progress, { px: 12, ink: objective.met ? palette.safe : palette.frameBright }, right, [1, 0])
        : undefined;
      const label = line(objective.label, { px: 12, ink: palette.hudText, wrap: wrap - (progress ? progress.width + 12 : 0) });
      y += Math.max(label.height, progress?.height ?? 0) + LINE_GAP;
      // where a collecting objective's item comes from, in smaller type, until it is met (FS-JSMBB R27)
      if (objective.source) y += line(objective.source, { px: 11, ink: palette.hudLabel, italic: true, wrap }).height + LINE_GAP;
    }
    // its rewards: the coins icon and its gold, then each item's icon in a well, its quantity past one (W14)
    if (details.gold > 0 || details.experience > 0 || details.items.length > 0) {
      y += PART_GAP;
      y += line("REWARDS", { px: 11, ink: palette.hudLabel, spacing: 2 }).height + LINE_GAP + 2;
      let x = rect.x;
      if (details.gold > 0) {
        const mid = y + REWARD / 2;
        const coin = icon(x + COIN / 2, mid, iconSheet("coins"));
        coin.setScale(COIN / (Math.max(coin.width, coin.height) || 1));
        const amount = line(`${details.gold}`, { px: 13, ink: palette.hudText }, x + COIN + COIN_GAP, [0, 0.5], mid);
        x += COIN + COIN_GAP + amount.width + REWARD_GAP * 2;
      }
      for (const item of details.items) {
        if (x > rect.x && x + REWARD > right) {
          x = rect.x;
          y += REWARD + REWARD_GAP;
        }
        const box = { x, y, width: REWARD, height: REWARD };
        wells.fillStyle(palette.hudPanelDeep, 0.85);
        wells.fillRoundedRect(box.x, box.y, box.width, box.height, 3);
        wells.lineStyle(1, palette.frame, 0.6);
        wells.strokeRoundedRect(box.x + 0.5, box.y + 0.5, box.width - 1, box.height - 1, 3);
        const sprite = icon(x + REWARD / 2, y + REWARD / 2, iconSheet(item.icon));
        wearLook(sprite, item.look, (REWARD - 6) / (Math.max(sprite.width, sprite.height) || 1));
        if (item.quantity > 1)
          line(`x${item.quantity}`, { px: 10, ink: palette.hudText, bold: true }, x + REWARD - 2, [1, 1], y + REWARD - 1);
        rewards.push({ box, item });
        x += REWARD + REWARD_GAP;
      }
      if (details.gold > 0 || details.items.length > 0) y += REWARD + LINE_GAP;
      if (details.experience > 0) y += line(`${details.experience} experience`, { px: 12, ink: palette.hudText }).height + LINE_GAP;
    }
    // over the Layer, unmasked: the scroll mark down the details' right edge
    const bar = scene.add.graphics().setScrollFactor(0).setDepth(CONTENT_DEPTH);
    this.parts.push(layer, bar);
    const pane: Pane = { rect, content: y - LINE_GAP - rect.y, placed, rewards, bar, shape, scale: 0 };
    this.shapeMask(pane);
    this.unwatchScale = viewport.onChange((now) => {
      if (this.pane && now.renderScale !== this.pane.scale) this.shapeMask(this.pane);
    });
    return pane;
  }

  /**
   * The pane's action under the details, fixed (W15): Accept or Turn in in the HUD button's brass hairline, drawn
   * inert and taking no press while a command waits; a refusal's words under it. None in progress or done.
   */
  private buildAction(frame: NoticeBoardFrame, details: NoticeDetails, ink: Phaser.GameObjects.Graphics, words: Phaser.GameObjects.GameObject[]): void {
    const action = details.action;
    if (action) {
      const box = frame.action;
      const live = !action.waiting;
      ink.lineStyle(1, live ? palette.frame : palette.hudFaint, live ? 0.8 : 0.5);
      ink.strokeRoundedRect(box.x + 0.5, box.y + 0.5, box.width - 1, box.height - 1, 3);
      const label = this.text(box.x + box.width / 2, box.y + box.height / 2, action.label, { px: 12, ink: live ? palette.interactable : palette.hudFaint }).setOrigin(0.5, 0.5);
      words.push(label);
      if (live) this.hits.push({ kind: "action", box, label, command: action.command, questId: details.id });
    }
    if (details.refusal)
      words.push(this.text(frame.refusal.x, frame.refusal.y, details.refusal, { px: 11, ink: palette.hudLabel, wrap: frame.refusal.width }));
  }

  /** Fills the details' mask shape on the backing px grid of the render scale now (`fillMaskArea`). */
  private shapeMask(pane: Pane): void {
    pane.scale = viewport.renderScale;
    pane.shape.clear();
    // a mask's colour is never drawn, only its alpha; any token keeps the fence's literal ban
    fillMaskArea(pane.shape, pane.rect, palette.hudText, pane.scale);
  }

  /** The details `offset` px up, kept to their ends, and their scroll mark with them. */
  private scrollTo(offset: number): void {
    const pane = this.pane;
    if (!pane || !this.frame) {
      this.scroll = 0;
      return;
    }
    this.scroll = detailScroll(offset, pane.content, pane.rect.height);
    for (const { object, y } of pane.placed) object.setY(y - this.scroll);
    const g = pane.bar;
    g.clear();
    const { track } = this.frame;
    const thumb = bodyScrollThumb(track, pane.content, this.scroll, pane.rect.height);
    if (!thumb) return;
    g.fillStyle(palette.frame, 0.18);
    g.fillRoundedRect(track.x, track.y, track.width, track.height, 2);
    g.fillStyle(palette.frame, 0.75);
    g.fillRoundedRect(thumb.x, thumb.y, thumb.width, thumb.height, 2);
  }

  /** The reward well under a point, in view inside the details; none. */
  private rewardAt(x: number, y: number): Pane["rewards"][number] | undefined {
    const pane = this.pane;
    if (!pane || !inside(pane.rect, x, y)) return undefined;
    return pane.rewards.find((r) => inside({ ...r.box, y: r.box.y - this.scroll }, x, y));
  }

  /**
   * A reward's item tip while the pointer is over its well (W14): the bag's item tip, or an unplaced item's name, at
   * the tips' depth, right of the well, or left where it would leave the view.
   */
  private updateTip(x: number, y: number): void {
    const over = this.rewardAt(x, y);
    if (over?.item === this.tipped?.item) return;
    this.hideTip();
    if (!over) return;
    const { box, item } = over;
    const tip = item.tip ? buildItemTip(this.scene, item.tip) : buildNameTip(this.scene, item.name, item.quantity);
    const top = box.y - this.scroll;
    const rightOf = box.x + box.width + TIP_GAP;
    const tx = rightOf + tip.width <= viewport.width ? rightOf : box.x - TIP_GAP - tip.width;
    const ty = Math.max(4, Math.min(top, viewport.height - tip.height - 4));
    tip.container.setPosition(tx, ty).setDepth(TIP_DEPTH).setScrollFactor(0);
    this.tipped = { item, tip };
  }

  private hideTip(): void {
    this.tipped?.tip.container.destroy();
    this.tipped = undefined;
  }

  private text(x: number, y: number, words: string, look: TextLook): Text {
    return this.scene.add.text(x, y, words, textStyle(look));
  }

  /** The target at a point. */
  private hitAt(x: number, y: number): Hit | undefined {
    return this.hits.find((h) => inside(h.box, x, y));
  }

  /**
   * The × and the target under the pointer lit: a page turn's mark brightens and its hover sounds as the
   * pointer comes onto it; a notice is lit faintly, silently (the paper sounds only as it is chosen). A rebuild
   * under a resting pointer (a page turned, a refusal landing, the minute's redraw) lights the same target
   * again without its sound: it is no new coming.
   */
  private updateHover(): void {
    if (!this.shown) return;
    const { x, y } = this.pointer;
    const mark = this.closeMark;
    if (mark) {
      const lit = inside(mark.box, x, y);
      if (lit !== mark.lit) lightClose(mark.glyph, (mark.lit = lit));
    }
    this.updateTip(x, y);
    const hit = this.hitAt(x, y);
    if (hit === this.lit) return;
    this.lit?.label?.setColor(toCss(palette.interactable));
    this.lit?.notice?.hover(false);
    this.lit = hit;
    const key = hit && hitKey(hit);
    const fresh = key !== this.litKey;
    this.litKey = key;
    if (!hit) return;
    if (hit.notice) return hit.notice.hover(true);
    if (!hit.label) return;
    hit.label.setColor(toCss(palette.interactableBright));
    if (fresh) this.wiring.hovered();
  }

  private teardown(): void {
    this.hideTip();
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
    this.hits = [];
    this.lit = undefined;
    this.frame = undefined;
    this.drawnKey = "";
  }
}

// ---- the board and its notices, drawn in code (W7, W8, W11; owner 2026-12-12, old and worn) ----

/** A small seeded random source (mulberry32): the same seed, the same run of numbers in [0, 1), so wear never reshuffles. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A number in [from, to) off a seeded source. */
const between = (rnd: () => number, from: number, to: number) => from + rnd() * (to - from);

type Point = { x: number; y: number };

/** A rect's corners, top-left first, clockwise; the inward normal of the edge leaving each; that edge's direction. */
const INWARD: readonly [number, number][] = [
  [0, 1],
  [-1, 0],
  [0, -1],
  [1, 0],
];
const ALONG: readonly [number, number][] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

/** A corner's cut: a jagged tear or a straight fold line, `size` px from the corner along each edge. */
interface CornerCut {
  corner: number;
  size: number;
  jagged: boolean;
}

/**
 * A ragged outline round `rect`: points every `step` px along each edge, each pulled in by up to `rough` px, a
 * corner cut where `cuts` says (torn jagged, or folded straight), all off `rnd`. Every point stays inside the rect.
 */
function raggedOutline(rnd: () => number, rect: Rect, step: number, rough: number, cuts: readonly CornerCut[] = []): Point[] {
  const { x, y, width: w, height: h } = rect;
  const corners: Point[] = [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ];
  const cutAt = (c: number) => cuts.find((k) => k.corner === c);
  const points: Point[] = [];
  for (let e = 0; e < 4; e++) {
    const a = corners[e];
    const [dx, dy] = ALONG[e];
    const [nx, ny] = INWARD[e];
    const len = e % 2 === 0 ? w : h;
    const cut = cutAt(e);
    if (cut) {
      // the corner's own cut: from the end of the edge before it to the start of this one
      const [px, py] = INWARD[e];
      const s = cut.size;
      const at = (back: number, on: number) => ({ x: a.x + px * back + dx * on, y: a.y + py * back + dy * on });
      points.push(at(s, 0));
      if (cut.jagged) points.push(at(s * between(rnd, 0.45, 0.6), s * between(rnd, 0.3, 0.42)), at(s * between(rnd, 0.15, 0.25), s * between(rnd, 0.62, 0.78)));
    }
    const from = cut ? cut.size : 0;
    const end = cutAt((e + 1) % 4);
    const to = len - (end ? end.size : 0);
    const n = Math.max(2, Math.round((to - from) / step));
    for (let i = 0; i < n; i++) {
      const t = from + ((to - from) * i) / n;
      const pull = i === 0 && !cut ? 0 : rnd() * rough;
      points.push({ x: a.x + dx * t + nx * pull, y: a.y + dy * t + ny * pull });
    }
  }
  return points;
}

/** How many planks the board is laid in, and its rim. */
const PLANKS = 5;
const RIM = 4;
/** The board's wear is the same on every redraw: its seed, mixed with its size. */
const BOARD_SEED = 0x6b6f6172;

/**
 * The wooden board (W7), old and dirty (owner, 2026-12-12): weathered planks laid across, each a shade apart, with
 * a lit top edge, a seam, grain and pale scratches; grime darkening it toward its rim and streaks run down from its
 * top; old nail holes and pin marks, and torn scraps of old notices still pinned along its edges; a dark rim and a
 * nail at each corner. Its wear is fixed by its size alone, so a redraw never reshuffles it.
 */
export function drawBoard(g: Phaser.GameObjects.Graphics, board: Rect): void {
  const wood = palette.noticeBoard;
  const rnd = seeded(BOARD_SEED ^ Math.imul(Math.round(board.width), 73856093) ^ Math.imul(Math.round(board.height), 19349663));
  const right = board.x + board.width;
  const bottom = board.y + board.height;
  g.fillStyle(wood.wood, 1);
  g.fillRect(board.x, board.y, board.width, board.height);
  const plank = board.height / PLANKS;
  for (let i = 0; i < PLANKS; i++) {
    const top = board.y + i * plank;
    // each plank weathered a shade apart
    g.fillStyle(rnd() < 0.5 ? wood.grime : wood.woodLit, between(rnd, 0.04, 0.12));
    g.fillRect(board.x, top, board.width, plank);
    g.lineStyle(1, wood.woodLit, 0.4);
    g.lineBetween(board.x, top + 1.5, right, top + 1.5);
    // the grain: long strokes along the plank
    for (let k = 0; k < 6; k++) {
      g.lineStyle(1, wood.woodGrain, between(rnd, 0.45, 0.85));
      const gy = top + between(rnd, 4, plank - 3);
      const from = board.x + between(rnd, 0, board.width * 0.6);
      g.lineBetween(from, gy, Math.min(right, from + between(rnd, board.width * 0.2, board.width * 0.6)), gy + between(rnd, -1, 1));
    }
    // a knot
    if (rnd() < 0.7) {
      g.lineStyle(1, wood.woodGrain, 0.8);
      g.strokeEllipse(board.x + between(rnd, 30, board.width - 30), top + plank / 2, between(rnd, 8, 16), between(rnd, 4, 7));
    }
    if (i > 0) {
      g.lineStyle(2, wood.woodDark, 0.95);
      g.lineBetween(board.x, top, right, top);
    }
  }
  // pale scratches across the wood
  for (let k = 0; k < 14; k++) {
    g.lineStyle(1, wood.woodLit, between(rnd, 0.15, 0.35));
    const sx = between(rnd, board.x + 10, right - 40);
    const sy = between(rnd, board.y + 10, bottom - 10);
    const len = between(rnd, 8, 34);
    const slope = between(rnd, -0.5, 0.5);
    g.lineBetween(sx, sy, sx + len, sy + len * slope);
  }
  // streaks run down from the top, and grime darkening the board toward its rim
  for (let k = 0; k < 10; k++) {
    g.fillStyle(wood.grime, between(rnd, 0.08, 0.18));
    g.fillRect(between(rnd, board.x + RIM, right - 10), board.y + RIM, between(rnd, 3, 9), between(rnd, 30, board.height * 0.4));
  }
  // smudges of dirt, drawn out along the grain
  for (let k = 0; k < 9; k++) {
    g.fillStyle(wood.grime, between(rnd, 0.05, 0.1));
    g.fillEllipse(between(rnd, board.x + 40, right - 40), between(rnd, board.y + 20, bottom - 20), between(rnd, 40, 110), between(rnd, 10, 24));
  }
  for (let k = 0; k < 10; k++) {
    const inset = RIM + 2 + k * 3;
    g.lineStyle(4, wood.grime, 0.075);
    g.strokeRect(board.x + inset, board.y + inset, board.width - 2 * inset, board.height - 2 * inset);
  }
  // old nail holes and pin marks
  for (let k = 0; k < 16; k++) {
    g.fillStyle(wood.grime, between(rnd, 0.45, 0.75));
    g.fillCircle(between(rnd, board.x + 10, right - 10), between(rnd, board.y + 10, bottom - 10), between(rnd, 0.9, 1.6));
  }
  for (let k = 0; k < 8; k++) {
    const px = between(rnd, board.x + 12, right - 12);
    const py = between(rnd, board.y + 12, bottom - 12);
    g.lineStyle(1, wood.woodLit, 0.25);
    g.strokeCircle(px, py, 2.6);
    g.fillStyle(wood.grime, 0.6);
    g.fillCircle(px, py, 1.1);
  }
  // torn scraps of old notices still pinned along the edges, in the papers' tones, never a rarity colour
  const tones = [wood.paperPale, wood.paperWarm, wood.paperAshen];
  for (let k = 0; k < 6; k++) {
    const sw = between(rnd, 12, 26);
    const sh = between(rnd, 9, 20);
    const side = k % 4;
    const sx = side === 1 ? right - RIM - 4 - sw : side === 3 ? board.x + RIM + 4 : between(rnd, board.x + RIM + 4, right - RIM - 4 - sw);
    const sy = side === 0 ? board.y + RIM + 4 : side === 2 ? bottom - RIM - 4 - sh : between(rnd, board.y + RIM + 4, bottom - RIM - 4 - sh);
    const scrap = raggedOutline(rnd, { x: sx, y: sy, width: sw, height: sh }, 4, 1.4, [{ corner: Math.floor(rnd() * 4), size: Math.min(sw, sh) * 0.45, jagged: true }]);
    g.fillStyle(tones[k % tones.length], between(rnd, 0.3, 0.5));
    g.fillPoints(scrap as Phaser.Math.Vector2[], true);
    g.fillStyle(wood.grime, 0.7);
    g.fillCircle(sx + sw / 2, sy + 3, 1.2);
  }
  g.lineStyle(RIM, wood.woodDark, 1);
  g.strokeRect(board.x + RIM / 2, board.y + RIM / 2, board.width - RIM, board.height - RIM);
  g.fillStyle(wood.nail, 1);
  const inset = RIM + 5;
  for (const [nx, ny] of [
    [board.x + inset, board.y + inset],
    [right - inset, board.y + inset],
    [board.x + inset, bottom - inset],
    [right - inset, bottom - inset],
  ])
    g.fillCircle(nx, ny, 2.5);
}

/** What a notice is drawn with: a scene's factory, the UI scene's or the gallery's. */
export type NoticeStage = { add: Pick<Phaser.GameObjects.GameObjectFactory, "graphics" | "text" | "container"> };

/** A notice drawn: its container, tilted about the paper's middle, and its faint light under the pointer. */
export interface DrawnNotice {
  container: Phaser.GameObjects.Container;
  /** Lit faintly under the pointer, or not; a chosen notice keeps its brass outline. */
  hover(on: boolean): void;
}

/** The name's type size, and the least it is cut to before it takes an ellipsis (a long name, Edge States). */
const NAME_PX = 14;
const NAME_LEAST_PX = 11;
/** Room a name and a summary keep from the paper's sides. */
const NAME_MARGIN = 12;
const SUMMARY_MARGIN = 14;
/** The pin's head, the wax seal's body and how far it stands in from the paper's corner. */
const PIN_R = 5;
const SEAL_R = 10;
const SEAL_IN = 22;
/** The border's inset from the paper's edge. */
const BORDER_IN = 7;
/** A done notice's fade. */
const DONE_ALPHA = 0.5;
/** A stamp's slant, in radians, and where it stands down the paper. */
const STAMP_SLANT = -0.22;
const STAMP_AT = 0.2;
/** A paper's ragged edge: a point every this many px, each pulled in by up to this many. */
const EDGE_STEP = 7;
const EDGE_ROUGH = 2.6;
/** The torn corner's bite and the folded corner's, in px along each edge. */
const TEAR = [12, 18] as const;
const FOLD = [9, 14] as const;
/** The corners a tear may take: not the top right, where a ready notice's "?" stands. */
const TEARABLE = [0, 2, 3] as const;
/** The most a stain darkens the paper anywhere under the words, as a share toward the stain tone (the ink is checked against it). */
export const STAIN_MOST = 0.25;

const PAPER_TONE = (paper: Notice["paper"]): number =>
  ({ pale: palette.noticeBoard.paperPale, warm: palette.noticeBoard.paperWarm, ashen: palette.noticeBoard.paperAshen })[paper];

/**
 * The paper's wear (owner, 2026-12-12), off `rnd`, inside the paper `left, top, w, h`: its age darkening toward
 * its edges, a water ring or two, a blotch, foxing, a crease across it and old pin holes. Every stain is faint
 * enough that the summary's faded ink still reads over it (`STAIN_MOST`).
 */
function wearPaper(g: Phaser.GameObjects.Graphics, rnd: () => number, left: number, top: number, w: number, h: number): void {
  const ink = palette.noticeBoard;
  // age toward the edges
  for (const [inset, width, alpha] of [
    [3, 6, 0.1],
    [7, 6, 0.05],
  ]) {
    g.lineStyle(width, ink.paperStain, alpha);
    g.strokeRect(left + inset, top + inset, w - 2 * inset, h - 2 * inset);
  }
  // water rings: a faint wash and its tide line
  const rings = 1 + Math.floor(rnd() * 2);
  for (let k = 0; k < rings; k++) {
    const r = between(rnd, 9, 18);
    const cx = between(rnd, left + r + 4, left + w - r - 4);
    const cy = between(rnd, top + h * 0.35, top + h - r - 6);
    g.fillStyle(ink.paperStain, 0.07);
    g.fillCircle(cx, cy, r);
    g.lineStyle(1.2, ink.paperStain, 0.32);
    g.strokeCircle(cx, cy, r);
  }
  // a blotch
  const br = between(rnd, w * 0.07, w * 0.13);
  g.fillStyle(ink.paperStain, 0.12);
  g.fillCircle(between(rnd, left + br + 4, left + w - br - 4), between(rnd, top + h * 0.5, top + h - br - 4), br);
  // foxing: a few small brown specks
  const specks = 4 + Math.floor(rnd() * 4);
  g.fillStyle(ink.paperStain, 0.35);
  for (let k = 0; k < specks; k++) g.fillCircle(between(rnd, left + 6, left + w - 6), between(rnd, top + 6, top + h - 6), between(rnd, 0.6, 1.5));
  // a crease across it, its dark fold and its lit side
  if (rnd() < 0.5) {
    const cy = top + h * between(rnd, 0.38, 0.62);
    const tilt = between(rnd, -3, 3);
    g.lineStyle(1, ink.paperEdge, 0.4);
    g.lineBetween(left + 3, cy, left + w - 3, cy + tilt);
    g.lineStyle(1, ink.paperLit, 0.5);
    g.lineBetween(left + 3, cy + 1, left + w - 3, cy + tilt + 1);
  } else {
    const cx = left + w * between(rnd, 0.35, 0.65);
    const tilt = between(rnd, -3, 3);
    g.lineStyle(1, ink.paperEdge, 0.4);
    g.lineBetween(cx, top + 3, cx + tilt, top + h - 3);
    g.lineStyle(1, ink.paperLit, 0.5);
    g.lineBetween(cx + 1, top + 3, cx + tilt + 1, top + h - 3);
  }
  // old pin holes near the top, from pinnings before
  g.fillStyle(ink.ink, 0.5);
  for (let k = 0; k < 2; k++) g.fillCircle(between(rnd, left + 14, left + w - 14), between(rnd, top + 4, top + 12), 0.9);
}

/**
 * One notice (W7, W8, W11), centred on `at`, `size` its paper, tilted by its quest id. The paper old and worn
 * (owner, 2026-12-12): its edges torn ragged, one corner torn away and another folded over, aged toward its
 * edges, stained, foxed and creased, all fixed by its quest id; in its own hue, one brightness for every
 * paper, so none reads dimmer than another, and never a rarity colour. Its border, pin head and wax seal in its
 * rarity's colour; its name in that colour with a dark ink stroke, fitted to the paper, and its summary wrapped
 * under it in faded ink. Its state on it: a Taken stamp, the ready glow and "?" in the quest marks' colour, or
 * faded with a Done stamp. `chosen` outlines it in brass (W13). The gallery's notices card draws with it too (W19).
 */
export function drawNotice(scene: NoticeStage, at: { x: number; y: number }, size: { width: number; height: number }, notice: Notice, chosen: boolean): DrawnNotice {
  const ink = palette.noticeBoard;
  const rarity = palette.rarity[notice.rarity];
  const rnd = seeded(noticeSeed(notice.id));
  const w = size.width;
  const h = size.height;
  const left = -w / 2;
  const top = -h / 2;
  const light = scene.add.graphics();
  const g = scene.add.graphics();

  // a corner torn away and another folded over, fixed by its id
  const torn = TEARABLE[Math.floor(rnd() * TEARABLE.length)];
  const folds = [0, 1, 2, 3].filter((c) => c !== torn);
  const folded = folds[Math.floor(rnd() * folds.length)];
  const tear: CornerCut = { corner: torn, size: between(rnd, ...TEAR), jagged: true };
  const fold: CornerCut = { corner: folded, size: between(rnd, ...FOLD), jagged: false };
  const outline = raggedOutline(rnd, { x: left, y: top, width: w, height: h }, EDGE_STEP, EDGE_ROUGH, [tear, fold]);

  // the ready glow round the paper, in the quest marks' colour (W11)
  if (notice.state === "ready")
    for (const [pad, width, alpha] of [
      [7, 6, 0.16],
      [4, 3, 0.32],
      [1.5, 1.5, 0.85],
    ]) {
      g.lineStyle(width, palette.markerFunction, alpha);
      g.strokeRect(left - pad, top - pad, w + 2 * pad, h + 2 * pad);
    }
  // its shadow on the wood, then the paper
  g.fillStyle(ink.shadow, 0.45);
  g.fillPoints(outline.map((p) => ({ x: p.x + 3, y: p.y + 4 })) as Phaser.Math.Vector2[], true);
  g.fillStyle(PAPER_TONE(notice.paper), 1);
  g.fillPoints(outline as Phaser.Math.Vector2[], true);
  wearPaper(g, rnd, left, top, w, h);
  g.lineStyle(1, ink.paperEdge, 0.85);
  g.strokePoints(outline as Phaser.Math.Vector2[], true, true);
  // the folded corner: its flap laid back over the paper, and the fold's shadow line
  {
    const c = fold.corner;
    const corner = [
      { x: left, y: top },
      { x: left + w, y: top },
      { x: left + w, y: top + h },
      { x: left, y: top + h },
    ][c];
    const [ix, iy] = INWARD[c];
    const [ax, ay] = ALONG[c];
    const s = fold.size;
    const a = { x: corner.x + ix * s, y: corner.y + iy * s };
    const b = { x: corner.x + ax * s, y: corner.y + ay * s };
    const tip = { x: corner.x + (ix + ax) * s, y: corner.y + (iy + ay) * s };
    g.fillStyle(ink.paperEdge, 0.75);
    g.fillTriangle(a.x, a.y, b.x, b.y, tip.x, tip.y);
    g.lineStyle(1, ink.shadow, 0.5);
    g.lineBetween(a.x, a.y, b.x, b.y);
  }
  // the border in its rarity's colour (W8), its torn corner cut short of the tear
  g.lineStyle(1.5, rarity, 1);
  g.strokePoints(borderOutline(left, top, w, h, tear) as Phaser.Math.Vector2[], true, true);
  // the pin, its head in its rarity's colour, a glint of the paper's light on it
  const pin = { x: 0, y: top + 9 };
  g.fillStyle(ink.shadow, 0.5);
  g.fillCircle(pin.x + 1.5, pin.y + 2, PIN_R - 0.5);
  g.fillStyle(rarity, 1);
  g.fillCircle(pin.x, pin.y, PIN_R);
  g.lineStyle(1, ink.ink, 0.7);
  g.strokeCircle(pin.x, pin.y, PIN_R);
  g.fillStyle(ink.paperLit, 0.65);
  g.fillCircle(pin.x - 1.6, pin.y - 1.6, 1.6);
  // the wax seal at the foot's right, in its rarity's colour, a ring and a cross pressed into it
  const seal = { x: left + w - SEAL_IN, y: top + h - SEAL_IN };
  g.fillStyle(rarity, 1);
  g.fillCircle(seal.x, seal.y, SEAL_R);
  g.fillCircle(seal.x + 8, seal.y + 6, 3);
  g.fillCircle(seal.x - 9, seal.y + 4, 2.5);
  g.fillCircle(seal.x + 3, seal.y - 9, 2.5);
  g.lineStyle(1.2, ink.ink, 0.45);
  g.strokeCircle(seal.x, seal.y, SEAL_R - 3.5);
  g.lineBetween(seal.x - 3, seal.y, seal.x + 3, seal.y);
  g.lineBetween(seal.x, seal.y - 3, seal.x, seal.y + 3);

  // the name in its rarity's colour, a dark ink stroke round it so every tier reads on every paper (W8)
  const name = scene.add
    .text(0, top + 20, notice.name, {
      fontFamily: CANVAS_FONT.body,
      fontSize: `${NAME_PX}px`,
      fontStyle: "bold",
      color: toCss(rarity),
      stroke: toCss(ink.ink),
      strokeThickness: 3,
    })
    .setOrigin(0.5, 0);
  fitName(name, notice.name, w - 2 * NAME_MARGIN);
  const summary = scene.add
    .text(0, name.y + name.height + 6, notice.summary, {
      fontFamily: CANVAS_FONT.body,
      fontSize: "11px",
      fontStyle: "italic",
      color: toCss(ink.inkFaded),
      align: "center",
      lineSpacing: 2,
      wordWrap: { width: w - 2 * SUMMARY_MARGIN, useAdvancedWrap: true },
    })
    .setOrigin(0.5, 0);
  const parts: Phaser.GameObjects.GameObject[] = [light, g, name, summary];
  if (notice.state === "taken") parts.push(stamp(scene, "TAKEN", h * STAMP_AT));
  if (notice.state === "done") parts.push(stamp(scene, "DONE", h * STAMP_AT));
  if (notice.state === "ready")
    parts.push(
      scene.add
        .text(left + w - 16, top + 18, "?", {
          fontFamily: CANVAS_FONT.body,
          fontSize: "24px",
          fontStyle: "bold",
          color: toCss(palette.markerFunction),
          stroke: toCss(ink.ink),
          strokeThickness: 4,
        })
        .setOrigin(0.5, 0.5),
    );
  const container = scene.add.container(at.x, at.y, parts).setAngle(notice.tilt);
  if (notice.state === "done") container.setAlpha(DONE_ALPHA);
  // the chosen notice outlined in brass, a bright line on a darker band, clear of the paper; the one under the
  // pointer a faint line; no other notice is dimmed for it (owner, 2026-12-12)
  const lightUp = (hover: boolean) => {
    light.clear();
    if (chosen) {
      light.lineStyle(5, palette.frame, 0.75);
      light.strokeRect(left - 6, top - 6, w + 12, h + 12);
      light.lineStyle(2, palette.frameBright, 1);
      light.strokeRect(left - 6, top - 6, w + 12, h + 12);
      return;
    }
    if (!hover) return;
    light.lineStyle(1.5, palette.frameBright, 0.45);
    light.strokeRect(left - 4, top - 4, w + 8, h + 8);
  };
  lightUp(false);
  return { container, hover: lightUp };
}

/** The border's outline, `BORDER_IN` inside the paper, its torn corner cut short of the tear so it never runs over the wood. */
function borderOutline(left: number, top: number, w: number, h: number, tear: CornerCut): Point[] {
  const corners: Point[] = [
    { x: left, y: top },
    { x: left + w, y: top },
    { x: left + w, y: top + h },
    { x: left, y: top + h },
  ];
  const k = Math.max(2 * BORDER_IN, tear.size * 0.8 + 4);
  return corners.flatMap((corner, c) => {
    const [ix, iy] = INWARD[c];
    const [ax, ay] = ALONG[c];
    const at = (back: number, on: number) => ({ x: corner.x + ix * back + ax * on, y: corner.y + iy * back + ay * on });
    return c === tear.corner ? [at(k - BORDER_IN, BORDER_IN), at(BORDER_IN, k - BORDER_IN)] : [at(BORDER_IN, BORDER_IN)];
  });
}

/** A stamp across a notice (W11): its word in the stamps' dried red ink in a ruled box, slanted, `y` down from the middle. */
function stamp(scene: NoticeStage, word: string, y: number): Phaser.GameObjects.Container {
  const ink = palette.noticeBoard.stamp;
  const label = scene.add
    .text(0, 0, word, { fontFamily: CANVAS_FONT.body, fontSize: "16px", fontStyle: "bold", color: toCss(ink), letterSpacing: 3 })
    .setOrigin(0.5, 0.5);
  const box = scene.add.graphics();
  box.lineStyle(2, ink, 0.85);
  box.strokeRect(-label.width / 2 - 8, -label.height / 2 - 3, label.width + 16, label.height + 6);
  return scene.add.container(0, y, [box, label]).setRotation(STAMP_SLANT).setAlpha(0.9);
}

/** A notice's name made to fit its paper (a long name, Edge States): its type stepped down to 11 px, then cut with an ellipsis. */
function fitName(name: Text, words: string, room: number): void {
  for (let px = NAME_PX; px > NAME_LEAST_PX && name.width > room; px--) name.setFontSize(px - 1);
  fitTextWidth(name, words, room);
}

interface TextLook {
  px: number;
  ink: number;
  italic?: boolean;
  bold?: boolean;
  wrap?: number;
  spacing?: number;
}

function textStyle(look: TextLook): Phaser.Types.GameObjects.Text.TextStyle {
  const style = [look.bold ? "bold" : "", look.italic ? "italic" : ""].filter(Boolean).join(" ");
  return {
    fontFamily: CANVAS_FONT.body,
    fontSize: `${look.px}px`,
    color: toCss(look.ink),
    fontStyle: style || undefined,
    ...(look.spacing ? { letterSpacing: look.spacing } : {}),
    wordWrap: look.wrap ? { width: look.wrap, useAdvancedWrap: true } : undefined,
  };
}

/** A target's identity across rebuilds: what it is and what it stands for, never the objects drawn for it. */
function hitKey(hit: Hit): string {
  return [hit.kind, hit.tab ?? "", hit.questId ?? "", hit.command ?? ""].join("|");
}

function inside(r: Rect, x: number, y: number): boolean {
  return x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height;
}

/** The notice board window on `scene` (the UI scene), as `uiSceneNoticeBoard.ts` keeps it. */
export function mountNoticeBoard(scene: Phaser.Scene, art: () => ArtLibrary, wiring: NoticeBoardWiring): NoticeBoardPiece {
  return new NoticeBoardPanel(scene, art, wiring);
}
