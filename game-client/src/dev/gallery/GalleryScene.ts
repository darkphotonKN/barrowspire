/**
 * The gallery's one canvas (FS-1819Q R11): the mage on a flagstone floor under the run's ambient
 * and carried torch, as in a delve, with an effects runtime and projectile flights wired to it
 * as the run wires them. Every effect card plays here, on that one figure.
 *
 * A class worn is the world's player figure, layered where its look is (FS-4X983 R31): its body on
 * the figure, its head layer on a head sprite over it, drawn as the body is each frame.
 */

import * as Phaser from "phaser";
import { BARROW_HEX } from "@/utils/theme";
import { addHeadSprite, preloadArt, registerArt } from "@/render/art/phaser";
import { installRecolour } from "@/render/art/recolourNode";
import { RESIDENT_ART } from "@/render/art/sceneArt";
import { CharacterAnimator, figureLook, type CharacterLook } from "@/render/art/character";
import { directionIndex } from "@/render/art/manifest";
import type { ArtLibrary } from "@/render/art/library";
import { projectileFlightOf } from "@/render/effects/flights";
import {
  ProjectileFlights,
  type Bystander,
  type Sighting,
} from "@/render/effects/projectile";
import { EffectsRuntime } from "@/render/effects/runtime";
import type { Facing8 } from "@/render/iso/facing";
import { worldToScreen, type Point } from "@/render/iso/projection";
import { worldDepth } from "@/render/iso/shapes";
import { LightMap } from "@/render/lighting/LightMap";
import { AMBIENT } from "@/render/lighting/lighting";
import { GROUND_DEPTH } from "@/render/world/scene";
import type { EffectCard, Shooter, Stage } from "./effects";
import { InTurn } from "./inTurn";

/** Where the figure stands, in world px. */
const AT: Point = { x: 200, y: 200 };
/** Where it aims: along world +x, which the figure faces, a short bowshot away. */
const AIM: Point = { x: AT.x + 110, y: AT.y };
const FACING: Facing8 = "e";
/** World px per floor tile, and tiles per side. */
const TILE = 40;
const TILES = 12;
/** How long a demo projectile takes from the figure to the aim. */
const FLIGHT_MS = 320;
/** Between one card and the next in "play all in turn". */
const TURN_MS = 1600;
/**
 * The art the gallery holds beyond the resident: the run's creatures, so a tell drawn over a monster is
 * shown on a monster's body (the stun tell, FS-04EEA R49).
 */
const GALLERY_ART = ["creatures"] as const;

export class GalleryScene extends Phaser.Scene {
  private art!: ArtLibrary;
  private lightMap!: LightMap;
  private fx!: EffectsRuntime;
  private flights!: ProjectileFlights;
  private figure!: Phaser.GameObjects.Sprite;
  /** The head layer's sprite over {@link figure}, hidden on a whole-figure look. */
  private head!: Phaser.GameObjects.Sprite;
  private animator!: CharacterAnimator;
  private turns!: InTurn;
  /** Projectiles in the air, as a server state would list them. */
  private readonly sightings = new Map<string, Sighting>();
  /**
   * Who loosed the latest projectile, standing where the figure stands: a shot is drawn by its
   * shooter, guessed at first sight as in a world (FS-1J1CB §F R41). None, the latest flew alone.
   */
  private shooter?: Bystander;
  private plays = 0;
  /** Set once create() has wired the runtime and the figure; a click before then plays nothing. */
  private ready = false;

  constructor() {
    super({ key: "GalleryScene" });
  }

  preload(): void {
    // its own game: the recolour installed before any art is queued, so the masks come with it
    installRecolour(this.game);
    // the mage and its effects: resident art (FS-C4JWH §A R3); and the creatures a tell stands over
    preloadArt(this, [...RESIDENT_ART, ...GALLERY_ART]);
  }

  create(): void {
    this.art = registerArt(this, [...RESIDENT_ART, ...GALLERY_ART]);
    this.cameras.main.setBackgroundColor(BARROW_HEX.pitch);
    this.floor();
    this.lightMap = new LightMap(this, AMBIENT.run);
    this.fx = new EffectsRuntime(this, this.art, this.lightMap);
    this.flights = new ProjectileFlights(this, this.art, this.fx, projectileFlightOf);
    this.turns = new InTurn(this.time, TURN_MS);
    this.spawnFigure();
    const mid = worldToScreen((AT.x + AIM.x) / 2, (AT.y + AIM.y) / 2);
    this.cameras.main.centerOn(mid.x, mid.y - 30);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.ready = false;
      this.flights.clear();
      this.fx.clearAll();
    });
    this.ready = true;
  }

  update(time: number): void {
    this.animator.show(
      this.figure,
      { animation: "idle", facing: FACING, direction: directionIndex(FACING), timeScale: 1 },
      this.head,
    );
    this.flights.sync([...this.sightings.values()], this.shooter ? [this.shooter] : []);
    this.lightMap.update(time);
  }

  /** Plays one card on the figure. A card already playing carries on beside it. */
  play(card: EffectCard): void {
    if (!this.ready) return;
    card.demo?.(this.stage());
  }

  /** Every playable card, one after another; called again, it starts over from the first. */
  playAll(cards: readonly EffectCard[]): void {
    if (!this.ready) return;
    this.turns.start(
      cards.filter((c) => c.demo !== null),
      (c) => this.play(c),
    );
  }

  private stage(): Stage {
    const n = ++this.plays;
    return {
      scene: this,
      fx: this.fx,
      owner: `gallery:${n}`,
      at: AT,
      aim: AIM,
      figure: this.figure,
      crown: this.animator.crown,
      art: this.art,
      lights: this.lightMap,
      now: () => this.time.now,
      later: (ms, fn) => void this.time.delayedCall(ms, fn),
      fly: (projectileType, shooter) => this.fly(`flight:${n}`, projectileType, shooter),
      wear: (who) => this.wear(who),
      standAt: (at) => this.standAt(at),
    };
  }

  /** A projectile from the figure to the aim, synced each frame; gone, the flight lands it. */
  private fly(entityId: string, projectileType: string, shooter?: Shooter): void {
    this.shooter = shooter && { ...shooter, position: { ...AT } };
    const velocity = { vx: AIM.x - AT.x, vy: AIM.y - AT.y };
    const sighting: Sighting = {
      entity_id: entityId,
      projectile_type: projectileType,
      position: { ...AT },
      velocity,
    };
    this.sightings.set(entityId, sighting);
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: FLIGHT_MS,
      onUpdate: (tween) => {
        const t = tween.getValue() ?? 0;
        sighting.position = { x: AT.x + velocity.vx * t, y: AT.y + velocity.vy * t };
      },
      onComplete: () => this.sightings.delete(entityId),
    });
  }

  /** The figure in a class's base sheet (resident, ADR-0059), or a creature's look, from now on; its crown. */
  private wear(who: string | CharacterLook): number | undefined {
    this.animator = new CharacterAnimator(this.art, this.lookOf(who));
    this.animator.dress(this.figure, 1, this.head);
    return this.animator.crown;
  }

  /** A class as a world draws its player, by the one rule (FS-4X983 R21); a look as given. */
  private lookOf(who: string | CharacterLook): CharacterLook {
    return typeof who === "string" ? figureLook(this.art, { class: who }) : who;
  }

  /** The figure drawn standing at world point `at`, its torch with it. */
  private standAt(at: Point): void {
    const s = worldToScreen(at.x, at.y);
    this.figure.setPosition(Math.round(s.x), Math.round(s.y)).setDepth(worldDepth(at.x, at.y, 1));
    this.lightMap.carry({ x: s.x, y: s.y });
  }

  private spawnFigure(): void {
    const s = worldToScreen(AT.x, AT.y);
    this.animator = new CharacterAnimator(this.art, this.lookOf("mage"));
    this.figure = this.add.sprite(Math.round(s.x), Math.round(s.y), "");
    this.head = addHeadSprite(this, this.figure);
    this.figure.setDepth(worldDepth(AT.x, AT.y, 1));
    this.animator.dress(this.figure, 1, this.head);
    // the player's carried torch, as in a delve
    this.lightMap.carry({ x: s.x, y: s.y });
  }

  /** A flagstone diamond under the figure and its aim, below everything standing on it. */
  private floor(): void {
    const centre = { x: (AT.x + AIM.x) / 2, y: AT.y };
    for (let tx = 0; tx < TILES; tx++)
      for (let ty = 0; ty < TILES; ty++) {
        const s = worldToScreen(
          centre.x + (tx - TILES / 2) * TILE,
          centre.y + (ty - TILES / 2) * TILE,
        );
        const r = this.art.resolve("ground_flagstone", { index: tx * 7 + ty * 3 });
        const img = r.placeholder
          ? this.add.image(s.x, s.y, r.texture)
          : this.add.image(s.x, s.y, r.texture, r.frame);
        img.setOrigin(r.anchor.x, r.anchor.y).setDepth(GROUND_DEPTH);
      }
  }
}
