import * as Phaser from "phaser";
import { UI_SCENE } from "@/components/uiSceneLifecycle";
import { browserMusicStore, storedMusicLevel } from "@/audio/musicSetting";
import { GameplaySounds } from "@/audio/gameplaySounds";
import { browserSfxStore } from "@/audio/sfxSetting";
import { letGoOfGameField } from "@/components/gameFocus";
import { sceneUiSoundStage } from "@/audio/uiSounds";
import { relayoutOn, viewport } from "@/render/viewport";
import { lentFullscreen } from "@/ui/gameFullscreen";
import { HudCorner } from "@/ui/HudCorner";
import { showMenuPanel } from "@/ui/menuPanel";
import { showDialogueCard } from "@/ui/npcDialogue";
import { openOptionsPanel } from "@/ui/optionsPanel";
import { mountPartyPanel } from "@/ui/PartyPanel";
import { rectsMeet, type Rect } from "@/ui/partyPanelLayout";
import { mountPartyInvitePrompt } from "@/ui/PartyInvitePrompt";
import { mountPartyReadyCheck } from "@/ui/PartyReadyCheck";
import { mountPartyFrames } from "@/ui/PartyFrames";
import { liveArt, registerArt } from "@/render/art/phaser";
import { RESIDENT_ART } from "@/render/art/sceneArt";
import type { ArtLibrary } from "@/render/art/library";
import { uiBridgeOf, type UiBridge, type World } from "@/ui/uiBridge";
import { UiCornerRow } from "@/ui/uiSceneCorner";
import { UiDialogueSlot, handKeys } from "@/ui/uiSceneDialogue";
import { UiMenuSlot } from "@/ui/uiSceneMenu";
import { UiNoticeLayer, drawNotice } from "@/ui/uiSceneNotices";
import { sayQuestNotices } from "@/ui/questNotices";
import { QuestNoticeHold, holdQuestNotices } from "@/ui/questNoticeHold";
import { drawQuestBanner } from "@/ui/QuestBanner";
import { UiQuestBannerSlot, hearQuestBanners } from "@/ui/uiSceneQuestBanner";
import { hearQuestReady } from "@/ui/questReadyChime";
import { UiPartySlot, partyPanelWiring, partyPromptWiring, type PartyPieces } from "@/ui/uiSceneParty";
import { UiScenePointer } from "@/ui/uiScenePointer";
import { UiGearSlot, type GearKey } from "@/ui/uiSceneGear";
import { UiDestroyConfirm } from "@/ui/uiSceneDestroy";
import { showDestroyConfirm } from "@/ui/DestroyConfirm";
import { UiTreeSlot } from "@/ui/uiSceneTree";
import { mountPassiveTree } from "@/ui/PassiveTreeOverlay";
import { UiBookSlot, type BookOthers } from "@/ui/uiSceneBook";
import { mountClassBook } from "@/ui/ClassBookPanel";
import { passiveTreeCommands } from "@/ui/passiveTreeCommands";
import { UiQuestLogSlot } from "@/ui/uiSceneQuests";
import { mountQuestLog } from "@/ui/QuestLogPanel";
import { mountQuestTracker } from "@/ui/QuestTracker";
import { UiQuestTrackerSlot } from "@/ui/uiSceneTracker";
import { createQuestTrackStore } from "@/stores/questTrackStore";
import { useGameStore } from "@/stores/gameStore";
import { questLogCommands } from "@/ui/questLogCommands";
import { QUEST_LOG_KEY } from "@/ui/questLogKey";
import { socketManager } from "@/utils/class/SocketManager";
import { isTextEntry } from "@/ui/partyPanelLayout";
import { mountGearPieces } from "@/ui/gearPieces";
import { UiControlsSlot, UiRecordSlot, type OpenWindows } from "@/ui/uiSceneRecord";
import { SettlementRecord } from "@/ui/SettlementRecord";
import { mountControlsPiece } from "@/ui/controlsPiece";
import { ControlsBadge } from "@/ui/ControlsBadge";
import { UiControlsBadge } from "@/ui/uiSceneControlsBadge";
import { recordAnchor } from "@/ui/resolvedRow";
import { mountInterfaceSounds } from "@/ui/uiSceneSounds";
import { UiMailboxSlot } from "@/ui/uiSceneMailbox";
import { mountMailbox } from "@/ui/mailboxHud";
import { hudPieces, mountHud } from "@/ui/hudPieces";
import { UiChatSlot } from "@/ui/uiSceneChat";
import { isLinkPress } from "@/ui/linkPress";
import { mountChat } from "@/ui/chatPiece";
import { LoreLines } from "@/ui/loreLine";
import { mountLore } from "@/ui/uiSceneLore";
import { LoreDust } from "@/render/effects/loreDust";
import { UiWaresSlot } from "@/ui/uiSceneWares";
import { UiNoticeBoardSlot } from "@/ui/uiSceneNoticeBoard";
import { mountNoticeBoard, noticeBoardWarmer } from "@/ui/NoticeBoardPanel";
import { questsPort } from "./questPort";
import { UiPickSlot } from "@/ui/uiSceneOffering";
import { PickPanel } from "@/ui/PickPanel";
import { UiTutorialSlot } from "@/ui/uiSceneTutorial";
import { showTutorialCard } from "@/ui/TutorialCard";
import { useTutorialStore } from "@/stores/tutorialStore";
import { WaresPanel } from "@/ui/WaresPanel";
import { PurseReader } from "@/ui/purse";
import { apiClient } from "@/utils/api";
import { onSceneEnd } from "./sceneEnd";

/**
 * The UI scene's keys (R17, R18, A2 R31): Esc, its own outright; Enter, 1–3 and ←/→, the menu's while
 * it is open; E, Enter and 1–4, the dialogue card's while it is shown (a field's E is heard on its key
 * event instead, FS-6J5F3 §B R15). 4 is the card's alone: no world binds it, and the menu has no fourth
 * row (the owner's quests browser check, 2026-12-11).
 */
interface MenuKeyObjects {
  esc: Phaser.Input.Keyboard.Key;
  enter: Phaser.Input.Keyboard.Key;
  numbers: Phaser.Input.Keyboard.Key[];
  left: Phaser.Input.Keyboard.Key;
  right: Phaser.Input.Keyboard.Key;
  /** The notice board window's tabs' key, Daily and Weekly (FS-S7HGK §Change X22, W9; owner 2026-12-12). */
  tab: Phaser.Input.Keyboard.Key;
  /** The town's polled keys, standing only while the town is reported (§ Change: Phase 3, R56). */
  town?: TownKeyObjects;
}

/**
 * The town's E (its dialogue card's and its inventory's) and the gear's I, B and C, read once a frame
 * for the town, which polled them (§ Change: Phase 3, R56). Made as the town is reported and removed
 * as it leaves: Phaser 4.2.1 emits no `keydown-X` for a held key's auto-repeat while the scene holds a
 * Key for its code (KeyboardPlugin.update: `repeat = key.isDown`, the event only `if (!key || !repeat)`),
 * and a field's and the run's gear keys are heard on those events, repeat included.
 */
interface TownKeyObjects {
  e: Phaser.Input.Keyboard.Key;
  i: Phaser.Input.Keyboard.Key;
  b: Phaser.Input.Keyboard.Key;
  c: Phaser.Input.Keyboard.Key;
}

/** The keys a field and the run heard on key events, by the gear key each is (§ Change: Phase 3, R56). */
const EVENT_GEAR_KEYS: readonly (readonly [string, GearKey])[] = [
  ["keydown-I", "inventory"],
  ["keydown-B", "inventory"],
  ["keydown-C", "character"],
  ["keydown-Q", "close"],
  ["keydown-E", "equip"],
  ["keydown-F", "take"],
];

/**
 * The UI scene (FS-TQZ5J §A, ADR-0084): the one scene drawn over every world scene and under the
 * disconnect notice, holding the interface the worlds share. In the game's scene list after the
 * world scenes, so it is drawn over them and Phaser hands it a press first (R1, R7). Its life is the
 * worlds' reports through the UI bridge (`uiSceneLifecycle.ts`): launched on the first world entry,
 * never restarted by a switch, asleep outside the worlds, held under the notice (R2–R5). The game's
 * ViewportFit fits its camera and `fitGame` re-fits it, as every scene's (R6).
 *
 * The interface moves in piece by piece (FS-TQZ5J § Phases). It holds the game's interface sounds
 * (R22), the corner row, built for each world as it reports itself (R13), the one menu slot: the
 * ESC menu, OPTIONS and the run's Fall confirm, with Esc and the menu's keys (R16–R21), the town's
 * NPC dialogue card, drawn from the data the town shows, with its keys (A2 R29–R32), the worlds'
 * screen notices, on its own clock (A2 R33, R34), and the party pieces, built for each world (§ Change:
 * Phase 2: the party, R36). Its pointer stands beside
 * the worlds' as Amendment A1 says, for every piece it holds: a world's press stays the world's, a
 * press on a piece lets go of the game's text field, and every move reaches the world (R25–R27).
 *
 * A RESUME is not always a return to play. Return to menu under the disconnect notice resumes this
 * scene only to sleep it, Phaser's sleep taking a running scene only (`driveUiScene`'s hide), so it
 * hears RESUME then SLEEP back to back with no world up. A RESUME listener must not take it for the
 * world coming back: WAKE, with the next world's report, is that.
 */
export class UIScene extends Phaser.Scene {
  private corner?: UiCornerRow;
  private menu?: UiMenuSlot;
  private dialogue?: UiDialogueSlot;
  private party?: UiPartySlot;
  /** The gear overlay and the container view (FS-TQZ5J § Change: Phase 3, R50). */
  private gear?: UiGearSlot;
  /** The destroy confirm, asked from the gear overlay's trash; it owns the screen while open (FS-DQ0VV §C). */
  private confirm?: UiDestroyConfirm;
  /** The passive tree, built for each world (FS-8RZ51 §G R32–R37). */
  private tree?: UiTreeSlot;
  /** The class book, built for the run (FS-X2CMM §G R36–R39). */
  private book?: UiBookSlot;
  /** The quest log, built for each world (FS-VHYYH §G R48–R51). */
  private quests?: UiQuestLogSlot;
  /** The quest tracker, built for each world under its top-right column (FS-VHYYH §G, owner 2026-12-11). */
  private tracker?: UiQuestTrackerSlot;
  /** The quest notices waiting for an arrival card to leave (FS-VHYYH R57, owner 2026-12-11). */
  private noticeHold?: QuestNoticeHold;
  /** The run's controls panel (FS-TQZ5J § Change: Phase 3, R50, R56). */
  private controls?: UiControlsSlot;
  /** The run's settlement record (FS-TQZ5J § Change: Phase 3, R57). */
  private record?: UiRecordSlot;
  /** The run's controls badge, standing while its ability bar is live (FS-84N1G R3–R8; FS-Q18Q3 R42). */
  private badge?: UiControlsBadge;
  /** The chat window, built for each world (FS-TQZ5J § Change: Batch 6, R125). */
  private chat?: UiChatSlot;
  /** The run's wares panel, drawn from the run's data (FS-9JV5K §F R22). */
  private wares?: UiWaresSlot;
  /** The town's notice board window, read from the quest store (FS-S7HGK §Change: The notice board window). */
  private board?: UiNoticeBoardSlot;
  /** The run's pick at the Altar of Transferring Light, drawn from the run's data (FS-544VP §E R29). */
  private pick?: UiPickSlot;
  /** The tutorial card, over every piece; it owns the screen while it stands (FS-PG5A4 §A–§C). */
  private tutorial?: UiTutorialSlot;
  /** The resident art the party frames cut their busts from, registered as a bust is first cut. */
  private art?: ArtLibrary;
  private keys?: MenuKeyObjects;
  private pointer?: UiScenePointer<Phaser.Input.Pointer>;
  /**
   * A dialogue card stood through this scene's last frame and has not been taken down since: a field's
   * E heard on its key event then is the card's (FS-6J5F3 §B R15). Phaser hands every scene's keyboard
   * its key events before any scene's update, in the order they started, so the press that opens a card
   * reaches this scene before or after the card shows; read as of the last frame, it is never the card's.
   */
  private cardStood = false;
  /** A field's or the run's first E keydown since the last frame while a card stood: its card's confirm. */
  private cardE = false;

  constructor() {
    super({ key: UI_SCENE });
  }

  /**
   * The game's one interface sound player, lent to its game's UI bridge (R22). The first world's
   * report launches this scene, and Phaser's start of a scene with no preload runs its create at
   * once (`SceneManager.start` → `bootScene` → `create`), so the player is lent inside that world's
   * create, before anything there hears a player. A sleep keeps it: the game's sound manager plays it.
   */
  create(): void {
    const bridge = uiBridgeOf(this.registry);
    if (!bridge) return;
    mountInterfaceSounds(bridge, sceneUiSoundStage(this), browserSfxStore, undefined, {
      party: () => this.party?.isOpen() ?? false,
      inventory: () => this.gear?.isInventoryOpen() ?? false,
      character: () => this.gear?.isCharacterOpen() ?? false,
      tree: () => this.tree?.isOpen() ?? false,
      book: () => this.book?.isOpen() ?? false,
      quests: () => this.quests?.isOpen() ?? false,
    });
    this.mountInterface(bridge);
    this.mountWaresSlot(bridge);
    this.mountPickSlot(bridge);
    this.mountNoticeBoardSlot(bridge);
    this.mountMailboxSlot(bridge);
    this.mountChatSlot(bridge);
    // the ability bar, the bars and the level bar, drawn from what each world hands (§ Change: Batch 5, R67;
    // FS-Q18Q3 R41)
    mountHud(this, bridge, hudPieces(this));
    this.mountLoreSlot(bridge);
    this.mountTutorialSlot(bridge);
    this.mountKeys();
    this.mountPointer(bridge);
  }

  /**
   * Each frame while it runs, before the world's own update (Phaser steps the scene list from the
   * top): the run's controls panel closed by a window opened since the last frame (FS-84N1G R16); the
   * menu's and the dialogue card's keys pressed since the last frame, read here (R21; T, the party
   * panel's own, is heard on its key event, § Change: Phase 2: the party, R43); the menu yielding to
   * the world's report (R20); and a world's press whose release it never heard let go of (A1 R25).
   */
  update(): void {
    // another window opened since the last frame closes the run's controls panel, before this frame
    // draws, outside any action, so only the opened window's sound plays (FS-84N1G R16); before the
    // keys, so Esc never steps a panel this frame closes (R17)
    this.controls?.sync();
    // the class book steps aside for a window opened since the last frame, and closes as the player is out
    // of the delve, silently; its sweeps run down (FS-X2CMM R36, R38)
    this.book?.sync();
    this.book?.frame();
    // the quest log steps aside for a window opened since the last frame, silently (FS-VHYYH R48)
    this.quests?.sync();
    // the quest tracker follows the world's top-right column as it grows and shrinks
    this.tracker?.sync();
    // the notice board window's countdown, redrawn as the clock passes each whole minute (FS-S7HGK W9)
    this.board?.sync();
    // the quest notices held for an arrival card go on once it has left (FS-VHYYH R57)
    this.noticeHold?.frame();
    this.readKeys();
    // whether a card stands into the next frame's key events (FS-6J5F3 §B R15)
    this.cardStood = this.dialogue?.isOpen() ?? false;
    this.menu?.sync();
    this.pointer?.frame();
    // a due tutorial card opens once the screen is free, after this frame's keys went where they were
    // going (FS-PG5A4 R19)
    this.tutorial?.frame();
  }

  /** Every window but the controls panel, open or not (FS-84N1G R16): the UI's own, the class book's and the world's letter panel. */
  private openWindows(): OpenWindows {
    const bridge = this.bridge();
    const ui = bridge?.ui;
    return {
      menu: !!ui?.menuOpen,
      inventory: !!ui?.inventory,
      character: !!ui?.character,
      stash: !!ui?.stash,
      container: ui?.container !== undefined,
      party: this.party?.isOpen() ?? false,
      record: this.record?.isOpen() ?? false,
      letter: bridge?.world?.windows().letter ?? false,
      book: this.book?.isOpen() ?? false,
      wares: this.wares?.isOpen() ?? false,
      pick: this.pick?.isOpen() ?? false,
      quests: this.quests?.isOpen() ?? false,
      board: this.board?.isOpen() ?? false,
    };
  }

  /** Every window but the quest log, open or not: what it steps aside for (FS-VHYYH R48). */
  private questOthers(): Readonly<Record<string, boolean>> {
    const { quests: _quests, ...open } = this.openWindows();
    return {
      ...open,
      tree: this.tree?.isOpen() ?? false,
      book: this.book?.isOpen() ?? false,
      controls: this.controls?.isOpen() ?? false,
    };
  }

  /** Every window but the class book, open or not: what it steps aside for (FS-X2CMM R36). */
  private bookOthers(): BookOthers {
    const { book: _book, ...open } = this.openWindows();
    return { ...open, tree: this.tree?.isOpen() ?? false, controls: this.controls?.isOpen() ?? false };
  }

  /**
   * The keys this frame (R17, R18, R21, A2 R31), each read every frame so a press never waits to answer
   * a later one: with the destroy confirm open Esc its Keep and every other key nothing (FS-DQ0VV R17);
   * with a tutorial card standing Enter its press and every other key nothing (FS-PG5A4 R6, R14); else
   * Esc's step; with a dialogue card shown E, Enter and 1–4 its; with the town's notice board window open E
   * and Tab its (FS-S7HGK W9, W16); with the menu slot filled Enter, 1–3 and ←/→ its. Read once a frame in update,
   * never on a key event: Phaser hands a key event to the scenes' keyboards in the order they
   * started, which a world switch turns round (§ Spike findings (b)), while it steps the scenes'
   * updates in the scene list's order, the same in every session.
   */
  private readKeys(): void {
    const cardE = this.cardE;
    this.cardE = false;
    const keys = this.keys;
    if (!keys) return;
    const down = Phaser.Input.Keyboard.JustDown;
    const esc = down(keys.esc);
    const enter = down(keys.enter);
    const numbered = keys.numbers.map((key) => down(key)).indexOf(true);
    const left = down(keys.left);
    const right = down(keys.right);
    const tab = down(keys.tab);
    // the town's E, I, B and C, standing only while the town is reported (§ Change: Phase 3, R56); a
    // field's E, its card's only, heard on its key event while a card stood (FS-6J5F3 §B R15)
    const town = keys.town;
    const e = town ? down(town.e) : cardE;
    const inventory = town ? [down(town.i), down(town.b)].includes(true) : false;
    const character = town ? down(town.c) : false;
    // the destroy confirm first, before every window and the menu: Esc is its Keep, and no other key
    // answers while it is open, each read above and dropped (FS-DQ0VV R17, R18)
    if (this.confirm?.isOpen()) {
      if (esc) this.confirm.escape();
      return;
    }
    // a standing tutorial card next: Enter presses it, and Esc and every other key are nothing (FS-PG5A4
    // R6, R10, R14)
    if (this.tutorial?.keys({ enter })) return;
    const carded = this.dialogue?.isOpen() ?? false;
    handKeys({ esc, e, enter, numbered, nudge: left === right ? undefined : left ? -1 : 1 }, this.dialogue, this.menu);
    if (!town || this.bridge()?.world?.world !== "hub") return;
    // the notice board window's E closes it and its Tab flips its tabs; E is no one else's under it (W16).
    // Esc was its step in the menu slot's order above, so a frame's Esc and E never both close it
    if (this.board?.isOpen()) {
      if (!esc) this.board.keys({ e, tab });
      return;
    }
    // the town polled its gear keys once a frame, and gave E to the open inventory after a shown card
    if (inventory) this.gear?.key("inventory");
    if (character) this.gear?.key("character");
    if (e && !carded) this.gear?.key("equip");
  }

  /** The game's UI bridge, as create found it. */
  private bridge(): UiBridge | null {
    return uiBridgeOf(this.registry);
  }

  /**
   * The menu's and the dialogue card's keys on this scene's keyboard (R21, A2 R31). Esc is captured
   * while the scene is awake, as the worlds that bound it captured it, and handed back as it sleeps
   * (main menu, character creation) and taken again as it wakes; the shared keys are not captured
   * here: the worlds that use them (the town's E and Enter among them) capture them as before. The
   * town's E, I, B and C stand only while the town is reported (`TownKeyObjects`). Phaser drops a
   * scene's keys as it is destroyed with the game.
   */
  private mountKeys(): void {
    const keyboard = this.input?.keyboard;
    if (!keyboard) return;
    const codes = Phaser.Input.Keyboard.KeyCodes;
    const keys: MenuKeyObjects = {
      esc: keyboard.addKey(codes.ESC),
      enter: keyboard.addKey(codes.ENTER, false),
      numbers: [codes.ONE, codes.TWO, codes.THREE, codes.FOUR].map((code) => keyboard.addKey(code, false)),
      left: keyboard.addKey(codes.LEFT, false),
      right: keyboard.addKey(codes.RIGHT, false),
      // uncaptured, as the run's Tab: the game frame keeps it from moving the page's focus (keepTab)
      tab: keyboard.addKey(codes.TAB, false),
    };
    this.keys = keys;
    this.events.on(Phaser.Scenes.Events.SLEEP, () => keyboard.removeCapture(codes.ESC));
    this.events.on(Phaser.Scenes.Events.WAKE, () => keyboard.addCapture(codes.ESC));
    // a field's and the run's gear keys, on key events as they heard them, uncaptured (R56)
    for (const [event, key] of EVENT_GEAR_KEYS)
      keyboard.on(event, (pressed?: KeyboardEvent) => {
        if (this.bridge()?.world?.world === "hub") return;
        // E on a card that stood is the card's, not the gear's, as the town's (FS-6J5F3 §B R15): its first
        // keydown only, so a held E turns no page, as the town's polled E turned one a press
        if (key === "equip" && this.cardStood) {
          if (!pressed?.repeat) this.cardE = true;
          return;
        }
        // Q closes the run's open controls panel first, and nothing else (FS-84N1G R18)
        if (key === "close" && this.controls?.closeKey()) return;
        this.gear?.key(key);
      });
    // the run's H, on its key event as the run heard it (R56)
    keyboard.on("keydown-H", () => this.controls?.toggle());
    // the passive tree's P, the UI scene's alone in every world, uncaptured so it still types in a DOM
    // field, and no key while the player types in chat or a text field holds the focus (FS-8RZ51 R32)
    keyboard.on("keydown-P", () => {
      const focused = typeof document === "undefined" ? null : document.activeElement;
      if (this.bridge()?.ui.typing || isTextEntry(focused as HTMLElement | null)) return;
      this.tree?.key();
    });
    // the class book's K, the UI scene's alone, in a run only, uncaptured as P is, and no key while the player
    // types in chat or a text field holds the focus (FS-X2CMM R36)
    keyboard.on("keydown-K", () => {
      const focused = typeof document === "undefined" ? null : document.activeElement;
      if (this.bridge()?.ui.typing || isTextEntry(focused as HTMLElement | null)) return;
      this.book?.key();
    });
    // the quest log's key (J, a tunable), the UI scene's alone in every world, uncaptured as P is, and no key
    // while the player types in chat or a text field holds the focus (FS-VHYYH R48)
    keyboard.on(`keydown-${QUEST_LOG_KEY.key}`, () => {
      const focused = typeof document === "undefined" ? null : document.activeElement;
      if (this.bridge()?.ui.typing || isTextEntry(focused as HTMLElement | null)) return;
      this.quests?.key();
    });
    // the town's keys while it stands, I, B and C captured as its `addKey` did; removed and let go as
    // it leaves, so a field's and the run's held keys repeat again (R56)
    const captured = [codes.I, codes.B, codes.C];
    const standTown = (want: boolean) => {
      if (want === !!keys.town) return;
      if (want) {
        keys.town = {
          e: keyboard.addKey(codes.E, false),
          i: keyboard.addKey(codes.I, false),
          b: keyboard.addKey(codes.B, false),
          c: keyboard.addKey(codes.C, false),
        };
        keyboard.addCapture(captured);
        return;
      }
      for (const key of Object.values(keys.town ?? {})) keyboard.removeKey(key, true);
      keys.town = undefined;
      keyboard.removeCapture(captured);
    };
    const bridge = this.bridge();
    const stop = bridge?.onWorld((report) => standTown(report?.world === "hub"));
    standTown(bridge?.world?.world === "hub");
    onSceneEnd(this, () => stop?.());
  }

  /**
   * Its pointer beside the worlds' (A1 R25–R27), told its own scene-wide events as Phaser emits them
   * here, before any world hears the event: the world reported is handed a move Phaser stopped here,
   * and the game's text field is let go of inside the canvas's holder. Phaser drops a scene's input
   * listeners as it shuts down.
   */
  private mountPointer(bridge: UiBridge): void {
    const input = this.input;
    if (!input) return;
    /** Where the press being heard landed, logical units (FS-ZAJMH R15), and what Phaser listed under it. */
    let pressedAt = { x: -1, y: -1 };
    let pressedOver: readonly unknown[] = [];
    /** Whether that press was a link press (FS-KBA4Q R1), read from its own event. */
    let pressedToLink = false;
    const pointer = new UiScenePointer<Phaser.Input.Pointer>({
      cameras: () => this.cameras.cameras,
      anyDown: () => input.manager.pointers.some((p) => p.isDown),
      world: bridge,
      // a press on the chat window during a world's press is claimed, the world refusing it: never an
      // attack, a cast or a hold (§ Change: Batch 6, R129)
      holds: (p) => {
        const at = viewport.toLogical(p);
        return this.chat?.holds(at.x, at.y) ?? false;
      },
      // a press on the party panel keeps its invite field (§ Change: Phase 2: the party, R42), and one on
      // the chat window its own (§ Change: Batch 6, R131)
      // and a link press lets go of no field: the gear overlay hands its item to the chat, which goes on
      // being typed in (FS-KBA4Q R4, amending R26 and R131 for this one press)
      letGo: () => {
        if (pressedToLink) return;
        if (this.party?.keepsField(pressedAt.x, pressedAt.y)) return;
        if (this.chat?.keepsField(pressedAt.x, pressedAt.y, pressedOver)) return;
        letGoOfGameField(this.game.canvas?.parentElement, document);
      },
    });
    this.pointer = pointer;
    input.on("pointerdown", (p: Phaser.Input.Pointer, over: unknown[]) => {
      pressedAt = viewport.toLogical(p);
      pressedOver = over;
      pressedToLink = isLinkPress(p);
      pointer.pressed(p, over);
    });
    input.on("pointerup", () => pointer.released());
    input.on("pointerupoutside", () => pointer.released());
    input.on("pointermove", (p: Phaser.Input.Pointer, over: unknown[]) => pointer.moved(p, over));
    // the container view hit-tests by hand, on its own ground only (§ Change: Phase 3, R60), as the
    // passive tree does on its own (FS-8RZ51 R34)
    input.on("pointermove", (p: Phaser.Input.Pointer, over: unknown[]) => {
      const at = viewport.toLogical(p);
      this.gear?.pointerMove(at.x, at.y, over);
      this.tree?.pointerMove(at.x, at.y, over);
      this.book?.pointerMove(at.x, at.y, over);
      this.quests?.pointerMove(at.x, at.y, over);
      this.board?.pointerMove(at.x, at.y, over);
      this.tracker?.pointerMove(at.x, at.y, over);
    });
    input.on("pointerdown", (p: Phaser.Input.Pointer, over: unknown[]) => {
      const at = viewport.toLogical(p);
      this.gear?.pointerDown(at.x, at.y, p.button === 0, over);
      this.tree?.pointerDown(at.x, at.y, over);
      this.book?.pointerDown(at.x, at.y, over);
      this.quests?.pointerDown(at.x, at.y, over);
      this.board?.pointerDown(at.x, at.y, over);
      this.tracker?.pointerDown(at.x, at.y, over);
    });
    // the wheel over the open quest log scrolls its chosen quest's pane (FS-VHYYH R49, owner 2026-12-11); the
    // chat window and the gear overlay each leave a wheel whose top object is another piece's
    input.on("wheel", (p: Phaser.Input.Pointer, over: unknown[], _dx: number, dy: number) => {
      const at = viewport.toLogical(p);
      this.quests?.pointerWheel(at.x, at.y, dy, over);
      this.board?.pointerWheel(at.x, at.y, dy, over);
    });
    input.on("pointerout", (p: Phaser.Input.Pointer) => pointer.left(p));
  }

  /**
   * The corner row (R13), the menu slot (R16), the dialogue slot (A2 R29), the notices (A2 R33) and the
   * passive tree (FS-8RZ51 §G), fed the gear's own-player state, in the gear overlay's family. The
   * row of the world reported as this scene is created (the first world's, whose report launched it),
   * and each later world's on its report; the slot yielding as each report is heard (R20); the town's
   * card drawn as the town shows it, in the popup band over the row, and gone with its world (R32); each
   * notice drawn as a world says it, at its depth, gone with its world (R34). All taken down
   * as a world leaves and with the game, when it stops hearing the worlds (R4). The row's knockouts
   * follow the render scale themselves; a new logical view stands the row in the new corner, the
   * slot's panel at the new centre and the card in its corner.
   */
  private mountInterface(bridge: UiBridge): void {
    const menu = new UiMenuSlot({
      bridge,
      draw: {
        menu: (spec) => showMenuPanel(this, spec),
        options: (spec) => openOptionsPanel(this, spec),
      },
      through: (x, y) => this.corner?.covers(x, y, "menu") ?? false,
      centre: () => ({ x: viewport.centerX, y: viewport.centerY }),
      musicLevel: () => storedMusicLevel(browserMusicStore),
      fullscreen: () => lentFullscreen(this.registry),
      party: { isOpen: () => party.isOpen(), close: () => party.close() },
      gear: { isOpen: () => gear.isOpen(), close: () => void gear.close() },
      // Esc's tree step, between the party panel and the gear (FS-8RZ51 R36)
      tree: { isOpen: () => tree.isOpen(), close: () => void tree.close() },
      // Esc's book step, over the party panel (FS-X2CMM R36)
      book: { isOpen: () => book.isOpen(), close: () => void book.close() },
      // Esc's quest log step, over the book (FS-VHYYH R51)
      quests: { isOpen: () => quests.isOpen(), close: () => void quests.close() },
      // Esc's first step (FS-84N1G R17)
      controls: { isOpen: () => this.controls?.isOpen() ?? false, dismiss: () => this.controls?.dismiss() },
      // the run's wares panel, after the letter panel (FS-9JV5K §F R22)
      wares: { isOpen: () => this.wares?.isOpen() ?? false, close: () => this.wares?.close() },
      // the run's pick at the Altar of Transferring Light, beside it (FS-544VP §E R29)
      pick: { isOpen: () => this.pick?.isOpen() ?? false, close: () => this.pick?.close() },
      // the town's notice board window, after the letter panel (FS-S7HGK W16)
      board: { isOpen: () => this.board?.isOpen() ?? false, close: () => this.board?.close() },
    });
    const party = new UiPartySlot((world) => this.partyPieces(bridge, world));
    // the gear overlay and its source, and the container view, for each world (§ Change: Phase 3, R50)
    // their coffer opens and gear moves sound on the UI scene's gameplay player, as the pieces live here
    // (FS-AND39 R5, R7; FS-TQZ5J § Change: Merge with main, 2026-11-14)
    const gameplay = new GameplaySounds(sceneUiSoundStage(this), browserSfxStore);
    // the destroy confirm, drawn on this scene in the popup band, asked by the gear's trash (FS-DQ0VV §C)
    const confirm = new UiDestroyConfirm(bridge, (spec) => showDestroyConfirm(this, spec));
    const gear = new UiGearSlot(
      bridge,
      (world, wiring) => mountGearPieces(this, () => this.residentArt(), world, wiring),
      gameplay,
      // a gear panel opening closes the passive tree (FS-8RZ51 R36)
      () => void tree.close(),
      // a link press on an item of the overlay: the chat window takes it (FS-KBA4Q R3)
      (item) => this.chat?.link(item),
      // the overlay's tips keep clear of the chat's shown text field, a browser element above the canvas
      () => this.chat?.fieldRow() ?? null,
      confirm,
    );
    // the passive tree for each world, fed the character the gear is, its opening closing the gear, its
    // points setting the corner icon's marker (FS-8RZ51 R32–R36, R41); it spends in town through its own
    // commands over the app's socket, their refusals claimed here, open or not (R38; ADR-0085 Decision 2)
    const tree = new UiTreeSlot(bridge, (_world, wiring) => mountPassiveTree(this, wiring), {
      gear: { close: () => gear.close() },
      marker: (on) => corner.mark("tree", on),
      commands: passiveTreeCommands(socketManager),
    });
    // the class book for the run, fed the character the gear is, its opening closing the gear and the tree, its
    // stepping aside read from every other window (FS-X2CMM R36–R39), timed on this scene's clock
    const book = new UiBookSlot(bridge, (_world, wiring) => mountClassBook(this, wiring), {
      gear: { close: () => gear.close() },
      tree: { close: () => tree.close() },
      others: () => this.bookOthers(),
      now: () => this.time.now,
    });
    const corner = new UiCornerRow(
      bridge,
      (icons) => new HudCorner(this, { icons }),
      () => menu.pressMenu(),
      party,
      {
        isInventoryOpen: () => gear.isInventoryOpen(),
        isCharacterOpen: () => gear.isCharacterOpen(),
        toggle: (window) => gear.toggle(window),
      },
      { isOpen: () => tree.isOpen(), toggle: () => tree.toggle() },
      { isOpen: () => book.isOpen(), toggle: () => book.toggle() },
      // the quest log icon, at the row's left end (FS-VHYYH R52)
      { isOpen: () => quests.isOpen(), toggle: () => quests.toggle() },
    );
    // the quest log for each world, fed the quest store, its opening closing the gear, the tree and the book,
    // stepping aside for any window opened after it (FS-VHYYH R48–R51); it abandons through its own commands
    // over the app's socket (R50; ADR-0085 Decision 2)
    // the tracked quests (FS-VHYYH §G, owner 2026-12-11): the client's own, kept in this browser for the
    // character seated, shared by the log's Track and the quest tracker
    const tracking = createQuestTrackStore({
      storage: () => (typeof window === "undefined" ? null : window.localStorage),
      character: () => useGameStore.getState().activeCharacterId,
    });
    const quests = new UiQuestLogSlot(bridge, (_world, wiring) => mountQuestLog(this, wiring), {
      gear: { close: () => gear.close() },
      tree: { close: () => tree.close() },
      book: { close: () => book.close() },
      others: () => this.questOthers(),
      commands: questLogCommands(socketManager),
      // the corner icon's ember mark while a held quest is ready to turn in (R53)
      marker: (on) => corner.mark("quests", on),
      tracking,
    });
    // the tracked quests on the screen under the world's top-right column, a name opening the log on its
    // quest under J's refusals (FS-VHYYH §G, owner 2026-12-11)
    const tracker = new UiQuestTrackerSlot(bridge, (_world, wiring) => mountQuestTracker(this, wiring), {
      tracking,
      reveal: (questId) => quests.reveal(questId),
    });
    // the run's settlement record, drawn from its data at its anchor (§ Change: Phase 3, R57), and its
    // controls panel, the UI scene's own (R56)
    const record = new UiRecordSlot(
      bridge,
      (anchor, onClose, onHovered) => new SettlementRecord(this, anchor, onClose, onHovered),
      () => recordAnchor(viewport),
    );
    const controls = new UiControlsSlot(bridge, (onClose) => mountControlsPiece(this, onClose), () => this.openWindows());
    this.controls = controls;
    this.record = record;
    // the run's controls badge while its ability bar is live, toggling the panel as H does (FS-84N1G R4, R8;
    // FS-Q18Q3 R42)
    const badge = new UiControlsBadge(bridge, controls, (spec) => new ControlsBadge(this, spec));
    this.badge = badge;
    const dialogue = new UiDialogueSlot(bridge, (spec) => showDialogueCard(this, spec));
    const notices = new UiNoticeLayer(bridge, (notice, gone) => drawNotice(this, notice, gone));
    // the quest notices, said by the socket in any world, each in the reported world's look (FS-VHYYH R57),
    // the line and the banner both waiting while the world's arrival card is up (owner 2026-12-11)
    const noticeHold = new QuestNoticeHold(bridge, () => this.time.now);
    this.noticeHold = noticeHold;
    const stopHold = holdQuestNotices(noticeHold);
    const stopQuestNotices = sayQuestNotices(bridge, noticeHold);
    // the quest complete banner at the top centre as a quest becomes ready, beside its notice line, in any
    // world, over the HUD and under every window, one at a time (FS-VHYYH R57, owner 2026-12-11)
    const banners = new UiQuestBannerSlot(
      bridge,
      (name, gone) => drawQuestBanner(this, name, gone),
      (ms, run) => this.time.delayedCall(ms, run),
    );
    const stopBanners = hearQuestBanners(banners, bridge, noticeHold);
    // a quest made ready sounds a small cue as its line is said (FS-VHYYH R57, owner 2026-12-11)
    const stopReady = hearQuestReady(bridge, noticeHold);
    this.menu = menu;
    this.corner = corner;
    this.dialogue = dialogue;
    this.party = party;
    this.gear = gear;
    this.confirm = confirm;
    this.tree = tree;
    this.book = book;
    this.quests = quests;
    this.tracker = tracker;
    corner.show(bridge.world);
    // the container view's root first, so the gear overlay's objects, made at each open, draw over it
    gear.show(bridge.world);
    tree.show(bridge.world);
    book.show(bridge.world);
    quests.show(bridge.world);
    tracker.show(bridge.world);
    party.show(bridge.world);
    const stop = bridge.onWorld((report) => {
      menu.sync();
      dialogue.sync();
      notices.sync();
      corner.show(report);
      gear.show(report);
      tree.show(report);
      book.show(report);
      quests.show(report);
      tracker.show(report);
      party.show(report);
      record.world(report);
      controls.world(report);
      this.badge?.world(report);
    });
    const stopScreen = bridge.onScreen({
      dialogue: (shown) => {
        // a card taken down stood no more: the next E heard opens no card's confirm (FS-6J5F3 §B R15)
        if (!shown) this.cardStood = false;
        dialogue.show(shown);
      },
      notice: (notice) => notices.say(notice),
      partySeen: (state) => party.seen(state),
      // the own player's state is the tree's too (FS-8RZ51 R41)
      gear: (message) => {
        gear.hear(message);
        tree.hear(message);
        // and the class book's (FS-X2CMM R37, R38)
        book.hear(message);
      },
      container: (message) => gear.hearContainer(message),
      record: (shown) => record.show(shown, bridge.world?.world ?? null),
      endPopped: () => {
        gear.endPopped();
        tree.endPopped();
        book.endPopped();
        quests.endPopped();
        controls.close();
      },
      abilityBar: (live) => this.badge?.abilityBar(live),
      // the run's Burn tome? in the menu slot (FS-3103M R25; FS-TQZ5J § Change: Merge with main, 2026-11-14)
      confirmBurn: (altar) => menu.confirmBurn(altar),
    });
    relayoutOn(this, () => {
      corner.relayout();
      menu.relayout();
      dialogue.relayout();
      party.relayout();
      gear.relayout();
      confirm.relayout();
      tree.relayout();
      book.relayout();
      quests.relayout();
      tracker.relayout();
      banners.relayout();
      record.relayout();
      controls.relayout();
      badge.relayout();
    });
    onSceneEnd(this, () => {
      stop();
      stopScreen();
      stopHold();
      this.noticeHold = undefined;
      stopQuestNotices();
      stopBanners();
      stopReady();
      banners.destroy();
      menu.close();
      dialogue.close();
      notices.clear();
      corner.destroy();
      party.destroy();
      gear.destroy();
      confirm.dismiss();
      tree.destroy();
      book.destroy();
      quests.destroy();
      tracker.destroy();
      record.destroy();
      controls.destroy();
      badge.destroy();
      this.badge = undefined;
      this.gear = undefined;
      this.confirm = undefined;
      this.tree = undefined;
      this.book = undefined;
      this.quests = undefined;
      this.tracker = undefined;
      this.controls = undefined;
      this.record = undefined;
      this.menu = undefined;
      this.dialogue = undefined;
      this.corner = undefined;
      this.party = undefined;
    });
  }

  /**
   * The run's wares panel (FS-9JV5K §F R22, R23): drawn here from the run's data, its icons cut from the
   * resident art, its purse line read from the wallet on a shelf of its own (FS-7TGZ3), its Buy and its
   * close asked of the run; taken down as the run leaves and with the game.
   */
  private mountWaresSlot(bridge: UiBridge): void {
    const wares = new UiWaresSlot(
      bridge,
      (wiring) => new WaresPanel(this, () => this.residentArt(), wiring),
      (shelf) => new PurseReader(apiClient, shelf),
    );
    this.wares = wares;
    wares.world(bridge.world);
    const stop = bridge.onWorld((report) => wares.world(report));
    const stopScreen = bridge.onScreen({ wares: (message) => wares.hear(message) });
    relayoutOn(this, () => wares.relayout());
    onSceneEnd(this, () => {
      stop();
      stopScreen();
      wares.destroy();
      this.wares = undefined;
    });
  }

  /**
   * The town's notice board window (FS-S7HGK §Change: The notice board window, W6–W18): opened and taken down
   * as the town says, drawn here from the quest store, its close asked of the town; taken down as the town
   * leaves and with the game.
   */
  private mountNoticeBoardSlot(bridge: UiBridge): void {
    // its Accept and Turn in through the quest commands the board's card sent, over the app's socket (W15;
    // ADR-0085 Decision 3); its reward icons cut from the resident art
    const board = new UiNoticeBoardSlot(bridge, (wiring) => mountNoticeBoard(this, () => this.residentArt(), wiring), {
      commands: questsPort(socketManager),
      // its painted wood and papers made ahead, a few ms a frame, while it is shut in the town (owner, 2026-12-12)
      warmer: noticeBoardWarmer(this),
    });
    this.board = board;
    board.world(bridge.world);
    const stop = bridge.onWorld((report) => board.world(report));
    const stopScreen = bridge.onScreen({ noticeBoard: (message) => board.hear(message) });
    relayoutOn(this, () => board.relayout());
    onSceneEnd(this, () => {
      stop();
      stopScreen();
      board.destroy();
      this.board = undefined;
    });
  }

  /**
   * The run's pick at the Altar of Transferring Light (FS-544VP §E R29): drawn here from the run's data,
   * its icons cut from the resident art, its tips reading the gear's last level, its Send and its close
   * asked of the run; taken down as the run leaves and with the game.
   */
  private mountPickSlot(bridge: UiBridge): void {
    const pick = new UiPickSlot(bridge, (wiring) => new PickPanel(this, () => this.residentArt(), wiring, () => this.gear?.level()));
    this.pick = pick;
    pick.world(bridge.world);
    const stop = bridge.onWorld((report) => pick.world(report));
    const stopScreen = bridge.onScreen({ pick: (message) => pick.hear(message) });
    relayoutOn(this, () => pick.relayout());
    onSceneEnd(this, () => {
      stop();
      stopScreen();
      pick.destroy();
      this.pick = undefined;
    });
  }

  /**
   * The town's mailbox (FS-TQZ5J § Change: Batch 4: the mailbox, R101–R110): its envelope and letter
   * panel, built on this scene for the town as it is reported and taken down as it leaves and with the
   * game, after the corner row, so the envelope draws over the row's Mailbox slot it stands in. Its
   * opening closes this scene's gear overlay and party panel, its tips read the gear's last level, its
   * art is the resident art (R102, R104). Its open state is the mailbox store's, which the town reports
   * (R103).
   */
  private mountMailboxSlot(bridge: UiBridge): void {
    const mailbox = new UiMailboxSlot(
      bridge,
      {
        gear: { close: () => this.gear?.close() },
        party: { close: () => this.party?.close() },
        level: () => this.gear?.level(),
      },
      (wiring) => mountMailbox(this, () => this.residentArt(), wiring),
    );
    mailbox.show(bridge.world);
    const stop = bridge.onWorld((report) => mailbox.show(report));
    relayoutOn(this, () => mailbox.relayout());
    onSceneEnd(this, () => {
      stop();
      mailbox.destroy();
    });
  }

  /**
   * The chat window (FS-TQZ5J § Change: Batch 6, R125–R132): built on this scene for each world as it is
   * reported and taken down as it leaves and with the game, after the mailbox, so it is the last of the
   * 1000s it never meets; a changed report re-reads who owns the keys at once (R128). Its wiring reads the
   * menu slot, the gear panels and the world's chat blocker, keeps the draft under the world's letter
   * panel, reports typing in the UI's state, and plays on the game's one player (R126, R127, R134).
   */
  private mountChatSlot(bridge: UiBridge): void {
    const chat = new UiChatSlot(bridge, (wiring) => mountChat(this, wiring));
    this.chat = chat;
    chat.show(bridge.world);
    const stop = bridge.onWorld((report) => chat.show(report));
    onSceneEnd(this, () => {
      stop();
      chat.destroy();
      this.chat = undefined;
    });
  }

  /**
   * The run's lore lines (FS-XWHZP; FS-TQZ5J § Change: Merge with main, the owner's 2026-11-14 call
   * 「蓋在面板上方」): drawn here from what the run says, at their own depth (1990), so over every panel
   * this scene holds and under its menu, dialogue and notices (2000) and its tips (2200). The queue, the
   * timing, the dust (cut from the resident art) and the relayout are this scene's; a dread line's tremor
   * is the world's camera's, asked for through the bridge, as the run's camera shook before (R10).
   */
  private mountLoreSlot(bridge: UiBridge): void {
    const lines = new LoreLines(this, new LoreDust(this, () => this.residentArt()), {
      tremor: (durationMs, intensity) => bridge.request({ kind: "tremor", durationMs, intensity }),
    });
    mountLore(this, bridge, lines);
  }

  /**
   * The tutorial card (FS-PG5A4 §A–§D): due as a world or this scene asks (`tutorialDue`) and the account
   * still owes it (`useTutorialStore`, read here once per load), queued and raised over every piece when
   * the screen is free, marked seen on its press, timed on this scene's clock; it outlives a world
   * switch, follows the view, and goes with the game.
   */
  private mountTutorialSlot(bridge: UiBridge): void {
    // the account's seen cards (§D): read once per load, they gate each ask, and the press marks
    const seen = useTutorialStore.getState();
    seen.load();
    const tutorial = new UiTutorialSlot(bridge, (spec) => showTutorialCard(this, spec), {
      now: () => this.time.now,
      admit: seen.claim,
      onPressed: seen.pressed,
    });
    this.tutorial = tutorial;
    const stopScreen = bridge.onScreen({ tutorialDue: (id) => tutorial.due(id) });
    relayoutOn(this, () => tutorial.relayout());
    onSceneEnd(this, () => {
      stopScreen();
      tutorial.clear();
      this.tutorial = undefined;
    });
  }

  /**
   * The party pieces for `world`, on this scene (FS-TQZ5J § Change: Phase 2: the party, R36): the party
   * panel, refused by the world's report and the menu slot, its opening closing the town's letter
   * panel, its own inputs through the interface sounds (R38, R39); the invite prompt in every world and
   * the ready check in the town (it only happens there, FS-BJNYC R4), hidden as the world says, the
   * invites stacked above its chat window; the party frames in every world, fed the world's state
   * ticks, their busts cut from the art the game holds at the cut (R37, R38; FS-4X983 R33).
   */
  private partyPieces(bridge: UiBridge, world: World): PartyPieces {
    const wiring = partyPanelWiring(bridge);
    // the invites stack above this scene's own chat window where the world reports so (§ Change: Batch 6, R132)
    const prompts = partyPromptWiring(bridge, () => this.chat?.topEdge());
    // the party's sounds on the game's one player (FS-WDM0X § Change pass 2 (party))
    const { play } = wiring;
    // a window drawn over the party panel covers its DOM invite field where they meet: the run's controls
    // panel (1200) and the settlement record (1600) (R62; FS-84N1G R20)
    const covered = (field: Rect) => [this.controls?.rect(), this.record?.rect()].some((over) => !!over && rectsMeet(over, field));
    const panel = mountPartyPanel(this, { ...wiring, covered });
    const prompt = mountPartyInvitePrompt(this, prompts.hidden, prompts.floor, play);
    const popups = world === "hub" ? [prompt, mountPartyReadyCheck(this, prompts.hidden, play)] : [prompt];
    // a bust's layers drawn into its own texture, owned here and freed with the bust, cut from the
    // pages as the game holds them then: a member's own head once a world has fetched its group, the
    // race's default (resident) until then (FS-4X983 R33)
    const frames = mountPartyFrames(this, liveArt(this), play);
    return { panel, rest: [...popups, frames] };
  }

  /**
   * The UI scene's art: resident, loaded at boot (FS-C4JWH), so its own library over it resolves the
   * frames a world's would; the game's textures are one manager (§ Change: Phase 2: the party, R37).
   * The party busts read past it to the pages a world holds (`liveArt`, FS-4X983 R33).
   */
  private residentArt(): ArtLibrary {
    this.art ??= registerArt(this, RESIDENT_ART);
    return this.art;
  }
}
