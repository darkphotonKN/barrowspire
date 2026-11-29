/**
 * A world's player bodies in their spec looks (FS-1J1CB §C R16-R24, ADR-0088): the one piece the
 * town, the fields and the runs share for which sheet a player body draws, and for bringing a
 * look's art in while the scene runs.
 *
 *   const looks = new SpecLooks(art, onDemandArt(scene, art), bodies, groups);
 *   const anim = new CharacterAnimator(art, looks.look(player));   // a new body: its look, or its base
 *   looks.see(player.entity_id, player);                            // every player, every snapshot
 *   looks.forget(player.entity_id);                                 // a body gone
 *
 * A look's group is on demand (R18): the first snapshot carrying a player who wears it fetches it
 * (R19), and until every page is in the body draws its class's base sheet, untinted (R21). Then
 * each body wearing it is re-dressed on its own sprite, between one frame and the next
 * (`CharacterAnimator.wearing`). The player's own look comes with the world's preload instead
 * ({@link withOwnLook}, R20). Spec looks are the world scenes' only: nothing in the UI scene uses
 * this (ADR-0088 Decision 6).
 *
 * A body is a layered figure where its look is baked layered (FS-4X983 §D): its body sheet and head
 * layer, resolved from the entry's class, spec, race, gender and appearance by `figureLayers` (R21,
 * R22), and both re-dressed together on their own sprites (R23). A hairstyle other than the race's
 * default is on a head group (R26), on demand like a look's: fetched the first time a snapshot
 * carries a player who needs it, the race's default head drawn meanwhile, recoloured (R27). Which
 * groups a body needs is read from the manifest's pages (`figureGroups`), so a head shared with
 * another look comes from its owner's group.
 */

import type { Appearance, Gender } from "@/data/classDefaults";
import { figureLayers, wireChoices, type FigureWho, type WireFigure } from "./animationSelect";
import { figureLook, type AnimatedSprite, type CharacterAnimator, type CharacterLook, type HeadSprite, type LayerBody } from "./character";
import type { ArtLibrary } from "./library";
import { figureGroups, specLookFor, withFigureGroups, type ListedArt, type SceneGroups } from "./sceneArt";

/** What a look's group is fetched through: the scene's `onDemandArt`. */
export interface SpecLookFetch {
  fetch(group: string, landed: () => void): void;
}

/** A player body as its scene draws it: what {@link SpecLooks} re-dresses. */
export interface LookBodies {
  /**
   * The body's animator and the sprite it plays on, if it is drawn, and its head sprite (FS-4X983
   * R19) when the scene stands one beside it.
   */
  body(id: string): { anim: CharacterAnimator; sprite: AnimatedSprite; head?: HeadSprite } | undefined;
  /**
   * The body has been re-dressed in `anim`, already on its sprite: the scene plays it from now
   * on, in place of the one it held, and sizes what follows the sheet.
   */
  wear(id: string, anim: CharacterAnimator): void;
}

/**
 * A player view whose body is the sprite named `body` in its container (the town's, the fields'), its
 * head the one named `head` beside it.
 */
export interface ContainedBody {
  sprite: { getByName(name: string): unknown };
  anim: CharacterAnimator;
}

/** The {@link LookBodies} of a scene's views by entity id, each body named `body` in its container. */
export function containedBodies(views: ReadonlyMap<string, ContainedBody>): LookBodies {
  return {
    body(id) {
      const view = views.get(id);
      const sprite = view?.sprite.getByName("body") as AnimatedSprite | null | undefined;
      const head = (view?.sprite.getByName("head") ?? undefined) as HeadSprite | undefined;
      return view && sprite ? { anim: view.anim, sprite, ...(head ? { head } : {}) } : undefined;
    },
    wear(id, anim) {
      const view = views.get(id);
      if (view) view.anim = anim;
    },
  };
}

/**
 * What a body wears: its state entry's class and specialization (`current_player`, `other_players[]`),
 * and its race, gender and appearance as the entry carries them, any absent (FS-4X983 R22).
 */
export interface Wearer extends WireFigure {
  class: string;
  specialization?: string;
}

export class SpecLooks {
  private readonly wearers = new Map<string, Wearer>();
  private readonly preloaded: ReadonlySet<string>;

  /**
   * `preloaded`: the scene's own set, as given to `preloadArt`. A look's group in it came with the
   * scene's preload (R20), and is never fetched again here, landed or failed.
   */
  constructor(
    private readonly art: ArtLibrary,
    private readonly fetcher: SpecLookFetch,
    private readonly bodies: LookBodies,
    preloaded: SceneGroups = [],
  ) {
    this.preloaded = new Set(preloaded);
  }

  /**
   * What a body of `who` draws now: its spec look once it is in, else its class's base (R16, R21);
   * layered where the look is (FS-4X983 R21), in the head the entry's choices resolve to.
   */
  look(who: Wearer): CharacterLook {
    return figureLook(this.art, figureOf(who));
  }

  /**
   * Body `id`'s entry in this snapshot, in sight or not. Each group the figure it resolves to is
   * drawn from (its look's, R19; its head's, FS-4X983 R26) is fetched while the body does not draw
   * it in full (the fetch itself is once a scene), and the body is re-dressed if what it draws has
   * changed: a pick applied mid-scene whose look is already in (R22).
   */
  see(id: string, who: Wearer): void {
    const { race, gender, appearance } = who;
    const wearer = { class: who.class, specialization: who.specialization, race, gender, appearance };
    this.wearers.set(id, wearer);
    if (!this.drawsInFull(wearer))
      for (const group of figureGroups(this.art, figureOf(wearer)))
        if (!this.preloaded.has(group)) this.fetcher.fetch(group, () => this.landed(group));
    this.redress(id);
  }

  /** Body `id` is gone from the world: a look landing later leaves it be. */
  forget(id: string): void {
    this.wearers.delete(id);
  }

  /** A look's or a head's group is in: every body drawn from it changes, whichever body asked (R21, R27). */
  private landed(group: string): void {
    for (const [id, who] of this.wearers)
      if (figureGroups(this.art, figureOf(who)).includes(group)) this.redress(id);
  }

  /** Whether what a body of `who` draws now is the figure the manifest has for it in full. */
  private drawsInFull(who: Wearer): boolean {
    const look = this.look(who);
    const full = figureLayers(figureOf(who), (sheet) => this.art.lists(sheet));
    return look.sheet === full.body && look.head === full.head;
  }

  /**
   * On its own sprite, between one frame and the next: a new animator for the sheet the body
   * should draw, carrying the old one's facing and clip. A body still on its placeholder texture
   * (its base sheet missing) is left to the scene's placeholder drawing.
   */
  private redress(id: string): void {
    const who = this.wearers.get(id);
    const body = this.bodies.body(id);
    if (!who || !body?.anim.baked) return;
    const look = this.look(who);
    if (body.anim.sheet === look.sheet && body.anim.head === look.head) return;
    const anim = body.anim.wearing(look);
    if (!anim.baked) return;
    // both layers between one frame and the next (FS-4X983 R23)
    if (body.head) anim.redress(body.sprite as LayerBody, 1, body.head);
    else anim.redress(body.sprite);
    this.bodies.wear(id, anim);
  }
}

/** A state entry's figure, in the resolver's terms. */
const figureOf = (who: Wearer): FigureWho => ({ class: who.class, specialization: who.specialization, ...wireChoices(who) });

/**
 * The selected character, as far as its own look goes: `gameStore`'s active character (FS-E1ZDG
 * §B.6), and its race, gender and appearance (FS-KHVYR R12).
 */
export interface OwnCharacter {
  className: string;
  specialization?: string;
  race?: string;
  gender?: Gender;
  appearance?: Partial<Appearance>;
}

/**
 * A world scene's preload set with its own player's look (R20, ADR-0088 Decision 3): the look's
 * group of the selected character's specialization, when its read carries one, and the groups its
 * head is on (FS-4X983 R28), read from `art`'s manifest, queued with the scene's groups so the
 * player's own body is never a stand-in after the boot bar. Decided per character, at preload; a look
 * the manifest lacks has no pages and queues nothing. Without `art` (no manifest cached yet), the
 * look's group alone, and the head is fetched on demand from the first snapshot.
 */
export function withOwnLook(groups: SceneGroups, own: OwnCharacter | null | undefined, art?: ListedArt): SceneGroups {
  if (!own) return groups;
  const row = specLookFor(own.className, own.specialization);
  const figure = { class: own.className, specialization: own.specialization, race: own.race, gender: own.gender, appearance: own.appearance };
  return withFigureGroups(groups, [figure], art, row ? [row.group] : []);
}
