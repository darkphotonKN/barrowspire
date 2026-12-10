import { ActionType } from "@/assets/types/client";
import { socketManager, ConnectionStatus } from "@/utils/class/SocketManager";
import { useGameStore } from "@/stores/gameStore";
import { usePartyStore } from "@/stores/partyStore";
import { useQuestStore } from "@/stores/questStore";
import { useAuthStore } from "@/stores/authStore";
import {
  ROSTER_PARTY_MARK,
  SWITCH_CANCEL_LABEL,
  inkMiddle,
  partyMarkLayout,
  SWITCH_LEAVE_LABEL,
  entryChoice,
  inPartyAs,
} from "@/characters/rosterParty";
import { enterHubPayload, LEDGER_UNREACHABLE } from "@/characters/entry";
import * as Phaser from "phaser";
import { CANVAS_FONT, mix, palette, rgba, toCss } from "@/utils/canvasPalette";
import type { ClassKey } from "@/data/classLore";
import { classLevelLine } from "@/data/specializations";
import { cachedArt, onDemandArt, preloadArt, registerArt, type OnDemandArt } from "@/render/art/phaser";
import { ensurePointerLook } from "@/render/cursors";
import { browserSfxStore } from "@/audio/sfxSetting";
import { MENU_TRACK, playMenuMusic } from "@/audio/menuMusic";
import { preloadMusic } from "@/audio/worldMusic";
import { NO_WINDOWS, UiSounds, sceneUiSoundStage } from "@/audio/uiSounds";
import { confirmDeletion } from "./deleteConfirm";
import type { ArtLibrary } from "@/render/art/library";
import { MenuFigure, withShownHeads, type MenuChoices } from "@/render/art/menuFigure";
import { SCENE_ART, type SceneGroups } from "@/render/art/sceneArt";
import { drawTorchBar } from "@/ui/torchBar";
import {
  buttonTextColor,
  drawBackdrop,
  drawButton,
  drawPanel,
  drawRule,
  addTorchPool,
  sharpenText,
  type ButtonState,
} from "@/ui/menuChrome";
import { drawXpBar } from "@/ui/ProgressHud";
import { atCap, characterProgress, xpFraction } from "@/ui/progress";
import { onSceneEnd } from "./sceneEnd";
import {
  ENTER_LABEL,
  menuConnectionView,
  reconnectOnArrival,
  type MenuPress,
} from "./menuConnection";
import { forgetPlace } from "@/components/arrival";
import {
  LOGICAL_HEIGHT,
  LOGICAL_MAX_WIDTH,
  STAGE_WIDTH,
  centreStage,
  fillMaskArea,
  maskInView,
  stagePoint,
  viewport,
} from "@/render/viewport";

/** The menus wear the site's Bone & Soot (design-guideline "UI Chrome"). */
const ui = palette.menu;
/**
 * The title, word for word and in the same casing as the site's hero h1 (src/app/page.tsx).
 * No tagline under it: the site's hero has none in that place.
 */
export const MENU_TITLE = "THE AGE OF BARROWSPIRE";
/**
 * The controls line under the menu. The right button is each class's own ability, priced by the
 * server in that class's resource, so the line names no cost (FS-8AY7S).
 */
export const MENU_CONTROLS =
  "WASD Move  //  L-Click Primary Attack  //  R-Click Class Ability  //  E Interact";
/** The hero on the main-menu plinth, of the baked frame (FS-2325V §F.3). */
const HERO_SCALE = 1.3;
/**
 * A roster card's experience bar (FS-BDA7X req 44): under the class line, from the text column to
 * the card's right edge less a margin, in card-local px.
 */
const CARD_XP_BAR = { left: 64, y: 56, rightMargin: 12, height: 4 };
/** A roster card's head-and-shoulders window. */
const PORTRAIT = { width: 44, height: 56 };
/** The primary button: wide enough for its label at the button's letter-spacing. */
const ENTER_BUTTON = { width: 280, height: 50 };
/**
 * How far below a Text's top its ink is middled (`inkMiddle`), from the font's ascent Phaser draws
 * the line at and the ink the canvas measures for its words in its own font; the box's middle
 * where either is missing (a stand-in, a canvas without ink bounds).
 */
function inkMiddleOf(words: Phaser.GameObjects.Text): number {
  const ascent = words.getTextMetrics?.()?.ascent;
  const measured = words.context?.measureText?.(words.text);
  const ink =
    measured &&
    Number.isFinite(measured.actualBoundingBoxAscent) &&
    Number.isFinite(measured.actualBoundingBoxDescent)
      ? { ascent: measured.actualBoundingBoxAscent, descent: measured.actualBoundingBoxDescent }
      : undefined;
  return inkMiddle(ascent ?? 0, ascent === undefined ? undefined : ink, words.height);
}

/** The confirm before entering as another character than the party's (C11). */
const SWITCH_CONFIRM = { width: 360, height: 150, button: { width: 130, height: 32 } };

export class MainMenuScene extends Phaser.Scene {
  private unsubscribeConnectionStatus?: () => void;
  /** The delete confirm's player, made in create (FS-WDM0X § Change M14). */
  private sounds?: UiSounds;
  private buttonBg?: Phaser.GameObjects.Graphics;
  private startButtonText?: Phaser.GameObjects.Text;
  private connectionStatusText?: Phaser.GameObjects.Text;
  /** What the primary button does now, by the socket's status (FS-R6EYZ R15). */
  private press: MenuPress = null;
  private art?: ArtLibrary;
  /** This visit's preload set: the class figures and the head groups of the characters it shows. */
  private artGroups: SceneGroups = SCENE_ART.MainMenuScene;
  /** Brings in a head a figure shows that the preload did not (FS-4X983 R26). */
  private heads?: OnDemandArt;
  private centerFigure?: MenuFigure;
  private centerFigureLook?: string;
  private refusalText?: Phaser.GameObjects.Text;
  private queuePopupActive: boolean = false;
  private queueTitle?: Phaser.GameObjects.Text;
  private queuePeopleText?: Phaser.GameObjects.Text;
  private queueOverlay?: Phaser.GameObjects.Rectangle;
  private queuePopupContainer?: Phaser.GameObjects.Container;
  private unsubscribeParty?: () => void;
  /** The confirm before a character switch, while it is up (C11). */
  private switchConfirm?: {
    overlay: Phaser.GameObjects.Rectangle;
    container: Phaser.GameObjects.Container;
    leave: () => void;
    cancel: () => void;
  };

  private heroSidebarCards: {
    index: number;
    characterId: string;
    bg: Phaser.GameObjects.Graphics;
    avatar?: MenuFigure;
    avatarLook?: string;
    glow?: Phaser.GameObjects.Image;
    nameText: Phaser.GameObjects.Text;
    classText: Phaser.GameObjects.Text;
    hitArea: Phaser.GameObjects.Rectangle;
    deleteBtn?: Phaser.GameObjects.Text;
    deleteHit?: Phaser.GameObjects.Rectangle;
    /** The party holds this player as this character: its card is marked (C9). */
    inParty: boolean;
    partyMarkBg: Phaser.GameObjects.Graphics;
    partyMarkText: Phaser.GameObjects.Text;
  }[] = [];

  private centerHeroContainer?: Phaser.GameObjects.Container;
  private sidebarContainer?: Phaser.GameObjects.Container;
  private sidebarCardsContainer?: Phaser.GameObjects.Container;
  private sidebarScrollY: number = 0;
  /** The cards' clip: its shape, its area on the stage and the render scale it was drawn at. */
  private sidebarMask?: {
    shape: Phaser.GameObjects.Graphics;
    area: { x: number; y: number; width: number; height: number };
    scale: number;
  };
  private unwatchScale?: () => void;
  private sidebarScrollbarGraphics?: Phaser.GameObjects.Graphics;
  private onSidebarWheel?: (pointer: Phaser.Input.Pointer, gameObjects: any, deltaX: number, deltaY: number) => void;
  private onSidebarDrag?: (pointer: Phaser.Input.Pointer) => void;
  private onSidebarPointerDown?: (pointer: Phaser.Input.Pointer) => void;

  constructor() {
    super({ key: "MainMenuScene" });
  }

  preload(): void {
    // the class figures: resident art (FS-C4JWH §A R4), and the heads of the characters already
    // read (FS-4X983 R28); one read afterwards fetches its heads on demand
    this.artGroups = withShownHeads(SCENE_ART.MainMenuScene, useGameStore.getState().characters, cachedArt(this));
    preloadArt(this, this.artGroups, { bar: () => drawTorchBar(this) });
    // the menu's music beside the art, so the torch bar counts it; skipped while still cached, as
    // it is coming back from character creation (FS-28DDG § Change: The menu's music, N4)
    preloadMusic(this, MENU_TRACK);
  }

  create(): void {
    // the main menu has no UI scene: its own player on the game's one sound manager, at the same SFX
    // level, for the delete confirm (FS-WDM0X § Change: Menu, dialog and notice sounds, M14)
    this.sounds = new UiSounds(sceneUiSoundStage(this), browserSfxStore, () => NO_WINDOWS);
    // the menu's music, played on from character creation (FS-28DDG § Change: The menu's music, N1, N2)
    playMenuMusic(this);
    // laid out on the 1080-wide stage, centred in whatever width the view has (FS-ZAJMH R11)
    centreStage(this.cameras.main);
    sharpenText(this);
    this.art = registerArt(this, this.artGroups);
    this.heads = onDemandArt(this, this.art);
    // the bone hand, pressed under a held left button, as in the worlds: the pointer is the game's
    // on the Bone & Soot menus too (FS-KYPQ9 § Change: The pressed hand, and the hand on the menus, P7)
    ensurePointerLook(this, this.art)?.base("hand");
    const width = STAGE_WIDTH;
    const height = LOGICAL_HEIGHT;

    // The Spire: a soot silhouette rising behind the title, edged in iron (Perfectly Centered)
    const spire = this.add.graphics();
    const sx = width / 2;
    const baseY = height + 20;
    const spireTopY = height * 0.12;
    const halfBase = 70;
    const halfMid = 26;
    spire.fillStyle(ui.well, 1);
    spire.beginPath();
    spire.moveTo(sx - halfBase, baseY);
    spire.lineTo(sx - halfMid, height * 0.42);
    spire.lineTo(sx, spireTopY);
    spire.lineTo(sx + halfMid, height * 0.42);
    spire.lineTo(sx + halfBase, baseY);
    spire.closePath();
    spire.fillPath();

    spire.lineStyle(1, ui.frame, 0.35);
    spire.beginPath();
    spire.moveTo(sx, spireTopY);
    spire.lineTo(sx - halfMid, height * 0.42);
    spire.lineTo(sx - halfBase, baseY);
    spire.strokePath();

    spire.fillStyle(ui.torch, 0.5);
    spire.fillCircle(sx + 6, height * 0.555, 2);

    // Drifting dust and bone glints on the soot, under a vignette; no pixel grid or scanlines.
    drawBackdrop(this, 120);

    // Main Title: the site's hero h1 on the canvas (blackletter, >= 28px). Bone lit from within:
    // a pool of bone light behind it, a soft bone glow, a vertical bone gradient fill and a hard
    // dark foot shadow, as globals.css "Atmosphere" draws it. Tracking is the site's 0.12em.
    const titleX = width / 2;
    const titleY = height * 0.16;
    addTorchPool(this, titleX, titleY, 720, 240, 0.9);
    const titleStyle: Phaser.Types.GameObjects.Text.TextStyle = {
      fontFamily: CANVAS_FONT.display,
      fontSize: "40px",
      fontStyle: "bold",
      color: toCss(ui.torch),
      letterSpacing: 5,
    };
    // The glow pass: the same words behind, casting only a blurred bone shadow.
    this.add
      .text(titleX, titleY, MENU_TITLE, { ...titleStyle, padding: { x: 32, y: 32 } })
      .setOrigin(0.5)
      .setShadow(0, 0, rgba(ui.torch, 0.35), 28, false, true);
    const titleText = this.add
      .text(titleX, titleY, MENU_TITLE, { ...titleStyle, padding: { x: 4, y: 4 } })
      .setOrigin(0.5)
      .setShadow(0, 2, rgba(ui.well, 0.6), 0, false, true);
    const titleFill = titleText.context.createLinearGradient(0, 0, 0, titleText.height);
    titleFill.addColorStop(0, toCss(ui.torchBright));
    titleFill.addColorStop(0.48, toCss(ui.torch));
    titleFill.addColorStop(1, toCss(mix(ui.torch, ui.well, 0.38)));
    titleText.setFill(titleFill);

    // Primary Start Game Button (body font): the bone CTA, the one torch in this view.
    this.buttonBg = this.add.graphics();

    const btnY = height / 2 + 55;
    const btnW = ENTER_BUTTON.width;
    const btnH = ENTER_BUTTON.height;

    this.startButtonText = this.add.text(titleX, btnY + btnH / 2, ENTER_LABEL, {
      fontFamily: CANVAS_FONT.body,
      fontSize: "16px",
      color: toCss(ui.faint),
      letterSpacing: 4,
    });
    this.startButtonText.setOrigin(0.5);

    const hitArea = this.add.rectangle(titleX, btnY + btnH / 2, btnW, btnH, ui.well, 0);

    hitArea.on("pointerover", () => {
      if (this.press) this.drawDelveButton("hover");
    });

    hitArea.on("pointerout", () => {
      if (this.press) this.drawDelveButton("idle");
    });

    hitArea.on("pointerdown", () => {
      if (this.press === "enter") this.handleStartGame();
      // down: the menu's own reconnect (FS-R6EYZ R15, R16)
      else if (this.press === "reconnect") socketManager.reconnectFromMenu();
    });

    this.drawDelveButton("disabled");

    // Gearing up happens where the player is rather than back in a menu: the gear and bag
    // overlay opens with I or B in any world with a body (FS-HRH2J; FS-29KSH §Requirements 30).

    // Connection Status indicator
    this.connectionStatusText = this.add.text(
      titleX,
      height / 2 + 185,
      "Kindling torch...",
      {
        fontFamily: CANVAS_FONT.body,
        fontSize: "11px",
        color: toCss(ui.label),
        letterSpacing: 1,
      },
    );
    this.connectionStatusText.setOrigin(0.5);

    // Socket Connection Status Handler
    const handleStatus = (status: ConnectionStatus) => {
      this.handleConnectionStatusChange(status, hitArea);
    };

    handleStatus(socketManager.getConnectionStatus());
    this.unsubscribeConnectionStatus = socketManager.onConnectionStatusChange(handleStatus);
    // come back to with the socket down (the disconnect notice, a boot that could not reach the
    // server): reconnect now; the status says how it goes (FS-R6EYZ R14)
    reconnectOnArrival(socketManager);

    // Queue Notification Listeners
    socketManager.setOnMessageError((info) => {
      if (info.action === ActionType.EnterHub) {
        this.showRefusal(info.message ?? "The way in is barred.");
      }
    });

    socketManager.on(
      ActionType.Find_Game,
      (payload: { in_queue?: boolean; queue_length?: number; max_players?: number }) => {
        console.log("Queue status received:", payload);
        if (payload.in_queue) {
          this.showQueuePopup(payload.queue_length || 1, payload.max_players || 2);
        }
      },
    );

    // Controls info (body font)
    const controlsText = this.add.text(
      width / 2,
      height - 60,
      MENU_CONTROLS,
      {
        fontFamily: CANVAS_FONT.body,
        fontSize: "11px",
        color: toCss(ui.muted),
        letterSpacing: 2,
      },
    );
    controlsText.setOrigin(0.5);

    // Version text (body font)
    const versionText = this.add.text(
      width / 2,
      height - 35,
      "v0.2 // THE BARROW-DEEP // FEW RETURN WHOLE",
      {
        fontFamily: CANVAS_FONT.body,
        fontSize: "9px",
        color: toCss(ui.faint),
        letterSpacing: 1,
      },
    );
    versionText.setOrigin(0.5);

    // Create Diablo-style Right Sidebar for Character Selection
    this.createHeroRightSidebar();
    this.refreshHeroSidebar();
    this.time.delayedCall(50, () => {
      this.refreshHeroSidebar();
    });
    this.loadRoster();

    // the party the roster is sent marks its character's card (FS-NCC9J §Change: Changing
    // character leaves the party, C9)
    this.unsubscribeParty = usePartyStore.subscribe((state, prev) => {
      if (state.party !== prev.party && this.sys?.settings?.active) this.refreshHeroSidebar();
    });

    this.listenForEnd();
  }

  /**
   * A stop, or the game's destroy while in the menu (the page unmounts), which skips SHUTDOWN: the
   * connection status is the socket's and outlives the game. What `shutdown` does asks no plugin.
   */
  private listenForEnd(): void {
    onSceneEnd(this, () => this.shutdown());
  }

  /**
   * Reads the member's characters from the server, carrying any local-only ones over once
   * (FS-BDA7X req 39-40), then redraws the roster and tells the player what the import dropped.
   */
  private loadRoster(): void {
    void useGameStore
      .getState()
      .loadCharacters()
      .then(() => {
        if (!this.sys?.settings?.active) return;
        const store = useGameStore.getState();
        this.createHeroRightSidebar();
        const notices = store.takeRosterNotices();
        if (notices.length > 0) this.showRefusal(notices.join("\n"));
        else if (store.rosterStatus === "unreachable") this.showRefusal(LEDGER_UNREACHABLE);
      });
  }

  private createHeroRightSidebar(): void {
    const width = STAGE_WIDTH;
    const panelW = 200;
    const panelH = 440;
    const panelX = width - panelW - 24;
    const panelY = 100;

    if (this.sidebarContainer) {
      // Portraits live in the cards container and go with it (MenuFigure stops on destroy).
      this.sidebarContainer.destroy();
    }
    // the old clip goes after the cards it masked, never under them
    this.sidebarMask?.shape.destroy();
    this.sidebarMask = undefined;
    this.sidebarContainer = this.add.container(0, 0);

    const characters = useGameStore.getState().characters;
    const numSlots = characters.length;

    // Sidebar Background Panel
    const sidebarBg = this.add.graphics();
    drawPanel(sidebarBg, panelX, panelY, panelW, panelH);
    sidebarBg.setInteractive(new Phaser.Geom.Rectangle(panelX, panelY, panelW, panelH), Phaser.Geom.Rectangle.Contains);
    this.sidebarContainer.add(sidebarBg);

    // Sidebar Header Title
    // A section title: iron bright, the site's h2 (structure, not a second torch).
    const headerText = this.add.text(panelX + panelW / 2, panelY + 22, "HEROES", {
      fontFamily: CANVAS_FONT.body,
      fontSize: "16px",
      color: toCss(ui.frameBright),
      letterSpacing: 4,
    });
    headerText.setOrigin(0.5);
    this.sidebarContainer.add(headerText);

    // Divider Line
    const div = this.add.graphics();
    drawRule(div, panelX + 16, panelX + panelW - 16, panelY + 40);
    this.sidebarContainer.add(div);

    // Viewport Geometry Mask for scrolling
    const maskY = panelY + 44;
    const maskH = panelH - 85;
    const maskW = panelW - 16;
    const maskX = panelX + 8;

    const maskShape = this.make.graphics({});
    this.sidebarMask = {
      shape: maskShape,
      area: { x: maskX, y: maskY, width: maskW, height: maskH },
      scale: viewport.renderScale,
    };
    this.shapeSidebarMask();
    // the clip lies on the backing px grid, so a new render scale alone redraws it
    this.unwatchScale ??= viewport.onChange((view) => {
      if (this.sidebarMask && view.renderScale !== this.sidebarMask.scale)
        this.shapeSidebarMask();
    });

    this.sidebarCardsContainer = this.add.container(0, 0);
    maskInView(this.sidebarCardsContainer, maskShape, this.cameras.main);
    this.sidebarContainer.add(this.sidebarCardsContainer);

    this.sidebarScrollbarGraphics = this.add.graphics();
    this.sidebarContainer.add(this.sidebarScrollbarGraphics);

    const cardW = panelW - 28;
    const cardH = 68;
    const gap = 10;
    const startY = maskY + 4;

    this.heroSidebarCards = [];

    for (let i = 0; i < numSlots; i++) {
      const char = characters[i];
      const y = startY + i * (cardH + gap);
      const centerX = panelX + 14 + cardW / 2;

      const bg = this.add.graphics();

      // The class's own baked sheet, head and shoulders, set by refreshHeroSidebar.
      const cls = (char.className || "warrior").toLowerCase();
      // the character's own layered figure, in its race, gender and appearance (FS-4X983 R31, R32)
      const avatar = this.art
        ? new MenuFigure(this, this.art, panelX + 36, y + 6, cls, { portrait: PORTRAIT, figure: menuChoices(char), fetch: this.heads })
        : undefined;

      const glow = addTorchPool(this, panelX + 36, y + cardH / 2 + 4, 76, 64, 0.55);

      const nameText = this.add.text(panelX + 64, y + 14, "", {
        fontFamily: CANVAS_FONT.body,
        fontSize: "13px",
        color: toCss(ui.text),
      });

      const classText = this.add.text(panelX + 64, y + 40, "", {
        fontFamily: CANVAS_FONT.body,
        fontSize: "10px",
        color: toCss(ui.label),
      });

      const hitArea = this.add.rectangle(centerX, y + cardH / 2, cardW, cardH, ui.well, 0);
      hitArea.setInteractive();

      // Delete mark: a plain serif cross, not an emoji.
      const deleteText = this.add.text(panelX + panelW - 28, y + 24, "\u00d7", {
        fontFamily: CANVAS_FONT.body,
        fontSize: "16px",
        color: toCss(ui.label),
      });
      deleteText.setOrigin(0.5);
      deleteText.setVisible(false);

      const deleteHit = this.add.rectangle(panelX + panelW - 28, y + 24, 22, 22, ui.well, 0);
      deleteHit.setVisible(false);

      // The party's mark, laid out and shown by refreshHeroSidebar (C9).
      const partyMarkBg = this.add.graphics();
      const partyMarkText = this.add
        .text(0, 0, ROSTER_PARTY_MARK, {
          fontFamily: CANVAS_FONT.body,
          fontSize: "9px",
          color: toCss(ui.label),
          letterSpacing: 1,
        })
        .setOrigin(0, 0)
        .setVisible(false);

      const cardObj = {
        index: i,
        characterId: char.id,
        cardH,
        bg,
        avatar,
        avatarLook: lookKey(cls, char),
        glow,
        nameText,
        classText,
        hitArea,
        deleteBtn: deleteText,
        deleteHit,
        inParty: false,
        partyMarkBg,
        partyMarkText,
      };

      this.sidebarCardsContainer.add([bg, glow]);
      if (avatar) this.sidebarCardsContainer.add(avatar.container);
      this.sidebarCardsContainer.add([
        nameText,
        classText,
        partyMarkBg,
        partyMarkText,
        hitArea,
        deleteText,
        deleteHit,
      ]);
      this.heroSidebarCards.push(cardObj);

      hitArea.on("pointerup", (pointer: Phaser.Input.Pointer) => {
        // a click, not a drag: 8 logical units, whatever the render scale (FS-ZAJMH R15)
        const dist =
          Phaser.Math.Distance.Between(pointer.downX, pointer.downY, pointer.upX, pointer.upY) /
          viewport.renderScale;
        if (dist < 8) {
          useGameStore.getState().selectCharacter(char.id);
          this.refreshHeroSidebar();
          // Picking a hero plays its attack once on the plinth (FS-2325V §F.2).
          this.centerFigure?.flourish();
        }
      });
    }

    const totalHeight = numSlots * (cardH + gap) + 8;

    if (this.onSidebarWheel) {
      this.input.off("pointerwheel", this.onSidebarWheel);
    }
    if (this.onSidebarDrag) {
      this.input.off("pointermove", this.onSidebarDrag);
    }
    if (this.onSidebarPointerDown) {
      this.input.off("pointerdown", this.onSidebarPointerDown);
    }

    let isDragging = false;
    let startDragY = 0;
    let startScrollY = 0;

    // the sidebar is laid out on the centred stage; Phaser's pointer.x/y are backing px (FS-ZAJMH R11, R15)
    this.onSidebarPointerDown = (pointer: Phaser.Input.Pointer) => {
      const at = stagePoint(this.cameras.main, pointer);
      if (at.x >= panelX && at.x <= panelX + panelW && at.y >= maskY && at.y <= maskY + maskH) {
        isDragging = true;
        startDragY = at.y;
        startScrollY = this.sidebarScrollY;
      }
    };
    this.input.on("pointerdown", this.onSidebarPointerDown);

    this.onSidebarWheel = (pointer: Phaser.Input.Pointer, _gameObjects: any, _deltaX: number, deltaY: number) => {
      const at = stagePoint(this.cameras.main, pointer);
      if (at.x >= panelX && at.x <= panelX + panelW && at.y >= panelY && at.y <= panelY + panelH) {
        const currentCount = useGameStore.getState().characters.length;
        const totH = currentCount * (cardH + gap) + 8;
        const maxScr = Math.max(0, totH - maskH);
        if (maxScr <= 0) return;
        this.sidebarScrollY = Phaser.Math.Clamp(this.sidebarScrollY + (deltaY > 0 ? 35 : -35), 0, maxScr);
        this.updateSidebarScrollPosition(maskY, maskH, panelX + panelW - 6, totH);
      }
    };
    this.input.on("pointerwheel", this.onSidebarWheel);

    this.onSidebarDrag = (pointer: Phaser.Input.Pointer) => {
      if (!isDragging || !pointer.isDown) {
        isDragging = false;
        return;
      }
      const currentCount = useGameStore.getState().characters.length;
      const totH = currentCount * (cardH + gap) + 8;
      const maxScr = Math.max(0, totH - maskH);
      if (maxScr <= 0) return;

      const dy = stagePoint(this.cameras.main, pointer).y - startDragY;
      this.sidebarScrollY = Phaser.Math.Clamp(startScrollY - dy, 0, maxScr);
      this.updateSidebarScrollPosition(maskY, maskH, panelX + panelW - 6, totH);
    };
    this.input.on("pointermove", this.onSidebarDrag);
    this.input.on("pointerup", () => {
      isDragging = false;
    });

    // Add Create Character Button at bottom of sidebar: an outline button, since ENTER THE TOWN is
    // this view's one bone CTA.
    const createBtnY = panelY + panelH - 32;
    const createBtnW = cardW;
    const createBtnH = 32;
    const createBtnX = panelX + panelW / 2;

    const createBtnBg = this.add.graphics();
    const createBtnText = this.add.text(createBtnX, createBtnY, "+ CREATE HERO", {
      fontFamily: CANVAS_FONT.body,
      fontSize: "11px",
      letterSpacing: 2,
    });
    createBtnText.setOrigin(0.5);
    const drawCreateBtn = (state: ButtonState) => {
      drawButton(
        createBtnBg,
        createBtnX - createBtnW / 2,
        createBtnY - createBtnH / 2,
        createBtnW,
        createBtnH,
        "secondary",
        state,
      );
      createBtnText.setColor(toCss(buttonTextColor("secondary", state)));
    };
    drawCreateBtn("idle");

    const createBtnHit = this.add
      .rectangle(createBtnX, createBtnY, createBtnW, createBtnH, ui.well, 0)
      .setInteractive();

    createBtnHit.on("pointerdown", () => {
      this.scene.start("CharacterCreationScene");
    });

    createBtnHit.on("pointerover", () => drawCreateBtn("hover"));
    createBtnHit.on("pointerout", () => drawCreateBtn("idle"));

    this.sidebarContainer.add([createBtnBg, createBtnText, createBtnHit]);
    this.updateSidebarScrollPosition(maskY, maskH, panelX + panelW - 6, totalHeight);
    this.refreshHeroSidebar();
  }

  private updateSidebarScrollPosition(maskY: number, maskH: number, trackX: number, totalHeight: number): void {
    if (this.sidebarCardsContainer) {
      this.sidebarCardsContainer.setY(-this.sidebarScrollY);
    }

    if (this.sidebarScrollbarGraphics) {
      this.sidebarScrollbarGraphics.clear();
      const maxScroll = Math.max(0, totalHeight - maskH);

      if (maxScroll > 0) {
        // Draw Scroll Track
        this.sidebarScrollbarGraphics.fillStyle(ui.well, 0.6);
        this.sidebarScrollbarGraphics.fillRect(trackX - 2, maskY, 4, maskH);

        // Draw Scroll Thumb
        const thumbH = Math.max(24, Math.floor((maskH / totalHeight) * maskH));
        const thumbY = maskY + (this.sidebarScrollY / maxScroll) * (maskH - thumbH);

        this.sidebarScrollbarGraphics.fillStyle(ui.frame, 0.8);
        this.sidebarScrollbarGraphics.fillRoundedRect(trackX - 2, thumbY, 4, thumbH, 2);
      }
    }
  }

  private refreshCenterHeroShowcase(): void {
    const store = useGameStore.getState();
    const activeChar = store.getActiveCharacter();
    const width = STAGE_WIDTH;
    const height = LOGICAL_HEIGHT;

    const centerX = width / 2;
    const centerY = height / 2 - 95;
    /** Where the hero's feet stand on the plinth. */
    const feetY = centerY + 26;

    if (this.centerHeroContainer) {
      this.centerHeroContainer.destroy();
      this.centerHeroContainer = undefined;
    }

    this.centerHeroContainer = this.add.container(centerX, centerY);
    this.centerHeroContainer.setDepth(15);

    if (activeChar) {
      const cls = (activeChar.className || "warrior").toLowerCase() as ClassKey;

      // The hero is the class's own baked sheet on a lit plinth, facing us (FS-2325V §F.1-F.3).
      // It outlives this container, so a refresh does not restart its idle.
      const look = lookKey(cls, activeChar);
      if (!this.centerFigure && this.art) {
        this.centerFigure = new MenuFigure(this, this.art, centerX, feetY, cls, {
          scale: HERO_SCALE,
          figure: menuChoices(activeChar),
          fetch: this.heads,
        });
        this.centerFigure.container.setDepth(14);
      } else if (this.centerFigure && this.centerFigureLook !== look) {
        this.centerFigure.setClass(cls, false, menuChoices(activeChar));
      }
      this.centerFigureLook = look;

      // Below the plinth's foot.
      const nameText = this.add.text(0, 86, activeChar.name.toUpperCase(), {
        fontFamily: CANVAS_FONT.body,
        fontSize: "16px",
        color: toCss(ui.text),
        fontStyle: "bold",
        stroke: toCss(ui.well),
        strokeThickness: 3,
      });
      nameText.setOrigin(0.5);

      // The title where the character has one, else the class name (FS-E1ZDG §K.40).
      const classLine = classLevelLine(cls, activeChar.specialization, activeChar.level);
      const classText = this.add.text(0, 106, classLine, {
        fontFamily: CANVAS_FONT.body,
        fontSize: "11px",
        color: toCss(ui.label),
        letterSpacing: 2,
      });
      classText.setOrigin(0.5);

      this.centerHeroContainer.add([nameText, classText]);
    } else if (store.rosterStatus !== "ready") {
      this.centerFigure?.destroy();
      this.centerFigure = undefined;
      this.centerFigureLook = undefined;

      // The roster is still being read, or could not be: an empty plinth that offers nothing,
      // so a player with heroes is never sent to make another.
      const glow = addTorchPool(this, 0, 26, 200, 100, 0.5);
      const waitText = this.add.text(
        0,
        0,
        store.rosterStatus === "unreachable" ? "THE LEDGER IS OUT OF REACH" : "READING THE LEDGER...",
        {
          fontFamily: CANVAS_FONT.body,
          fontSize: "12px",
          color: toCss(ui.label),
          letterSpacing: 2,
        },
      );
      waitText.setOrigin(0.5);
      this.centerHeroContainer.add([glow, waitText]);
    } else {
      this.centerFigure?.destroy();
      this.centerFigure = undefined;
      this.centerFigureLook = undefined;

      // An empty plinth: a pool of bone light and an iron ring, waiting for a hero.
      const glow = addTorchPool(this, 0, 26, 200, 100, 0.8);
      const pedestal = this.add.graphics();
      pedestal.lineStyle(1, ui.frame, 0.6);
      pedestal.strokeEllipse(0, 26, 90, 45);

      const emptyText = this.add.text(0, 0, "+ CREATE HERO", {
        fontFamily: CANVAS_FONT.body,
        fontSize: "13px",
        color: toCss(ui.text),
        letterSpacing: 2,
      });
      emptyText.setOrigin(0.5);

      const hit = this.add.rectangle(0, 0, 140, 80, ui.well, 0);
      hit.setInteractive();
      hit.on("pointerdown", () => {
        this.scene.start("CharacterCreationScene");
      });

      this.centerHeroContainer.add([glow, pedestal, emptyText, hit]);
    }
  }

  private refreshHeroSidebar(): void {
    const store = useGameStore.getState();
    const activeId = store.activeCharacterId;
    const characters = store.characters;
    const party = usePartyStore.getState().party;
    const selfId = useAuthStore.getState().memberInfo?.id;

    this.refreshCenterHeroShowcase();

    if (
      this.heroSidebarCards.length !== characters.length ||
      this.heroSidebarCards.some((card, i) => card.characterId !== characters[i].id)
    ) {
      this.createHeroRightSidebar();
      return;
    }

    const width = STAGE_WIDTH;
    const panelW = 200;
    const panelH = 440;
    const panelX = width - panelW - 24;
    const panelY = 100;
    const maskY = panelY + 44;
    const maskH = panelH - 85;
    const cardW = panelW - 28;
    const cardH = 68;
    const gap = 10;
    const startY = maskY + 4;
    const x = panelX + 14;
    const totalHeight = characters.length * (cardH + gap) + 8;

    this.heroSidebarCards.forEach((card, i) => {
      const char = characters[i];
      if (!char) return;
      const isSelected = char.id === activeId;
      const y = startY + i * (cardH + gap);

      card.hitArea.setPosition(panelX + 14 + cardW / 2, y + cardH / 2);
      card.hitArea.setSize(cardW, cardH);

      if (card.deleteBtn && card.deleteHit) {
        card.deleteBtn.setPosition(panelX + panelW - 28, y + 24);
        card.deleteHit.setPosition(panelX + panelW - 28, y + 24);
      }

      card.bg.clear();

      const cls = (char.className || "warrior").toLowerCase();
      if (card.avatar) {
        const look = lookKey(cls, char);
        if (card.avatarLook !== look) card.avatar.setClass(cls, false, menuChoices(char));
        card.avatarLook = look;
        card.avatar.container.setPosition(panelX + 36, y + 6);
      }

      card.nameText.setText(char.name).setPosition(panelX + 64, y + 14).setVisible(true);
      const progress = characterProgress(char);
      const capMark = atCap(progress) ? " · CAP" : "";
      card.classText
        .setText(`${classLevelLine(cls, char.specialization, char.level)}${capMark}`)
        .setPosition(panelX + 64, y + 40)
        .setVisible(true);

      if (card.deleteBtn && card.deleteHit) {
        card.deleteBtn.setVisible(true);
        card.deleteHit.setInteractive().setVisible(true);

        card.deleteHit.off("pointerdown");
        card.deleteHit.on("pointerdown", (e: Phaser.Input.Pointer) => {
          e.event.stopPropagation();
          if (confirmDeletion(char.name, { ask: (text) => confirm(text), play: (effect) => this.sounds?.play(effect) })) {
            // Deleted on the server (FS-BDA7X req 39); the card goes once it is gone there.
            useGameStore
              .getState()
              .deleteCharacter(char.id)
              .then(() => {
                if (this.sys?.settings?.active) this.createHeroRightSidebar();
              })
              .catch(() => {
                if (this.sys?.settings?.active) this.showRefusal(LEDGER_UNREACHABLE);
              });
          }
        });
      }

      drawPanel(card.bg, x, y, cardW, cardH, {
        raised: isSelected,
        alpha: isSelected ? 0.95 : 0.6,
      });
      // Each character's level and bar, from the gateway read (FS-BDA7X req 44).
      const barX = panelX + CARD_XP_BAR.left;
      drawXpBar(
        card.bg,
        barX,
        y + CARD_XP_BAR.y,
        x + cardW - CARD_XP_BAR.rightMargin - barX,
        CARD_XP_BAR.height,
        xpFraction(progress),
      );
      // Every portrait stands in a little torchlight; the chosen hero's burns brighter.
      card.glow?.setPosition(panelX + 36, y + cardH / 2 + 4).setAlpha(isSelected ? 1 : 0.55);

      card.inParty = inPartyAs(char, party, selfId);
      this.drawPartyMark(card, { x, y, width: cardW });
    });

    this.updateSidebarScrollPosition(maskY, maskH, panelX + panelW - 6, totalHeight);
  }

  /**
   * The party's mark on a card, or none (C9): two linked iron rings and "IN A PARTY" on a soot
   * plate with an iron hairline, centred across the card in its top band, the rings on the words'
   * ink midline (owner 2026-11-12: "無限符號跟in party文字 對齊一下中線 然後位置放在正中間"; `partyMarkLayout`).
   */
  private drawPartyMark(
    card: {
      inParty: boolean;
      partyMarkBg: Phaser.GameObjects.Graphics;
      partyMarkText: Phaser.GameObjects.Text;
    },
    at: { x: number; y: number; width: number },
  ): void {
    const g = card.partyMarkBg;
    g.clear();
    const words = card.partyMarkText;
    words.setVisible(card.inParty);
    if (!card.inParty) return;

    const { plate, rings, text } = partyMarkLayout(at, { width: words.width, inkMiddle: inkMiddleOf(words) });
    words.setPosition(text.x, text.y);
    g.fillStyle(ui.well, 0.85);
    g.fillRoundedRect(plate.x, plate.y, plate.width, plate.height, 3);
    g.lineStyle(1, ui.frame, 0.7);
    g.strokeRoundedRect(plate.x, plate.y, plate.width, plate.height, 3);
    g.lineStyle(1, ui.frameBright, 0.95);
    for (const ring of rings) g.strokeCircle(ring.x, ring.y, ring.r);
  }

  /**
   * Before entering as another character than the one the party holds this player as (C11):
   * "Entering as <name> will leave your party." with LEAVE PARTY and CANCEL over a soot veil that
   * takes every click. Cancel closes it and sends nothing; Leave party sends `enter_hub`, which the
   * server makes the switch (C7): the new character seated, the player out of their party as
   * `party_leave` takes them. No `party_leave` is sent first: from the roster no pod may hold the
   * party in its cache, where `party_leave` would be refused.
   */
  private showSwitchConfirm(text: string, enter: () => void): void {
    this.closeSwitchConfirm();
    const width = STAGE_WIDTH;
    const height = LOGICAL_HEIGHT;
    const { width: boxW, height: boxH, button } = SWITCH_CONFIRM;

    // over the whole view, however much wider than the stage it is; it takes the clicks
    const overlay = this.add
      .rectangle(width / 2, height / 2, LOGICAL_MAX_WIDTH, height, ui.well, 0.7)
      .setDepth(100)
      .setInteractive();
    const container = this.add.container(width / 2, height / 2).setDepth(101);

    const box = this.add.graphics();
    drawPanel(box, -boxW / 2, -boxH / 2, boxW, boxH, { alpha: 0.97 });
    const line = this.add
      .text(0, -28, text, {
        fontFamily: CANVAS_FONT.body,
        fontSize: "15px",
        color: toCss(ui.text),
        align: "center",
        wordWrap: { width: boxW - 48 },
      })
      .setOrigin(0.5);
    container.add([box, line]);

    const confirm = {
      overlay,
      container,
      leave: () => {
        this.closeSwitchConfirm();
        enter();
      },
      cancel: () => this.closeSwitchConfirm(),
    };
    const buttons = [
      { label: SWITCH_LEAVE_LABEL, tone: "secondary" as const, x: -button.width / 2 - 10, act: confirm.leave },
      { label: SWITCH_CANCEL_LABEL, tone: "cancel" as const, x: button.width / 2 + 10, act: confirm.cancel },
    ];
    for (const b of buttons) {
      const y = boxH / 2 - 26 - button.height / 2;
      const bg = this.add.graphics();
      const label = this.add
        .text(b.x, y, b.label, {
          fontFamily: CANVAS_FONT.body,
          fontSize: "12px",
          letterSpacing: 2,
        })
        .setOrigin(0.5);
      const draw = (state: ButtonState) => {
        drawButton(bg, b.x - button.width / 2, y - button.height / 2, button.width, button.height, b.tone, state);
        label.setColor(toCss(buttonTextColor(b.tone, state)));
      };
      draw("idle");
      const hit = this.add
        .rectangle(b.x, y, button.width, button.height, ui.well, 0)
        .setInteractive();
      hit.on("pointerover", () => draw("hover"));
      hit.on("pointerout", () => draw("idle"));
      hit.on("pointerup", b.act);
      container.add([bg, label, hit]);
    }
    this.switchConfirm = confirm;
  }

  private closeSwitchConfirm(): void {
    if (!this.switchConfirm) return;
    this.switchConfirm.overlay.destroy();
    this.switchConfirm.container.destroy();
    this.switchConfirm = undefined;
  }

  private handleStartGame(): void {
    const store = useGameStore.getState();

    // Until the roster is read, an empty one is not known to be empty.
    if (store.rosterStatus === "loading") return;
    if (store.rosterStatus !== "ready") {
      this.showRefusal(LEDGER_UNREACHABLE);
      this.loadRoster();
      return;
    }

    const activeChar = store.getActiveCharacter();
    if (!activeChar) {
      this.scene.start("CharacterCreationScene");
      return;
    }

    // Pressing start leads to the hub, not to a queue. Delving is started from
    // inside the hub by talking to an NPC (I-29KSH-6). FS-29KSH §Requirements 34.
    // The server seats by the character's id (FS-BDA7X req 41). Entering from the menu is always
    // an arrival, the same hub session included (FS-PQ2TW R7): the kept place goes first.
    const enter = () => {
      forgetPlace();
      // the last character's quests go; the seat's quest list is this one's (FS-VHYYH R19, R28)
      useQuestStore.getState().clear();
      socketManager.sendMessage(ActionType.EnterHub, enterHubPayload(activeChar));
    };

    // Another character than the one the party holds this player as leaves the party: asked
    // first, or refused while the party's run is under way (FS-NCC9J §Change: Changing character
    // leaves the party, C10-C12).
    const choice = entryChoice(
      activeChar,
      usePartyStore.getState().party,
      useAuthStore.getState().memberInfo?.id,
    );
    if (choice.kind === "refused") {
      this.showRefusal(choice.text);
      return;
    }
    if (choice.kind === "confirm") {
      this.showSwitchConfirm(choice.text, enter);
      return;
    }
    enter();
  }

  private handleConnectionStatusChange(
    status: ConnectionStatus,
    hitArea: Phaser.GameObjects.Rectangle
  ): void {
    if (!this.sys?.settings?.active) return;

    const view = menuConnectionView(status);
    this.press = view.press;

    if (this.startButtonText && this.connectionStatusText) {
      if (view.press) hitArea.setInteractive();
      else hitArea.disableInteractive();
      this.startButtonText.setText(view.label);
      this.connectionStatusText.setText(view.line);
      this.connectionStatusText.setColor(toCss(ui[view.tone]));
      this.drawDelveButton(view.press ? "idle" : "disabled");
    }
  }

  private drawDelveButton(state: ButtonState): void {
    if (!this.cameras || !this.cameras.main) return;
    const width = STAGE_WIDTH;
    const titleX = width / 2;
    const btnW = ENTER_BUTTON.width;
    const btnH = ENTER_BUTTON.height;
    const btnX = titleX - btnW / 2;
    const btnY = LOGICAL_HEIGHT / 2 + 55;

    if (this.buttonBg) drawButton(this.buttonBg, btnX, btnY, btnW, btnH, "primary", state);
    this.startButtonText?.setColor(toCss(buttonTextColor("primary", state)));
  }

  /**
   * Shows why the way in was refused.
   *
   * A refusal the player cannot see is a button that does nothing: pressing
   * start and having the menu sit there is the worst reading of a full hub.
   * FS-29KSH §Requirements 32.
   */
  private showRefusal(message: string): void {
    this.refusalText?.destroy();

    const width = STAGE_WIDTH;
    const height = LOGICAL_HEIGHT;

    this.refusalText = this.add
      .text(width / 2, height / 2 + 150, message, {
        fontFamily: CANVAS_FONT.body,
        fontSize: "14px",
        color: toCss(ui.danger),
        backgroundColor: toCss(ui.well),
        padding: { x: 16, y: 10 },
        align: "center",
      })
      .setOrigin(0.5)
      .setDepth(200);

    this.time.delayedCall(5000, () => {
      this.refusalText?.destroy();
      this.refusalText = undefined;
    });
  }

  private showQueuePopup(queueLength: number, maxPlayers: number = 2): void {
    if (this.queuePopupActive) {
      if (this.queuePeopleText) {
        this.queuePeopleText.setText(`Players gathered: ${queueLength}/${maxPlayers}`);
      }
      return;
    }
    this.queuePopupActive = true;

    const width = STAGE_WIDTH;
    const height = LOGICAL_HEIGHT;

    // over the whole view, however much wider than the stage it is
    this.queueOverlay = this.add.rectangle(
      width / 2,
      height / 2,
      LOGICAL_MAX_WIDTH,
      height,
      ui.well,
      0.7
    );
    this.queueOverlay.setDepth(100);

    this.queuePopupContainer = this.add.container(width / 2, height / 2);
    this.queuePopupContainer.setDepth(101);

    const boxW = 320;
    const boxH = 160;
    const boxBg = this.add.graphics();
    drawPanel(boxBg, -boxW / 2, -boxH / 2, boxW, boxH, { alpha: 0.97 });

    this.queueTitle = this.add.text(0, -40, "GATHERING THE DELVE", {
      fontFamily: CANVAS_FONT.body,
      fontSize: "18px",
      color: toCss(ui.text),
    });
    this.queueTitle.setOrigin(0.5);

    this.queuePeopleText = this.add.text(
      0,
      0,
      `Players gathered: ${queueLength}/${maxPlayers}`,
      {
        fontFamily: CANVAS_FONT.body,
        fontSize: "14px",
        color: toCss(ui.label),
      }
    );
    this.queuePeopleText.setOrigin(0.5);

    const cancelBtn = this.add.text(0, 45, "[ LEAVE THE GATHERING ]", {
      fontFamily: CANVAS_FONT.body,
      fontSize: "12px",
      color: toCss(buttonTextColor("cancel", "idle")),
    });
    cancelBtn.setOrigin(0.5);
    cancelBtn.setInteractive();

    cancelBtn.on("pointerdown", () => {
      // leave_queue alone cancels (FS-K2HKP §Requirements 30)
      socketManager.sendMessage(ActionType.LeaveQueue, {});
      this.closeQueuePopup();
    });

    this.queuePopupContainer.add([boxBg, this.queueTitle, this.queuePeopleText, cancelBtn]);
  }

  private closeQueuePopup(): void {
    if (this.queueOverlay) {
      this.queueOverlay.destroy();
      this.queueOverlay = undefined;
    }
    if (this.queuePopupContainer) {
      this.queuePopupContainer.destroy();
      this.queuePopupContainer = undefined;
    }
    this.queuePopupActive = false;
  }

  /**
   * Draws the cards' clip on the backing px grid of the render scale now (`fillMaskArea`), so its
   * edge rows and columns let the cards through as Phaser 3.90's multisampled stencil did
   * (ADR-0057 §Masks, as the chat's clip). The clip is in stage units, drawn through the camera;
   * the camera's scroll is kept on the same grid (`keepOnPixelGrid`), so the stage's grid is the
   * screen's. Redrawn in place for a new render scale alone, the mask staying laid.
   */
  private shapeSidebarMask(): void {
    if (!this.sidebarMask) return;
    const { shape, area } = this.sidebarMask;
    this.sidebarMask.scale = viewport.renderScale;
    shape.clear();
    // a mask's colour is never drawn, only its alpha: any opaque token
    fillMaskArea(shape, area, ui.text, this.sidebarMask.scale);
  }

  private shutdown(): void {
    this.unwatchScale?.();
    this.unwatchScale = undefined;
    if (this.unsubscribeConnectionStatus) {
      this.unsubscribeConnectionStatus();
      this.unsubscribeConnectionStatus = undefined;
    }
    if (this.centerHeroContainer) {
      this.centerHeroContainer.destroy();
      this.centerHeroContainer = undefined;
    }
    // The scene instance outlives this visit; its figures do not.
    this.centerFigure?.destroy();
    this.centerFigure = undefined;
    this.centerFigureLook = undefined;
    this.heroSidebarCards = [];
    if (this.sidebarContainer) {
      this.sidebarContainer.destroy();
      this.sidebarContainer = undefined;
    }
    this.sidebarMask?.shape.destroy();
    this.sidebarMask = undefined;
    this.closeQueuePopup();
    this.unsubscribeParty?.();
    this.unsubscribeParty = undefined;
    this.closeSwitchConfirm();
  }
}

/** What a character read says of its looks beyond its class (FS-KHVYR), any of it absent. */
interface ReadLooks {
  race?: string;
  gender?: string;
  appearance?: { hairstyle?: number; hairColour?: number; skinShade?: number };
}

/** A character's choices, as a menu figure draws them (FS-4X983 R22, R32). */
const menuChoices = (char: ReadLooks): MenuChoices => ({ race: char.race, gender: char.gender, appearance: char.appearance });

/** One string per figure a card or the hero draws: a new one re-dresses it. */
const lookKey = (cls: string, char: ReadLooks): string => {
  const a = char.appearance;
  return [cls, char.race, char.gender, a?.hairstyle, a?.hairColour, a?.skinShade].join(":");
};
