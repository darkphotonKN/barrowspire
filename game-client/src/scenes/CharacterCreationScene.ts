import * as Phaser from "phaser";
import { palette, toCss, CANVAS_FONT } from "@/utils/canvasPalette";
import { CLASS_LORE, ClassKey, type ClassStats } from "@/data/classLore";
import type { Gender } from "@/data/classDefaults";
import { useGameStore } from "@/stores/gameStore";
import { apiClient } from "@/utils/api";
import { creationRefusal } from "@/characters/entry";
import { onDemandArt, preloadArt, registerArt } from "@/render/art/phaser";
import { ensurePointerLook } from "@/render/cursors";
import type { ArtLibrary } from "@/render/art/library";
import { MENU_FACING, MenuFigure } from "@/render/art/menuFigure";
import { DIRECTION_ORDER } from "@/render/art/manifest";
import { SCENE_ART } from "@/render/art/sceneArt";
import { drawTorchBar } from "@/ui/torchBar";
import { MENU_TRACK, playMenuMusic } from "@/audio/menuMusic";
import { preloadMusic } from "@/audio/worldMusic";
import {
  buttonTextColor,
  drawBackdrop,
  drawButton,
  drawPanel,
  sharpenText,
  type ButtonState,
  type ButtonTone,
} from "@/ui/menuChrome";
import { CLASS_ORDER, classCardRects, loreStatRows, type CardRect } from "@/ui/classSelect";
import { APPEARANCE_PICKS, CreatorDraft, type AppearancePick } from "@/ui/creatorDraft";
import { bonusWording, raceCardRects } from "@/ui/raceSelect";
import { STAGE_WIDTH, centreStage } from "@/render/viewport";

/** The menus wear the site's Bone & Soot (design-guideline "UI Chrome"). */
const ui = palette.menu;

/** The class on the plinth, of the baked frame: as large as §F.3 allows. */
const PREVIEW_SCALE = 1.5;

/** Each step's header (FS-KHVYR R26, R27). */
const STEP_TITLE = { class: "SELECT YOUR CLASS", race: "CHOOSE YOUR PEOPLE" } as const;

/** The race card area while the catalogue is read, and when it could not be (Edge States). */
const CATALOGUE_LOADING = "Reading the ledger...";
const CATALOGUE_OUT_OF_REACH = "The ledger is out of reach.";

/** Step 2's preview turns one facing on this often, through all eight (R27). */
const TURN_MS = 800;

const GENDERS: readonly [Gender, string][] = [
  ["male", "MALE"],
  ["female", "FEMALE"],
];

/** A card picked by a press: a class, a race or a gender. */
interface SelectCard {
  container: Phaser.GameObjects.Container;
  bg: Phaser.GameObjects.Graphics;
  w: number;
  h: number;
}

/**
 * How a chosen card is marked: the bone inlay is the view's torch (the class card, the race card),
 * one per view; a lesser pick on the same view (the gender) is iron-outlined stone, as the
 * secondary buttons are (design-guideline "UI Chrome").
 */
type CardMark = "torch" | "iron";

/** A stone button the scene redraws: dimmed while it cannot act yet. */
interface StoneButton {
  setDisabled(disabled: boolean): void;
}

/**
 * Character creation in two steps (FS-KHVYR §F): step 1 is the class screen as it always was, step 2
 * the race, the gender, the appearance and the name. One scene, a container per step, the figure
 * shared by both, turning on step 2.
 */
export class CharacterCreationScene extends Phaser.Scene {
  /** The hero being forged; a new one each visit. */
  private draft = new CreatorDraft();

  // Step 1: the class cards.
  private classCards = new Map<ClassKey, SelectCard>();

  private art?: ArtLibrary;
  private previewFigure?: MenuFigure;

  private titleText?: Phaser.GameObjects.Text;
  /** Step 1's pieces and step 2's: one shows at a time, and a hidden one takes no presses. */
  private classStep?: Phaser.GameObjects.Container;
  private raceStep?: Phaser.GameObjects.Container;

  /** Step 2: the race cards, drawn again each time the catalogue answers. */
  private raceCards?: Phaser.GameObjects.Container;
  private raceCardBgs = new Map<string, SelectCard>();
  private catalogueText?: Phaser.GameObjects.Text;
  private retryButton?: Phaser.GameObjects.Container;
  private raceTitleText?: Phaser.GameObjects.Text;
  private raceBonusText?: Phaser.GameObjects.Text;
  private raceLoreText?: Phaser.GameObjects.Text;
  private genderBgs = new Map<Gender, SelectCard>();
  /** The appearance pickers, shown once the catalogue gives the race's counts. */
  private pickers?: Phaser.GameObjects.Container;
  private pickerTexts = new Map<AppearancePick, Phaser.GameObjects.Text>();
  /** Step 2's turning preview, stopped on step 1 and with the scene. */
  private turning?: Phaser.Time.TimerEvent;
  private confirmButton?: StoneButton;

  private loreTitleText?: Phaser.GameObjects.Text;
  private loreDescText?: Phaser.GameObjects.Text;
  private loreWeaponText?: Phaser.GameObjects.Text;

  private statTitleText?: Phaser.GameObjects.Text;
  private statBarGraphics?: Phaser.GameObjects.Graphics;
  private statTexts: Phaser.GameObjects.Text[] = [];

  private nameText?: Phaser.GameObjects.Text;
  /** Why the last creation was refused (a spaced or taken name, the ledger out of reach). */
  private refusalText?: Phaser.GameObjects.Text;
  /** A creation is on its way to the server; a second press waits for it. */
  private creating = false;
  private panelContentX: number = 582;
  private panelContentY: number = 125;

  constructor() {
    super({ key: "CharacterCreationScene" });
  }

  init(): void {
    this.creating = false;
    this.draft = new CreatorDraft();
    this.classCards = new Map();
    this.raceCardBgs = new Map();
    this.genderBgs = new Map();
    this.pickerTexts = new Map();
    this.turning = undefined;
    this.statTexts = [];
  }

  preload(): void {
    // the class figures: resident art only (FS-C4JWH §A R4); the draft it shows starts at its race's
    // defaults, whose heads are resident, and a hairstyle picked later is fetched on demand (FS-4X983 R28)
    preloadArt(this, SCENE_ART.CharacterCreationScene, {
      bar: () => drawTorchBar(this),
    });
    // the menu's music, skipped while still cached from the main menu (FS-28DDG § Change: The menu's music, N4)
    preloadMusic(this, MENU_TRACK);
  }

  create(): void {
    // the menu's music, played on from the main menu (FS-28DDG § Change: The menu's music, N1, N2)
    playMenuMusic(this);
    // laid out on the 1080-wide stage, centred in whatever width the view has (FS-ZAJMH R11)
    centreStage(this.cameras.main);
    sharpenText(this);
    this.art = registerArt(this, SCENE_ART.CharacterCreationScene);
    // the bone hand, pressed under a held left button, as in the worlds: the pointer is the game's
    // on the Bone & Soot menus too (FS-KYPQ9 § Change: The pressed hand, and the hand on the menus, P7)
    ensurePointerLook(this, this.art)?.base("hand");
    const width = STAGE_WIDTH;

    // Soot with drifting dust and bone glints, under a vignette (Bone & Soot menu chrome).
    drawBackdrop(this, 90);

    // Header Title: the step's own.
    this.titleText = this.add
      .text(width / 2, 38, STEP_TITLE.class, {
        fontFamily: CANVAS_FONT.body,
        fontSize: "24px",
        color: toCss(ui.torch),
        letterSpacing: 4,
      })
      .setOrigin(0.5);

    this.add
      .text(width / 2, 68, "FORGE YOUR HERO", {
        fontFamily: CANVAS_FONT.body,
        fontSize: "12px",
        color: toCss(ui.accent),
        letterSpacing: 2,
      })
      .setOrigin(0.5);

    // The figure stands on its plinth through both steps: the chosen class's sheet.
    this.createCharacterPreviewArea();

    // Step 1: the class screen (R26), its name row gone to step 2.
    this.classStep = this.add.container(0, 0);
    this.createClassSelectorPanel();
    this.createLoreAndStatsPanel();
    this.createClassStepButtons();

    // Step 2: race, gender, appearance and name (R27).
    this.raceStep = this.add.container(0, 0);
    this.createRaceArea();
    this.createRacePanel();
    this.createGenderPick();
    this.createAppearancePickers();
    this.createNameInputArea();
    this.createRaceStepButtons();

    // Between the name and the buttons: why a creation was refused.
    this.refusalText = this.add
      .text(width / 2, 588, "", {
        fontFamily: CANVAS_FONT.body,
        fontSize: "13px",
        color: toCss(ui.danger),
        align: "center",
      })
      .setOrigin(0.5);

    // Initial Refresh: the default class stands ready; only a pick plays the attack.
    this.updateClassSelection(this.draft.className, false);
    this.showStep();
    void this.readCatalogue();
  }

  private createClassSelectorPanel(): void {
    // Every class the server seats, each on its own card down the left (FS-MAMHR §G.30).
    const rects = classCardRects(CLASS_ORDER.length);

    CLASS_ORDER.forEach((key, idx) => {
      const lore = CLASS_LORE[key];
      const card = this.selectCard(
        rects[idx],
        lore.name,
        () => this.draft.className === key,
        () => this.updateClassSelection(key),
        { sub: lore.englishTitle },
      );
      this.classStep?.add(card.container);
      this.classCards.set(key, card);
    });
  }

  /** A card's face: the chosen one raised, with the bone inlay, or the iron outline for `iron`. */
  private renderCardBg(
    bg: Phaser.GameObjects.Graphics,
    w: number,
    h: number,
    isSelected: boolean,
    mark: CardMark = "torch",
  ): void {
    bg.clear();
    drawPanel(bg, 0, 0, w, h, { raised: isSelected, alpha: isSelected ? 0.95 : 0.6 });
    if (!isSelected) return;
    if (mark === "torch") {
      // The chosen class or race is marked like the site's active nav: a thin bone inlay.
      bg.lineStyle(1, ui.torch, 0.7);
      bg.lineBetween(8, h - 8.5, w - 8, h - 8.5);
    } else {
      // A lesser pick: the bright iron outline of a secondary button, no bone.
      bg.lineStyle(1, ui.frameBright, 0.9);
      bg.strokeRoundedRect(2.5, 2.5, w - 5, h - 5, 4);
    }
  }

  private createCharacterPreviewArea(): void {
    // The class's layered figure on a lit plinth, facing us, bareheaded at ×1.5 so the face and hair
    // the player picks show (FS-2325V §F.1-F.3, FS-4X983 R34), in the class's default picks until
    // step 2 sets its own. Feet stand where the old pedestal sat.
    const centerX = 460;
    const feetY = 350;
    if (!this.art) return;
    this.previewFigure = new MenuFigure(this, this.art, centerX, feetY, this.draft.className, {
      scale: PREVIEW_SCALE,
      figure: {},
      bareheaded: true,
      fetch: onDemandArt(this, this.art),
    });
  }

  private createLoreAndStatsPanel(): void {
    this.panelContentX = 650;
    this.panelContentY = 110;
    const textWrapWidth = 370;

    // Class Lore Header Title
    this.loreTitleText = this.add.text(this.panelContentX, this.panelContentY, "", {
      fontFamily: CANVAS_FONT.body,
      fontSize: "18px",
      color: toCss(ui.text),
      letterSpacing: 2,
    });

    // Weapon & Primary Stat
    this.loreWeaponText = this.add.text(this.panelContentX, this.panelContentY + 30, "", {
      fontFamily: CANVAS_FONT.body,
      fontSize: "11px",
      color: toCss(ui.accent),
      letterSpacing: 1,
    });

    // Description Paragraph (Wrapped cleanly inside panel)
    this.loreDescText = this.add.text(this.panelContentX, this.panelContentY + 56, "", {
      fontFamily: CANVAS_FONT.body,
      fontSize: "14px",
      color: toCss(ui.text),
      wordWrap: { width: textWrapWidth },
      lineSpacing: 5,
    });

    // Stats Section Title
    this.statTitleText = this.add.text(this.panelContentX, this.panelContentY + 140, "CLASS ATTRIBUTES", {
      fontFamily: CANVAS_FONT.body,
      fontSize: "11px",
      color: toCss(ui.frameBright),
      letterSpacing: 2,
    });

    // Stats Bar Graphics & Text Elements
    this.statBarGraphics = this.add.graphics();

    this.classStep?.add([
      this.loreTitleText,
      this.loreWeaponText,
      this.loreDescText,
      this.statTitleText,
      this.statBarGraphics,
    ]);
  }

  /** `picked` is a player's click: the class then plays its attack once (FS-2325V §F.2). */
  private updateClassSelection(key: ClassKey, picked = true): void {
    const changed = key !== this.draft.className;
    this.draft.pickClass(key);

    // Update Class Selector Buttons visual state
    this.classCards.forEach((item, k) => {
      this.renderCardBg(item.bg, item.w, item.h, k === key);
    });

    // The plinth shows the picked class's baked sheet.
    if (picked && changed) this.dressPreview(true);
    else if (picked) this.previewFigure?.flourish();

    // Update Lore Text
    const lore = CLASS_LORE[key];
    if (this.loreTitleText) {
      this.loreTitleText.setText(lore.name);
      this.loreTitleText.setFontFamily(CANVAS_FONT.body);
    }
    if (this.loreWeaponText) {
      this.loreWeaponText.setText(`WEAPON: ${lore.weaponType}  |  STAT: ${lore.primaryStat}`);
      this.loreWeaponText.setFontFamily(CANVAS_FONT.body);
    }
    if (this.loreDescText) {
      this.loreDescText.setText(lore.description);
      this.loreDescText.setFontFamily(CANVAS_FONT.body);
    }

    // Dynamically position stat title & stat bars below description
    if (this.loreDescText && this.statTitleText) {
      const descBottomY = this.loreDescText.y + this.loreDescText.height;
      const statsTitleY = Math.max(this.panelContentY + 125, descBottomY + 16);
      this.statTitleText.setPosition(this.panelContentX, statsTitleY);
    }

    // Draw Stat Bars
    this.renderStatBars(lore.stats);
  }

  private renderStatBars(stats: ClassStats): void {
    if (!this.statBarGraphics || !this.statTitleText) return;

    const g = this.statBarGraphics;
    g.clear();

    // Destroy previous stat text labels
    this.statTexts.forEach((txt) => txt.destroy());
    this.statTexts = [];

    const contentX = this.panelContentX;
    const contentY = this.statTitleText.y + 22;
    const barW = 180;
    const barH = 9;
    const rowH = 19;

    this.statBarGraphics.setPosition(0, 0);

    // The class's own resource is named by its kind, in the HUD's colour (FS-8AY7S req 21).
    loreStatRows(stats).forEach((row, i) => {
      const y = contentY + i * rowH;

      const lbl = this.add.text(contentX, y - 2, row.label, {
        fontFamily: CANVAS_FONT.body,
        fontSize: "11px",
        color: toCss(ui.label),
      });
      this.statTexts.push(lbl);
      this.classStep?.add(lbl);

      if (row.pips !== undefined) {
        // Parry charges are studs, as on the run's HUD: one per charge the class can hold.
        const pipGap = 6;
        const pipW = Math.floor((barW - pipGap * (row.pips - 1)) / row.pips);
        for (let p = 0; p < row.pips; p++) {
          const px = contentX + 55 + p * (pipW + pipGap);
          g.fillStyle(row.color, 0.85);
          g.fillRoundedRect(px, y, pipW, barH, 3);
          g.lineStyle(1, ui.frame, 0.5);
          g.strokeRoundedRect(px + 0.5, y + 0.5, pipW - 1, barH - 1, 3);
        }
      } else {
        // A carved well with an iron hairline; the fill rounded to match.
        g.fillStyle(ui.well, 0.7);
        g.fillRoundedRect(contentX + 55, y, barW, barH, 3);
        const fillW = row.fill * barW;
        if (fillW >= 2) {
          g.fillStyle(row.color, 0.85);
          g.fillRoundedRect(contentX + 55, y, fillW, barH, Math.min(3, fillW / 2));
        }
        g.lineStyle(1, ui.frame, 0.5);
        g.strokeRoundedRect(contentX + 55.5, y + 0.5, barW - 1, barH - 1, 3);
      }

      const valTxt = this.add.text(contentX + 55 + barW + 10, y - 2, `${row.value}`, {
        fontFamily: CANVAS_FONT.body,
        fontSize: "11px",
        color: toCss(ui.text),
      });
      this.statTexts.push(valTxt);
      this.classStep?.add(valTxt);
    });
  }

  private createNameInputArea(): void {
    const width = STAGE_WIDTH;
    const y = 490;

    const label = this.add
      .text(width / 2, y, "HERO NAME", {
        fontFamily: CANVAS_FONT.body,
        fontSize: "13px",
        color: toCss(ui.label),
        letterSpacing: 2,
      })
      .setOrigin(0.5);

    // Input Background Box
    const boxW = 340;
    const boxH = 46;
    const boxX = width / 2 - boxW / 2;
    const boxY = y + 16;

    const inputBg = this.add.graphics();
    drawPanel(inputBg, boxX, boxY, boxW, boxH, { raised: true });

    // Displayed Name Text
    this.nameText = this.add
      .text(width / 2 - 40, boxY + boxH / 2, this.draft.name, {
        fontFamily: CANVAS_FONT.body,
        fontSize: "18px",
        color: toCss(ui.text),
      })
      .setOrigin(0.5);

    // Make Box Clickable for Prompt Input: a typed name is kept through race and gender (R32).
    const hitArea = this.add
      .rectangle(boxX + boxW / 2, boxY + boxH / 2, boxW, boxH, ui.well, 0)
      .setInteractive();

    hitArea.on("pointerdown", () => {
      const input = prompt("Enter your Hero Name:", this.draft.name);
      if (input !== null) this.draft.typeName(input);
      this.nameText?.setText(this.draft.name);
    });

    // Randomize Name Button: a word, not an emoji. It rolls from the chosen race and gender.
    const diceBtnX = boxX + boxW - 42;
    const diceBtnY = boxY + boxH / 2;
    const diceText = this.add
      .text(diceBtnX, diceBtnY, "REROLL", {
        fontFamily: CANVAS_FONT.body,
        fontSize: "11px",
        color: toCss(ui.accent),
        letterSpacing: 2,
      })
      .setOrigin(0.5)
      .setInteractive();
    diceText.on("pointerover", () => diceText.setColor(toCss(ui.torch)));
    diceText.on("pointerout", () => diceText.setColor(toCss(ui.accent)));

    diceText.on("pointerdown", () => {
      this.draft.reroll();
      this.nameText?.setText(this.draft.name);
    });

    this.raceStep?.add([label, inputBg, this.nameText, hitArea, diceText]);
  }

  /** Step 1's buttons: CANCEL to the main menu, NEXT to step 2 (R26). */
  private createClassStepButtons(): void {
    const width = STAGE_WIDTH;
    const y = 620;

    // Next Button: the bone CTA, the one torch in this view; it goes on to step 2.
    const confirmW = 240;
    const confirmX = width / 2 - confirmW / 2 + 100;
    this.stoneButton(this.classStep, confirmX, y, confirmW, 50, "NEXT", "primary", 15, () => {
      this.draft.next();
      this.showStep();
    });

    // Back Button: ash grey, it backs out.
    const backX = width / 2 - confirmW / 2 - 130;
    this.stoneButton(this.classStep, backX, y, 160, 50, "CANCEL", "cancel", 14, () =>
      this.scene.start("MainMenuScene"),
    );
  }

  /** Step 2's buttons: BACK to step 1 with the class kept, CONFIRM CREATION (R27, R30). */
  private createRaceStepButtons(): void {
    const width = STAGE_WIDTH;
    const y = 620;

    const confirmW = 240;
    const confirmX = width / 2 - confirmW / 2 + 100;
    this.confirmButton = this.stoneButton(
      this.raceStep,
      confirmX,
      y,
      confirmW,
      50,
      "CONFIRM CREATION",
      "primary",
      15,
      () => this.handleConfirmCreation(),
    );

    const backX = width / 2 - confirmW / 2 - 130;
    this.stoneButton(this.raceStep, backX, y, 160, 50, "BACK", "cancel", 14, () => this.handleBack());
  }

  /** BACK waits for a hero on its way: its answer, a refusal or the menu, belongs to step 2. */
  private handleBack(): void {
    if (this.creating) return;
    this.draft.back();
    this.showStep();
  }

  /** The step the draft is on: its container shown, its title up, any old refusal gone. */
  private showStep(): void {
    const onClass = this.draft.step === "class";
    this.classStep?.setVisible(onClass);
    this.raceStep?.setVisible(!onClass);
    this.titleText?.setText(STEP_TITLE[this.draft.step]);
    this.refusalText?.setText("");
    if (onClass) {
      this.dressPreview(false);
      this.stopTurning();
    } else {
      this.renderRaceStep();
      this.startTurning();
    }
  }

  /**
   * The plinth figure, bareheaded (FS-4X983 R34): on step 2 the hero as picked; on step 1 the class
   * in its own default picks.
   */
  private dressPreview(flourish: boolean): void {
    const { step, className, race, gender, appearance } = this.draft;
    if (step === "race") {
      this.previewFigure?.setClass(className, flourish, { race, gender, appearance: { ...appearance } });
    } else {
      this.previewFigure?.setClass(className, flourish, {});
    }
  }

  /** Step 2's preview turns through the eight facings, one every {@link TURN_MS} (R27). */
  private startTurning(): void {
    if (this.turning || !this.previewFigure) return;
    let at = DIRECTION_ORDER.indexOf(MENU_FACING);
    this.turning = this.time.addEvent({
      delay: TURN_MS,
      loop: true,
      callback: () => {
        at = (at + 1) % DIRECTION_ORDER.length;
        this.previewFigure?.setFacing(DIRECTION_ORDER[at]);
      },
    });
  }

  /** Step 1's figure faces the viewer, as it always has. */
  private stopTurning(): void {
    this.turning?.remove();
    this.turning = undefined;
    this.previewFigure?.setFacing(MENU_FACING);
  }

  /**
   * The catalogue, read once per visit and again on RETRY (R28). The answer goes to this visit's
   * draft only: one that comes back after the player left is dropped.
   */
  private readCatalogue(): Promise<void> {
    const draft = this.draft;
    return apiClient
      .listRaces()
      .then((races) => draft.catalogueRead(races))
      // a refused read, or an answer the draft could not take in: out of reach either way
      .catch(() => draft.catalogueFailed())
      .then(() => {
        if (draft === this.draft && this.sys.settings.active) this.renderRaceStep();
      });
  }

  /** The race card column's place for its loading and out-of-reach states. */
  private createRaceArea(): void {
    const [{ x, w }] = classCardRects(1);
    this.raceCards = this.add.container(0, 0);
    this.catalogueText = this.add
      .text(x + w / 2, 250, "", {
        fontFamily: CANVAS_FONT.body,
        fontSize: "13px",
        color: toCss(ui.label),
        align: "center",
        wordWrap: { width: w },
      })
      .setOrigin(0.5);
    this.retryButton = this.add.container(0, 0);
    this.stoneButton(this.retryButton, x + w / 2 - 60, 280, 120, 40, "RETRY", "secondary", 13, () =>
      this.retryCatalogue(),
    );
    this.raceStep?.add([this.raceCards, this.catalogueText, this.retryButton]);
  }

  /** RETRY: the ledger shown as being read, and the catalogue asked for again. */
  private retryCatalogue(): Promise<void> {
    this.draft.retry();
    this.renderRaceStep();
    return this.readCatalogue();
  }

  /** The chosen race's name, bonus and lore, where step 1 has the class's (R27). */
  private createRacePanel(): void {
    const x = 650;
    const wrap = 370;
    this.raceTitleText = this.add.text(x, 110, "", {
      fontFamily: CANVAS_FONT.body,
      fontSize: "18px",
      color: toCss(ui.text),
      letterSpacing: 2,
    });
    this.raceBonusText = this.add.text(x, 140, "", {
      fontFamily: CANVAS_FONT.body,
      fontSize: "12px",
      color: toCss(ui.accent),
      letterSpacing: 1,
      wordWrap: { width: wrap },
    });
    this.raceLoreText = this.add.text(x, 166, "", {
      fontFamily: CANVAS_FONT.body,
      fontSize: "14px",
      color: toCss(ui.text),
      wordWrap: { width: wrap },
      lineSpacing: 5,
    });
    this.raceStep?.add([this.raceTitleText, this.raceBonusText, this.raceLoreText]);
  }

  /** Male · Female, under the plinth (R27): it changes the body and nothing else. */
  private createGenderPick(): void {
    const w = 100;
    const h = 34;
    const gap = 12;
    const left = 460 - w - gap / 2;
    GENDERS.forEach(([gender, label], i) => {
      const card = this.selectCard(
        { x: left + i * (w + gap), y: 420, w, h },
        label,
        () => this.draft.gender === gender,
        () => {
          this.draft.pickGender(gender);
          this.renderRaceStep();
        },
        { centred: true },
      );
      this.genderBgs.set(gender, card);
      this.raceStep?.add(card.container);
    });
    this.renderGenderBgs();
  }

  /**
   * Hairstyle, Hair colour, Skin shade in the panel under the lore (R27): each a label between
   * two iron steppers, stepping through the chosen race's count and wrapping.
   */
  private createAppearancePickers(): void {
    const x = 650;
    const w = 370;
    const step = 34;
    this.pickers = this.add.container(0, 0);
    this.pickers.add(
      this.add.text(x, 296, "APPEARANCE", {
        fontFamily: CANVAS_FONT.body,
        fontSize: "13px",
        color: toCss(ui.label),
        letterSpacing: 2,
      }),
    );
    APPEARANCE_PICKS.forEach((pick, i) => {
      const y = 320 + i * 42;
      const press = (by: 1 | -1) => () => {
        this.draft.stepAppearance(pick, by);
        this.renderRaceStep();
      };
      this.stoneButton(this.pickers, x, y, step, step, "<", "secondary", 14, press(-1));
      this.stoneButton(this.pickers, x + w - step, y, step, step, ">", "secondary", 14, press(1));
      const label = this.add
        .text(x + w / 2, y + step / 2, "", {
          fontFamily: CANVAS_FONT.body,
          fontSize: "14px",
          color: toCss(ui.text),
          letterSpacing: 1,
        })
        .setOrigin(0.5);
      this.pickers?.add(label);
      this.pickerTexts.set(pick, label);
    });
    this.raceStep?.add(this.pickers);
  }

  /** The chosen gender in iron: the race card holds step 2's bone. */
  private renderGenderBgs(): void {
    this.genderBgs.forEach((item, gender) =>
      this.renderCardBg(item.bg, item.w, item.h, gender === this.draft.gender, "iron"),
    );
  }

  /** Step 2 as the draft has it: the catalogue's state, the cards, the panel, gender and name. */
  private renderRaceStep(): void {
    const draft = this.draft;
    const { catalogue } = draft;

    this.catalogueText?.setText(
      catalogue === "loading" ? CATALOGUE_LOADING : catalogue === "failed" ? CATALOGUE_OUT_OF_REACH : "",
    );
    this.retryButton?.setVisible(catalogue === "failed");
    this.renderRaceCards();

    const race = draft.chosenRace();
    this.raceTitleText?.setText(race?.name.toUpperCase() ?? "");
    this.raceBonusText?.setText(race ? bonusWording(race.bonus) : "");
    this.raceLoreText?.setText(race?.lore ?? "");
    if (this.raceBonusText && this.raceLoreText) {
      this.raceLoreText.setY(this.raceBonusText.y + this.raceBonusText.height + 12);
    }

    this.renderGenderBgs();
    this.pickerTexts.forEach((text, pick) => text.setText(draft.appearanceLabel(pick)));
    this.pickers?.setVisible(!!race);
    if (draft.step === "race") this.dressPreview(false);
    this.nameText?.setText(draft.name);
    // CONFIRM waits for the catalogue, and sends nothing without it (Edge States).
    this.confirmButton?.setDisabled(!race);
  }

  /** One card per race the catalogue answers, in its order; drawn again when it answers. */
  private renderRaceCards(): void {
    const races = this.draft.catalogue === "ready" ? this.draft.races : [];
    const shown = [...this.raceCardBgs.keys()];
    if (shown.length !== races.length || shown.some((id, i) => id !== races[i].id)) {
      this.raceCards?.removeAll(true);
      this.raceCardBgs.clear();
      const rects = raceCardRects(races.length);
      races.forEach((race, i) => {
        const card = this.selectCard(
          rects[i],
          race.name.toUpperCase(),
          () => this.draft.race === race.id,
          () => {
            this.draft.pickRace(race.id);
            this.renderRaceStep();
          },
        );
        this.raceCards?.add(card.container);
        this.raceCardBgs.set(race.id, card);
      });
    }
    this.raceCardBgs.forEach((item, id) =>
      this.renderCardBg(item.bg, item.w, item.h, id === this.draft.race),
    );
  }

  /**
   * A stone card that is picked by a press, as the class cards always were: a lighter face on
   * hover, and the bone inlay once chosen. A class card carries its English title under its name;
   * a race card its name alone; a gender toggle its word, centred.
   */
  private selectCard(
    { x, y, w, h }: CardRect,
    label: string,
    chosen: () => boolean,
    onPick: () => void,
    { sub, centred = false }: { sub?: string; centred?: boolean } = {},
  ): SelectCard {
    const container = this.add.container(x, y);
    const bg = this.add.graphics();
    container.add(bg);
    const style = (fontSize: string) => ({
      fontFamily: CANVAS_FONT.body,
      fontSize,
      color: toCss(ui.text),
      letterSpacing: 2,
    });
    if (centred) container.add(this.add.text(w / 2, h / 2, label, style("13px")).setOrigin(0.5));
    else if (sub === undefined) container.add(this.add.text(18, h / 2, label, style("18px")).setOrigin(0, 0.5));
    else {
      container.add(this.add.text(18, 16, label, style("18px")));
      container.add(
        this.add.text(18, 44, sub, {
          fontFamily: CANVAS_FONT.body,
          fontSize: "11px",
          color: toCss(ui.label),
        }),
      );
    }
    const hitArea = this.add.rectangle(w / 2, h / 2, w, h, ui.well, 0).setInteractive();
    container.add(hitArea);
    this.renderCardBg(bg, w, h, chosen());

    hitArea.on("pointerdown", onPick);
    hitArea.on("pointerover", () => {
      if (chosen()) return;
      bg.clear();
      drawPanel(bg, 0, 0, w, h, { raised: true, alpha: 0.8 });
    });
    hitArea.on("pointerout", () => {
      if (!chosen()) this.renderCardBg(bg, w, h, false);
    });
    return { container, bg, w, h };
  }

  /** A beveled stone button with its label and hover glow (menu chrome, FS-2325V §F.4), in `parent`. */
  private stoneButton(
    parent: Phaser.GameObjects.Container | undefined,
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    tone: ButtonTone,
    fontSize: number,
    onPress: () => void,
  ): StoneButton {
    const bg = this.add.graphics();
    const text = this.add
      .text(x + w / 2, y + h / 2, label, {
        fontFamily: CANVAS_FONT.body,
        fontSize: `${fontSize}px`,
        letterSpacing: 2,
      })
      .setOrigin(0.5);
    let disabled = false;
    const draw = (state: ButtonState) => {
      const shown = disabled ? "disabled" : state;
      drawButton(bg, x, y, w, h, tone, shown);
      text.setColor(toCss(buttonTextColor(tone, shown)));
    };
    draw("idle");

    const hit = this.add
      .rectangle(x + w / 2, y + h / 2, w, h, ui.well, 0)
      .setInteractive();
    hit.on("pointerdown", onPress);
    hit.on("pointerover", () => draw("hover"));
    hit.on("pointerout", () => draw("idle"));
    parent?.add([bg, text, hit]);

    return {
      setDisabled: (d) => {
        disabled = d;
        draw("idle");
      },
    };
  }

  /**
   * The hero is made on the server (FS-BDA7X req 39, FS-KHVYR R30); the menu is only reached once
   * it exists. A refusal (a spaced or taken name, a refused hero, the ledger out of reach) keeps
   * the player on step 2 to try again. Without the catalogue nothing is sent.
   */
  private async handleConfirmCreation(): Promise<void> {
    const outcome = this.draft.confirm();
    if (outcome.kind === "refuse") {
      this.refusalText?.setText(outcome.line);
      return;
    }
    if (outcome.kind === "hold" || this.creating) return;
    this.creating = true;
    this.refusalText?.setText("");

    try {
      await useGameStore
        .getState()
        .createCharacter(outcome.name, outcome.className, outcome.choices);
    } catch (err) {
      this.creating = false;
      if (this.sys.settings.active) this.refusalText?.setText(creationRefusal(err));
      return;
    }
    if (this.sys.settings.active) this.scene.start("MainMenuScene");
  }
}
