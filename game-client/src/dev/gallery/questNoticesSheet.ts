/**
 * The quests section's notices canvas (the owner's quests browser check, 2026-12-11; FS-VHYYH R57): the
 * top of a 1080-wide view, where a quest notice's line and the QUEST COMPLETE banner stand. The cards
 * (`questCards.ts`) say notices on a quest notice channel of its own, heard as the UI scene hears the
 * app's: the game's bridge, `sayQuestNotices` into the game's notice layer (`drawNotice`, centred on this
 * canvas), and `hearQuestBanners` into the game's banner slot (`UiQuestBannerSlot`, `drawQuestBanner`),
 * so a ready notice shows its banner, and banners made ready together wait their turn, as in the game.
 *
 * The banner's chime is the sound board's to play (`/dev/sounds`, Quests): here it is named, faintly, as
 * it would ring.
 */

import * as Phaser from "phaser";
import { prefersReducedMotion } from "@/render/effects/mist";
import { CANVAS_FONT, palette, toCss } from "@/utils/canvasPalette";
import type { CardView } from "@/ui/arrivalCard";
import { drawQuestBanner } from "@/ui/QuestBanner";
import { QUEST_BANNER } from "@/ui/questBannerModel";
import { createQuestNoticeChannel, sayQuestNotices } from "@/ui/questNotices";
import { GameUiBridge, NO_FACTS, type World, type WorldReport } from "@/ui/uiBridge";
import { UiQuestBannerSlot, hearQuestBanners } from "@/ui/uiSceneQuestBanner";
import { UiNoticeLayer, drawNotice } from "@/ui/uiSceneNotices";
import { InTurn } from "./inTurn";
import type { QuestNoticeCard, QuestNoticeStage } from "./questCards";

/** The view's top: the game's logical width, and room under the banner's foot (134 + 96). */
export const QUEST_NOTICES_SHEET = { width: 1080, height: 260 } as const;

const VIEW: CardView = {
  ...QUEST_NOTICES_SHEET,
  centerX: QUEST_NOTICES_SHEET.width / 2,
  centerY: QUEST_NOTICES_SHEET.height / 2,
};

/** Between one card and the next in "play all in turn": a banner's whole stay, and a little. */
const TURN_MS = 3800;
/** How long the chime's name stands. */
const CHIME_MS = 1400;

/** A world as it reports itself to the bridge, with nothing open. */
const reportOf = (world: World): WorldReport => ({
  world,
  windows: () => ({ letter: false, party: false, inventory: false, character: false }),
  blockers: () => ({ dialogue: false }),
  facts: () => NO_FACTS,
  answer: () => {},
});

export class QuestNoticesScene extends Phaser.Scene {
  private readonly channel = createQuestNoticeChannel();
  private readonly bridge = new GameUiBridge();
  private turns!: InTurn;
  /** The card playing asked for less motion. */
  private less = false;
  private stops: (() => void)[] = [];
  private ready = false;

  constructor() {
    super({ key: "QuestNoticesScene" });
  }

  create(): void {
    this.turns = new InTurn(this.time, TURN_MS);
    this.guides();
    const bridge = this.bridge;
    const layer = new UiNoticeLayer(bridge, (notice, gone) => drawNotice(this, notice, gone, VIEW));
    const slot = new UiQuestBannerSlot(
      { get world() { return bridge.world; }, play: (effect) => this.chimed(effect) },
      (name, gone) => drawQuestBanner(this, name, gone, { view: VIEW, reducedMotion: () => this.less || prefersReducedMotion() }),
      (ms, run) => this.time.delayedCall(ms, run),
    );
    this.stops = [
      this.bridge.onScreen({ notice: (notice) => layer.say(notice) }),
      this.bridge.onWorld(() => layer.sync()),
      sayQuestNotices(this.bridge, this.channel),
      hearQuestBanners(slot, this.bridge, this.channel),
      () => {
        layer.clear();
        slot.destroy();
      },
    ];
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.dispose());
    this.ready = true;
  }

  /** Plays one card: its notices said in its world, as the socket says them. */
  play(card: QuestNoticeCard): void {
    if (!this.ready) return;
    this.less = false;
    card.play(this.stage());
  }

  /** Every card, one after another; called again, it starts over from the first. */
  playAll(cards: readonly QuestNoticeCard[]): void {
    if (!this.ready) return;
    this.turns.start(cards, (card) => this.play(card));
  }

  dispose(): void {
    this.ready = false;
    for (const stop of this.stops) stop();
    this.stops = [];
  }

  private stage(): QuestNoticeStage {
    return {
      in: (world) => {
        // the same world goes on as it is; another is a world left and one entered
        if (this.bridge.world?.world !== world) this.bridge.report(reportOf(world));
      },
      lessMotion: () => void (this.less = true),
      say: (notice) => this.channel.say(notice),
    };
  }

  /** The chime the banner rings as it enters, named where it would sound. */
  private chimed(effect: string): void {
    const words = this.add
      .text(12, VIEW.height - 22, `chime: ${effect}`, { fontFamily: CANVAS_FONT.body, fontSize: "11px", color: toCss(palette.hudFaint) })
      .setDepth(0);
    this.tweens.add({ targets: words, alpha: 0, delay: CHIME_MS / 2, duration: CHIME_MS / 2, onComplete: () => words.destroy() });
  }

  /** Faint marks at the left edge: where the town's line, the run's notice and the banner stand. */
  private guides(): void {
    const label = (y: number, text: string) =>
      this.add.text(8, y, text, { fontFamily: CANVAS_FONT.body, fontSize: "10px", color: toCss(palette.hudFaint) }).setOrigin(0, 0.5).setDepth(0);
    label(72, "town / field line");
    label(100, "run notice");
    label(QUEST_BANNER.top + QUEST_BANNER.height / 2, "banner");
  }
}

/** The canvas's own game on `parent`. `unmount` ends it. */
export function mountQuestNotices(parent: HTMLElement, background: string): { sheet: QuestNoticesScene; unmount(): void } {
  const sheet = new QuestNoticesScene();
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: QUEST_NOTICES_SHEET.width,
    height: QUEST_NOTICES_SHEET.height,
    backgroundColor: background,
    render: { roundPixels: true, antialias: true, pixelArt: false },
    scene: [sheet],
  });
  return {
    sheet,
    unmount: () => {
      sheet.dispose();
      game.destroy(true);
    },
  };
}
