import * as Phaser from "phaser";
import { palette, toCss, CANVAS_FONT } from "@/utils/canvasPalette";
import { CLASS_LORE, ClassKey, type ClassStats } from "@/data/classLore";
import { classDefaults } from "@/data/classDefaults";
import { randomName } from "@/data/raceNames";
import { useGameStore } from "@/stores/gameStore";
import { creationRefusal } from "@/characters/entry";
import { preloadArt, registerArt } from "@/render/art/phaser";
import { ensurePointerLook } from "@/render/cursors";
import type { ArtLibrary } from "@/render/art/library";
import { MenuFigure } from "@/render/art/menuFigure";
import { SCENE_ART } from "@/render/art/sceneArt";
import { drawTorchBar } from "@/ui/torchBar";
import {
  buttonTextColor,
  drawBackdrop,
  drawButton,
  drawPanel,
  sharpenText,
  type ButtonState,
} from "@/ui/menuChrome";
import { CLASS_ORDER, classCardRects, loreStatRows } from "@/ui/classSelect";
import { STAGE_WIDTH, centreStage } from "@/render/viewport";

/** The menus wear the site's Bone & Soot (design-guideline "UI Chrome"). */
const ui = palette.menu;

/** The class on the plinth, of the baked frame: as large as §F.3 allows. */
const PREVIEW_SCALE = 1.5;

/** A name is one word, so a whisper's "@Name" finds all of it (FS-KCQ06 R18). */
export const NAME_ONE_WORD = "A hero's name is one word.";

/** Any whitespace, as the server's `unicode.IsSpace` counts it (U+3000, NBSP and U+0085 too). */
const WHITESPACE = /[\s\u0085]/;

export class CharacterCreationScene extends Phaser.Scene {
  private selectedClassKey: ClassKey = "warrior";
  private characterName: string = "";

  // UI Components
  private classButtonsMap: Map<
    ClassKey,
    {
      container: Phaser.GameObjects.Container;
      bg: Phaser.GameObjects.Graphics;
      titleText: Phaser.GameObjects.Text;
      subText: Phaser.GameObjects.Text;
      hitArea: Phaser.GameObjects.Rectangle;
      w: number;
      h: number;
    }
  > = new Map();

  private art?: ArtLibrary;
  private previewFigure?: MenuFigure;

  private loreTitleText?: Phaser.GameObjects.Text;
  private loreDescText?: Phaser.GameObjects.Text;
  private loreWeaponText?: Phaser.GameObjects.Text;

  private statTitleText?: Phaser.GameObjects.Text;
  private statBarGraphics?: Phaser.GameObjects.Graphics;
  private statTexts: Phaser.GameObjects.Text[] = [];

  private nameText?: Phaser.GameObjects.Text;
  private nameInputBg?: Phaser.GameObjects.Graphics;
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
    this.selectedClassKey = "warrior";
    this.characterName = this.getRandomNameForClass("warrior");
  }

  preload(): void {
    // the class figures: resident art only (FS-C4JWH §A R4)
    preloadArt(this, SCENE_ART.CharacterCreationScene, {
      bar: () => drawTorchBar(this),
    });
  }

  create(): void {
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

    // Header Title
    this.add
      .text(width / 2, 38, "SELECT YOUR CLASS", {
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

    // 1. Create Class Selector Buttons (Left Panel)
    this.createClassSelectorPanel();

    // 2. Create Character Graphics Preview (Center Area)
    this.createCharacterPreviewArea();

    // 3. Create Lore & Stats Panel (Right Panel)
    this.createLoreAndStatsPanel();

    // 4. Create Name Input Area (Bottom Panel)
    this.createNameInputArea();

    // 5. Create Footer Action Buttons (Confirm / Back)
    this.createActionButtons();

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
    this.updateClassSelection(this.selectedClassKey, false);
  }

  /** A Human name of the class's old gender (FS-KHVYR R32, R10), until step 2 picks race and gender. */
  private getRandomNameForClass(key: ClassKey): string {
    return randomName("human", classDefaults(key).gender);
  }

  private createClassSelectorPanel(): void {
    // Every class the server seats, each on its own card down the left (FS-MAMHR §G.30).
    const rects = classCardRects(CLASS_ORDER.length);

    CLASS_ORDER.forEach((key, idx) => {
      const { x, y, w: btnW, h: btnH } = rects[idx];
      const container = this.add.container(x, y);

      const bg = this.add.graphics();
      container.add(bg);

      const lore = CLASS_LORE[key];
      const titleText = this.add.text(18, 16, lore.name, {
        fontFamily: CANVAS_FONT.body,
        fontSize: "18px",
        color: toCss(ui.text),
        letterSpacing: 2,
      });

      const subText = this.add.text(18, 44, lore.englishTitle, {
        fontFamily: CANVAS_FONT.body,
        fontSize: "11px",
        color: toCss(ui.label),
      });

      const hitArea = this.add.rectangle(btnW / 2, btnH / 2, btnW, btnH, ui.well, 0);
      hitArea.setInteractive();

      container.add([titleText, subText, hitArea]);

      hitArea.on("pointerdown", () => {
        this.updateClassSelection(key);
      });

      hitArea.on("pointerover", () => {
        if (this.selectedClassKey !== key) {
          bg.clear();
          drawPanel(bg, 0, 0, btnW, btnH, { raised: true, alpha: 0.8 });
        }
      });

      hitArea.on("pointerout", () => {
        if (this.selectedClassKey !== key) {
          this.renderClassButtonBg(bg, btnW, btnH, false);
        }
      });

      this.classButtonsMap.set(key, { container, bg, titleText, subText, hitArea, w: btnW, h: btnH });
    });
  }

  private renderClassButtonBg(
    bg: Phaser.GameObjects.Graphics,
    w: number,
    h: number,
    isSelected: boolean
  ): void {
    bg.clear();
    drawPanel(bg, 0, 0, w, h, { raised: isSelected, alpha: isSelected ? 0.95 : 0.6 });
    if (isSelected) {
      // The chosen class is marked like the site's active nav: a thin bone inlay.
      bg.lineStyle(1, ui.torch, 0.7);
      bg.lineBetween(8, h - 8.5, w - 8, h - 8.5);
    }
  }

  private createCharacterPreviewArea(): void {
    // The class's own baked sheet on a lit plinth, facing us: exactly what will walk in the run
    // (FS-2325V §F.1-F.3). Feet stand where the old pedestal sat.
    const centerX = 460;
    const feetY = 350;
    if (!this.art) return;
    this.previewFigure = new MenuFigure(this, this.art, centerX, feetY, this.selectedClassKey, {
      scale: PREVIEW_SCALE,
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
  }

  /** `picked` is a player's click: the class then plays its attack once (FS-2325V §F.2). */
  private updateClassSelection(key: ClassKey, picked = true): void {
    const changed = key !== this.selectedClassKey;
    this.selectedClassKey = key;

    // Update Class Selector Buttons visual state
    this.classButtonsMap.forEach((item, k) => {
      this.renderClassButtonBg(item.bg, item.w, item.h, k === key);
    });

    // The plinth shows the picked class's baked sheet.
    if (picked && changed) this.previewFigure?.setClass(key);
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

    // Refresh Random Name for new class
    this.characterName = this.getRandomNameForClass(key);
    this.nameText?.setText(this.characterName);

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
    });
  }

  private createNameInputArea(): void {
    const width = STAGE_WIDTH;
    const y = 490;

    this.add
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

    this.nameInputBg = this.add.graphics();
    drawPanel(this.nameInputBg, boxX, boxY, boxW, boxH, { raised: true });

    // Displayed Name Text
    this.nameText = this.add
      .text(width / 2 - 40, boxY + boxH / 2, this.characterName, {
        fontFamily: CANVAS_FONT.body,
        fontSize: "18px",
        color: toCss(ui.text),
      })
      .setOrigin(0.5);

    // Make Box Clickable for Prompt Input
    const hitArea = this.add
      .rectangle(boxX + boxW / 2, boxY + boxH / 2, boxW, boxH, ui.well, 0)
      .setInteractive();

    hitArea.on("pointerdown", () => {
      const input = prompt("Enter your Hero Name:", this.characterName);
      if (input !== null && input.trim().length > 0) {
        this.characterName = input.trim().substring(0, 16);
        this.nameText?.setText(this.characterName);
      }
    });

    // Randomize Name Button: a word, not an emoji.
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
      this.characterName = this.getRandomNameForClass(this.selectedClassKey);
      this.nameText?.setText(this.characterName);
    });
  }

  private createActionButtons(): void {
    const width = STAGE_WIDTH;
    const y = 620;

    // Confirm Button: the bone CTA, the one torch in this view; it commits the hero.
    const confirmW = 240;
    const confirmH = 50;
    const confirmX = width / 2 - confirmW / 2 + 100;
    this.stoneButton(confirmX, y, confirmW, confirmH, "CONFIRM CREATION", "primary", 15, () =>
      this.handleConfirmCreation(),
    );

    // Back Button: ash grey, it backs out.
    const backW = 160;
    const backH = 50;
    const backX = width / 2 - confirmW / 2 - 130;
    this.stoneButton(backX, y, backW, backH, "CANCEL", "cancel", 14, () =>
      this.scene.start("MainMenuScene"),
    );
  }

  /** A beveled stone button with its label and hover glow (menu chrome, FS-2325V §F.4). */
  private stoneButton(
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    tone: "primary" | "cancel",
    fontSize: number,
    onPress: () => void,
  ): void {
    const bg = this.add.graphics();
    const text = this.add
      .text(x + w / 2, y + h / 2, label, {
        fontFamily: CANVAS_FONT.body,
        fontSize: `${fontSize}px`,
        letterSpacing: 2,
      })
      .setOrigin(0.5);
    const draw = (state: ButtonState) => {
      drawButton(bg, x, y, w, h, tone, state);
      text.setColor(toCss(buttonTextColor(tone, state)));
    };
    draw("idle");

    const hit = this.add
      .rectangle(x + w / 2, y + h / 2, w, h, ui.well, 0)
      .setInteractive();
    hit.on("pointerdown", onPress);
    hit.on("pointerover", () => draw("hover"));
    hit.on("pointerout", () => draw("idle"));
  }

  /**
   * The hero is made on the server (FS-BDA7X req 39); the menu is only reached once it exists.
   * A refusal (a taken name, the ledger out of reach) keeps the player here to try again.
   */
  private async handleConfirmCreation(): Promise<void> {
    if (!this.characterName || this.characterName.trim().length === 0) {
      alert("Please enter a valid hero name.");
      return;
    }
    if (WHITESPACE.test(this.characterName)) {
      this.refusalText?.setText(NAME_ONE_WORD);
      return;
    }
    if (this.creating) return;
    this.creating = true;
    this.refusalText?.setText("");

    try {
      await useGameStore.getState().createCharacter(this.characterName, this.selectedClassKey);
    } catch (err) {
      this.creating = false;
      if (this.sys.settings.active) this.refusalText?.setText(creationRefusal(err));
      return;
    }
    if (this.sys.settings.active) this.scene.start("MainMenuScene");
  }
}
