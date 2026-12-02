import { describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";
import { artLoaderStandin } from "./artLoader.standin";
import { CharacterAnimator, type AnimatedSprite } from "./character";
import { PLACEHOLDER_TEXTURE, atlasTextureKey, type ArtLibrary } from "./library";
import { MASK_ENCODING, type ArtAnimation } from "./manifest";
import { onDemandArt, registerArt, type ArtScene } from "./phaser";
import { SCENE_ART } from "./sceneArt";
import { SpecLooks, containedBodies, withOwnLook, type LookBodies, type Wearer } from "./specLooks";

/** An 8-way clip of `count` frames, on `atlas` when given. */
const clip = (count: number, loop: boolean, atlas?: string): ArtAnimation => ({
  fps: 10,
  loop,
  ...(atlas ? { atlas } : {}),
  frames: Array.from({ length: 8 }, (_, d) => Array.from({ length: count }, (_, i) => ({ x: i * 10, y: d * 10 }))),
});

/** A class sheet's four clips on `atlas`, the idle on `idleAtlas` (a sheet spilled over two pages). */
const classSheet = (atlas: string, idleAtlas = atlas) => ({
  atlas,
  frameWidth: 267,
  frameHeight: 240,
  scale: 1.5,
  anchor: { x: 0.45, y: 0.74 },
  directions: 8,
  animations: {
    idle: clip(6, true, idleAtlas),
    walk: clip(8, true),
    attack: clip(6, false),
    death: clip(7, false),
  },
  crown: 83,
  source: "procedural",
  licence: "Barrowspire-original",
});

const page = (image: string) => ({ image, width: 1024, height: 1024, sha256: "a".repeat(64) });
/** A page holding a layered figure's frames, with its recolour mask twin (FS-4X983 R9). */
const masked = (atlas: string) => ({ ...page(`${atlas}.png`), mask: { image: `${atlas}_mask.png`, sha256: "c".repeat(64) } });
/** A head layer on `atlas`, drawn over `body` (FS-4X983 R7, R8). */
const headOn = (atlas: string, body = "char_mercenary_base_m") => ({ ...classSheet(atlas), layer: "head", body, masked: true });

/**
 * A synthetic manifest: the class sheets resident, and the Berserker's and the Spellwarden's looks
 * baked, each alone in its own group (FS-1J1CB R15), the Berserker's spilling to a second page so a
 * look over two pages is covered (the shipped one has fitted one page since FS-JS7C8 R154). The Guardian's look is not
 * baked.
 */
const manifest = {
  version: 1,
  tile: { width: 64, height: 32 },
  facings: ["e", "se", "s", "sw", "w", "nw", "n", "ne"],
  atlases: {
    "knight-1": page("knight-1.png"),
    "wizard-1": page("wizard-1.png"),
    "folk-0": page("folk-0.png"),
    "knight_berserker-0": page("knight_berserker-0.png"),
    "knight_berserker-1": page("knight_berserker-1.png"),
    "wizard_spellwarden-0": page("wizard_spellwarden-0.png"),
    "mercenary-2": page("mercenary-2.png"),
    "mercenary-1": masked("mercenary-1"),
    // the head groups (FS-4X983 R26): the orc's and the human's other hairstyles; a Sellsword
    // baked layered, his default heads on his look's group and his others on his head group
    "head_mercenary_base_m_orc-0": masked("head_mercenary_base_m_orc-0"),
    "head_mercenary_base_m_human-0": masked("head_mercenary_base_m_human-0"),
    "mercenary_sellsword-0": masked("mercenary_sellsword-0"),
    "head_mercenary_sellsword_m_orc-0": masked("head_mercenary_sellsword_m_orc-0"),
  },
  masks: MASK_ENCODING,
  sheets: {
    char_knight_base: classSheet("knight-1"),
    char_wizard_base: classSheet("wizard-1"),
    char_knight_berserker: classSheet("knight_berserker-0", "knight_berserker-1"),
    char_wizard_spellwarden: classSheet("wizard_spellwarden-0"),
    // the mercenary's whole figure, and his layered base look beside it (FS-4X983 I-4X983-2)
    char_mercenary_base: classSheet("mercenary-2"),
    char_mercenary_base_m: { ...classSheet("mercenary-1"), layer: "body", masked: true },
    head_mercenary_base_m_human_tied: headOn("mercenary-1"),
    head_mercenary_base_m_orc_scalp_lock: headOn("mercenary-1"),
    head_mercenary_base_m_orc_dreads: headOn("head_mercenary_base_m_orc-0"),
    head_mercenary_base_m_human_long: headOn("head_mercenary_base_m_human-0"),
    char_mercenary_sellsword_m: { ...classSheet("mercenary_sellsword-0"), layer: "body", masked: true },
    head_mercenary_sellsword_m_orc_scalp_lock: headOn("mercenary_sellsword-0", "char_mercenary_sellsword_m"),
    head_mercenary_sellsword_m_orc_dreads: headOn("head_mercenary_sellsword_m_orc-0", "char_mercenary_sellsword_m"),
  },
};

// resident class pages: a class group's first page is its whole figure's own group, on demand (FS-4X983 E5)
const RESIDENT = ["knight-1", "wizard-1", "folk-0", "mercenary-2", "mercenary-1"].map(atlasTextureKey);
const BERSERKER = ["knight_berserker-0", "knight_berserker-1"].map(atlasTextureKey);
const SPELLWARDEN = [atlasTextureKey("wizard_spellwarden-0")];

/** Records what a sprite was told; `play` behaves like Phaser's for the fields used. */
function fakeSprite() {
  const frames = Array.from({ length: 8 }, (_, i) => ({ i }));
  const sprite = {
    texture: "",
    frame: undefined as string | number | undefined,
    plays: [] as { key: string; startFrame?: number }[],
    anims: {
      currentAnim: null as { key: string; frames: unknown[] } | null,
      currentFrame: null as unknown,
      timeScale: 1,
    },
    setTexture(key: string, frame?: string | number) {
      sprite.texture = key;
      sprite.frame = frame;
    },
    setOrigin() {},
    setScale() {},
    play(config: string | { key: string; startFrame?: number }) {
      const c = typeof config === "string" ? { key: config } : config;
      sprite.plays.push(c);
      sprite.anims.currentAnim = { key: c.key, frames };
      sprite.anims.currentFrame = frames[c.startFrame ?? 0];
    },
  };
  return sprite satisfies AnimatedSprite;
}

type Body = { anim: CharacterAnimator; sprite: ReturnType<typeof fakeSprite> };

/**
 * A running world: its art registered, its on-demand loads held open until `finish()`, and its
 * player bodies drawn as a scene draws them, from {@link SpecLooks.look}.
 */
function world(opts: { failing?: string[]; textures?: string[]; held?: readonly string[] } = {}) {
  const warn = vi.fn();
  const art = artLoaderStandin({
    manifest,
    cachedManifest: true,
    textures: [...RESIDENT, ...(opts.textures ?? [])],
    failing: opts.failing,
    hold: true,
  });
  const groups = [...SCENE_ART.HubScene, ...(opts.held ?? [])];
  const library: ArtLibrary = registerArt(art.scene as unknown as ArtScene, groups, { warn });
  const demand = onDemandArt(art.scene as unknown as Phaser.Scene, library, { warn });
  const drawn = new Map<string, Body>();
  const worn: [string, CharacterAnimator][] = [];
  const bodies: LookBodies = {
    body: (id) => drawn.get(id),
    wear: (id, anim) => {
      worn.push([id, anim]);
      const body = drawn.get(id);
      if (body) body.anim = anim;
    },
  };
  const looks = new SpecLooks(library, demand, bodies, opts.held);

  /** One snapshot's entry for `id`: a new body is drawn in its look now, then seen, as scenes do. */
  const see = (id: string, who: Wearer) => {
    if (!drawn.has(id)) {
      const anim = new CharacterAnimator(library, looks.look(who));
      const sprite = fakeSprite();
      anim.dress(sprite);
      drawn.set(id, { anim, sprite });
    }
    looks.see(id, who);
  };
  /** One frame for every body, standing. */
  const frame = (t: number) => {
    for (const { anim, sprite } of drawn.values()) anim.show(sprite, anim.step({ x: 0, y: 0 }, t, 16, false));
  };
  return { art, library, looks, see, frame, drawn, worn, warn };
}

const berserker = { class: "warrior", specialization: "berserker" };
const w0 = () => world();

describe("SpecLooks (FS-1J1CB §C)", () => {
  it("should draw another player's Berserker as the knight until the look lands, then the look on the same sprite (R19, R21)", () => {
    const w = world();
    w.see("rival", berserker);
    w.frame(0);
    const body = w.drawn.get("rival")!;
    const sprite = body.sprite;
    expect(body.anim.sheet).toBe("char_knight_base");
    expect(sprite.plays.at(-1)?.key).toBe("char_knight_base/idle/1");
    expect(w.art.queued).toEqual(BERSERKER);

    w.art.finish();

    expect(w.drawn.get("rival")!.sprite).toBe(sprite);
    expect(w.drawn.get("rival")!.anim.sheet).toBe("char_knight_berserker");
    expect(sprite.plays.at(-1)?.key).toBe("char_knight_berserker/idle/1");
    expect(sprite.texture).toBe(atlasTextureKey("knight_berserker-1"));
    expect(w.warn).not.toHaveBeenCalled();
  });

  it("should never draw the placeholder, nor warn of one, while a look downloads (R21)", () => {
    const w = world();
    w.see("rival", berserker);
    for (let t = 0; t < 100; t += 16) {
      w.see("rival", berserker);
      w.frame(t);
    }
    const { sprite } = w.drawn.get("rival")!;
    expect(sprite.texture).toBe(atlasTextureKey("knight-1"));
    expect(sprite.texture).not.toBe(PLACEHOLDER_TEXTURE);
    expect(w.warn).not.toHaveBeenCalled();
  });

  it("should fetch nothing for a state with no specialized player (R18)", () => {
    const w = world();
    w.see("me", { class: "warrior" });
    w.see("rival", { class: "mage", specialization: undefined });
    w.frame(0);
    expect(w.art.queued).toEqual([]);
    expect(w.worn).toEqual([]);
  });

  it("should fetch nothing for a spec it does not know, one of another class, or a look not baked (R16)", () => {
    const w = world();
    w.see("a", { class: "warrior", specialization: "warlock" });
    w.see("b", { class: "warrior", specialization: "spellwarden" });
    w.see("c", { class: "warrior", specialization: "guardian" });
    expect(w.art.queued).toEqual([]);
    for (const id of ["a", "b", "c"]) expect(w.drawn.get(id)!.anim.sheet).toBe("char_knight_base");
  });

  it("should fetch a look two players wear once, and re-dress both when it lands (R19)", () => {
    const w = world();
    w.see("a", berserker);
    w.see("b", berserker);
    w.see("a", berserker);
    w.frame(0);
    expect(w.art.queued).toEqual(BERSERKER);
    w.art.finish();
    expect(w.worn.map(([id]) => id).sort()).toEqual(["a", "b"]);
    for (const id of ["a", "b"]) expect(w.drawn.get(id)!.anim.sheet).toBe("char_knight_berserker");
  });

  it("should fetch each look seen, the Spellwarden beside the Berserker, and dress each in its own", () => {
    const w = world();
    w.see("a", berserker);
    w.see("b", { class: "mage", specialization: "spellwarden" });
    expect(w.art.queued).toEqual([...BERSERKER, ...SPELLWARDEN]);
    w.art.finish();
    expect(w.drawn.get("a")!.anim.sheet).toBe("char_knight_berserker");
    expect(w.drawn.get("b")!.anim.sheet).toBe("char_wizard_spellwarden");
  });

  it("should leave the base look on a failed page, warn once, and not retry in this scene (R24)", () => {
    const w = world({ failing: [BERSERKER[1]] });
    w.see("rival", berserker);
    w.frame(0);
    w.art.finish();
    for (let t = 16; t < 100; t += 16) {
      w.see("rival", berserker);
      w.see(`new-${t}`, berserker);
      w.frame(t);
    }
    expect(w.art.queued).toEqual(BERSERKER);
    expect(w.warn).toHaveBeenCalledOnce();
    expect(w.worn).toEqual([]);
    expect(w.drawn.get("rival")!.anim.sheet).toBe("char_knight_base");
    expect(w.drawn.get("rival")!.sprite.texture).not.toBe(PLACEHOLDER_TEXTURE);
  });

  it("should re-dress a body whose specialization first appears mid-scene, once its look is in (R22)", () => {
    const w = world();
    w.see("me", { class: "warrior" });
    w.frame(0);
    w.see("me", berserker);
    expect(w.drawn.get("me")!.anim.sheet).toBe("char_knight_base");
    w.art.finish();
    expect(w.drawn.get("me")!.anim.sheet).toBe("char_knight_berserker");
  });

  it("should re-dress a mid-scene pick at once when another body's look already brought it in (R22)", () => {
    const w = world();
    w.see("rival", berserker);
    w.art.finish();
    w.see("me", { class: "warrior" });
    w.frame(0);
    w.see("me", berserker);
    expect(w.drawn.get("me")!.anim.sheet).toBe("char_knight_berserker");
    expect(w.art.queued).toEqual(BERSERKER);
  });

  it("should not re-dress a body gone before its look lands", () => {
    const w = world();
    w.see("rival", berserker);
    w.looks.forget("rival");
    w.drawn.delete("rival");
    w.art.finish();
    expect(w.worn).toEqual([]);
  });

  it("should draw the player's own preloaded look from the first frame, and fetch it no more (R20)", () => {
    const w = world({ textures: BERSERKER, held: ["knight_berserker"] });
    w.see("me", berserker);
    w.frame(0);
    expect(w.drawn.get("me")!.anim.sheet).toBe("char_knight_berserker");
    expect(w.drawn.get("me")!.sprite.plays.at(-1)?.key).toBe("char_knight_berserker/idle/1");
    expect(w.art.queued).toEqual([]);
    expect(w.worn).toEqual([]);
  });

  it("should not fetch again a preloaded look whose page failed: its base stays (R20, R24)", () => {
    const w = world({ held: ["knight_berserker"] });
    w.warn.mockClear();
    w.see("me", berserker);
    expect(w.art.queued).toEqual([]);
    expect(w.drawn.get("me")!.anim.sheet).toBe("char_knight_base");
  });
});

// FS-4X983 R21-R23: a body drawn layered where its look is, its head re-dressed with it
describe("SpecLooks: layered figures (FS-4X983 §D)", () => {
  /** A head sprite that records the frame it was set to and whether it shows. */
  function fakeHead() {
    const head = {
      frame: undefined as string | number | undefined,
      visible: false,
      setTexture: (_key: string, frame?: string | number) => void (head.frame = frame),
      setVisible: (v: boolean) => void (head.visible = v),
      setPosition() {},
      setDepth() {},
      setOrigin() {},
      setScale() {},
      setRotation() {},
      setFlip() {},
      setAlpha() {},
      setTint() {},
      setTintMode() {},
    };
    return head;
  }

  it("should draw a backfilled mercenary layered, and re-dress both layers when his entry first carries another look", () => {
    const w = world();
    const head = fakeHead();
    const looks = new SpecLooks(
      w.library,
      { fetch: () => {} },
      {
        body: () => (body ? { ...body, head } : undefined),
        wear: (_id, anim) => void (body!.anim = anim),
      },
    );
    expect(looks.look({ class: "mercenary" })).toMatchObject({
      sheet: "char_mercenary_base_m",
      head: "head_mercenary_base_m_human_tied",
    });
    // first drawn as an entry without the fields: the backfill, layered
    const anim = new CharacterAnimator(w.library, looks.look({ class: "mercenary" }));
    const body: { anim: CharacterAnimator; sprite: ReturnType<typeof fakeSprite> } | undefined = { anim, sprite: Object.assign(fakeSprite(), { visible: true }) };
    anim.dress(body.sprite as never, 1, head);
    looks.see("rival", { class: "mercenary" });
    expect(body.anim).toBe(anim);
    expect([head.frame, head.visible]).toEqual(["head_mercenary_base_m_human_tied/idle/1/0", true]);
    // then her entry says female: no layered bake of her look yet, so her whole figure, the head hidden
    looks.see("rival", { class: "mercenary", gender: "female", race: "orc", appearance: { hairstyle: 2, hair_colour: 1, skin_shade: 0 } });
    expect([body.anim.sheet, body.anim.head, head.visible]).toEqual(["char_mercenary_base", undefined, false]);
  });
});

// FS-8RZ51 §Change: A reset at the Confessor, U36 and §Edge States (a party member watching): the state
// after a reset carries no specialization, and the body is re-dressed in its class's base sheet, resident
// (ADR-0059), between one frame and the next, own and others'
describe("SpecLooks after a reset at the Confessor (FS-8RZ51 §Change: A reset at the Confessor, U36)", () => {
  it("should re-dress another player's landed look to the base sheet on the same sprite, fetching nothing", () => {
    const w = world();
    w.see("rival", berserker);
    w.art.finish();
    const { sprite } = w.drawn.get("rival")!;
    expect(w.drawn.get("rival")!.anim.sheet).toBe("char_knight_berserker");
    w.worn.length = 0;

    w.see("rival", { class: "warrior" });
    w.frame(16);

    expect(w.worn.map(([id, anim]) => [id, anim.sheet])).toEqual([["rival", "char_knight_base"]]);
    expect(w.drawn.get("rival")!.sprite).toBe(sprite);
    expect(sprite.plays.at(-1)?.key).toBe("char_knight_base/idle/1");
    expect(sprite.texture).toBe(atlasTextureKey("knight-1"));
    expect(w.art.queued).toEqual(BERSERKER);
    expect(w.warn).not.toHaveBeenCalled();
  });

  it("should re-dress the player's own preloaded look to the base sheet", () => {
    const w = world({ textures: BERSERKER, held: ["knight_berserker"] });
    w.see("me", berserker);
    w.frame(0);
    expect(w.drawn.get("me")!.anim.sheet).toBe("char_knight_berserker");

    w.see("me", { class: "warrior", specialization: undefined });
    w.frame(16);

    expect(w.drawn.get("me")!.anim.sheet).toBe("char_knight_base");
    expect(w.drawn.get("me")!.sprite.plays.at(-1)?.key).toBe("char_knight_base/idle/1");
    expect(w.art.queued).toEqual([]);
  });

  it("should keep the base sheet when the look lands after the reset that dropped it", () => {
    const w = world();
    w.see("rival", berserker);
    w.see("rival", { class: "warrior" });
    w.art.finish();
    w.frame(0);
    expect(w.drawn.get("rival")!.anim.sheet).toBe("char_knight_base");
    expect(w.worn).toEqual([]);
  });

  it("should re-dress one body only: a second wearer of the look keeps it", () => {
    const w = world();
    w.see("me", berserker);
    w.see("rival", berserker);
    w.art.finish();

    w.see("me", { class: "warrior" });
    w.see("rival", berserker);

    expect(w.drawn.get("me")!.anim.sheet).toBe("char_knight_base");
    expect(w.drawn.get("rival")!.anim.sheet).toBe("char_knight_berserker");
  });

  it("should not dress the body in the look again on the states after", () => {
    const w = world();
    w.see("rival", berserker);
    w.art.finish();
    w.see("rival", { class: "warrior" });
    w.worn.length = 0;
    for (let t = 16; t < 100; t += 16) {
      w.see("rival", { class: "warrior" });
      w.frame(t);
    }
    expect(w.worn).toEqual([]);
    expect(w.drawn.get("rival")!.anim.sheet).toBe("char_knight_base");
  });
});

// FS-4X983 §E R26-R29: a body's other hairstyles, on its head group, fetched on demand
describe("SpecLooks: head groups (FS-4X983 §E)", () => {
  const ORC_HEADS = [atlasTextureKey("head_mercenary_base_m_orc-0")];
  /** An orc mercenary in his second hairstyle, which is on his head group, not his look's. */
  const dreads = { class: "mercenary", race: "orc", gender: "male", appearance: { hairstyle: 1, hair_colour: 2, skin_shade: 0 } };

  it("should draw the race's default head, recoloured to the player's tones, until his head group lands, then his own (R26, R27)", () => {
    const w = world();
    w.see("rival", dreads);
    w.frame(0);
    const body = w.drawn.get("rival")!;
    expect([body.anim.sheet, body.anim.head]).toEqual(["char_mercenary_base_m", "head_mercenary_base_m_orc_scalp_lock"]);
    const standIn = w.looks.look(dreads).recolour;
    expect(standIn).toBeDefined();
    expect(w.art.queued).toEqual(ORC_HEADS);

    w.art.finish();

    expect(w.drawn.get("rival")!.sprite).toBe(body.sprite);
    expect(w.drawn.get("rival")!.anim.head).toBe("head_mercenary_base_m_orc_dreads");
    // the stand-in was in the player's own skin and hair: the same tones as his head
    expect(w.looks.look(dreads).recolour).toEqual(standIn);
    expect(w.warn).not.toHaveBeenCalled();
  });

  it("should fetch a head group two players need once, and only the groups snapshots carry (R26)", () => {
    const w = world();
    w.see("a", dreads);
    w.see("b", { ...dreads, appearance: { hairstyle: 2 } }); // a hairstyle the bake lacks: the race's default
    w.see("c", dreads);
    w.see("d", { class: "mercenary", race: "orc", gender: "male" }); // the race's default: on his look's group
    w.see("a", dreads);
    expect(w.art.queued).toEqual(ORC_HEADS);
    w.art.finish();
    expect(w.worn.map(([id]) => id).sort()).toEqual(["a", "c"]);
    expect(w.drawn.get("b")!.anim.head).toBe("head_mercenary_base_m_orc_scalp_lock");
  });

  it("should fetch a head group for a player out of sight: an entry not drawn yet still asks (R26)", () => {
    const w = world();
    w.looks.see("far", dreads);
    expect(w.art.queued).toEqual(ORC_HEADS);
  });

  it("should keep the stand-in on a failed head group, warn once, and not retry in this scene (R29)", () => {
    const w = world({ failing: ORC_HEADS });
    w.see("rival", dreads);
    w.art.finish();
    w.see("rival", dreads);
    w.see("other", dreads);
    expect(w.art.queued).toEqual(ORC_HEADS);
    expect(w.warn).toHaveBeenCalledOnce();
    expect(w.drawn.get("rival")!.anim.head).toBe("head_mercenary_base_m_orc_scalp_lock");
  });

  it("should not fetch the own head group the world preloaded (R28)", () => {
    const w = world({ textures: ORC_HEADS, held: ["head_mercenary_base_m_orc"] });
    w.see("me", dreads);
    expect(w.art.queued).toEqual([]);
    expect(w.drawn.get("me")!.anim.head).toBe("head_mercenary_base_m_orc_dreads");
  });

  it("should keep a player's race and appearance through a spec look landing mid-scene, then his head group (Edge States)", () => {
    const w = world();
    w.see("me", dreads);
    w.art.finish();
    expect(w.drawn.get("me")!.anim.head).toBe("head_mercenary_base_m_orc_dreads");
    const queued = w.art.queued.length;

    w.see("me", { ...dreads, specialization: "sellsword" });
    // his look's group and the look's head group, both asked for at once
    expect(w.art.queued.slice(queued)).toEqual(["mercenary_sellsword-0", "head_mercenary_sellsword_m_orc-0"].map(atlasTextureKey));
    expect(w.drawn.get("me")!.anim.head).toBe("head_mercenary_base_m_orc_dreads");
    w.art.finish();
    const me = w.drawn.get("me")!.anim;
    expect([me.sheet, me.head]).toEqual(["char_mercenary_sellsword_m", "head_mercenary_sellsword_m_orc_dreads"]);
    expect(w.looks.look({ ...dreads, specialization: "sellsword" }).recolour).toEqual(w.looks.look(dreads).recolour);
  });

  // FS-8RZ51 §Change: A reset at the Confessor, U36: the look goes, his race, hair and tones stay
  it("should re-dress a layered Sellsword to his base body after a reset at once, his own head once its base group lands (R27)", () => {
    const w = world();
    w.see("me", { ...dreads, specialization: "sellsword" });
    w.art.finish();
    expect(w.drawn.get("me")!.anim.sheet).toBe("char_mercenary_sellsword_m");
    const queued = w.art.queued.length;

    w.see("me", dreads);

    // the base body at once, the race's default head standing in, recoloured to his tones
    let me = w.drawn.get("me")!.anim;
    expect([me.sheet, me.head]).toEqual(["char_mercenary_base_m", "head_mercenary_base_m_orc_scalp_lock"]);
    expect(w.looks.look(dreads).recolour).toEqual(w.looks.look({ ...dreads, specialization: "sellsword" }).recolour);
    expect(w.art.queued.slice(queued)).toEqual(ORC_HEADS);
    w.art.finish();
    me = w.drawn.get("me")!.anim;
    expect([me.sheet, me.head]).toEqual(["char_mercenary_base_m", "head_mercenary_base_m_orc_dreads"]);
  });
});

describe("withOwnLook (FS-1J1CB R20, ADR-0088 Decision 3)", () => {
  it("should add the selected character's look group to the world's set", () => {
    expect(withOwnLook(SCENE_ART.HubScene, { className: "archer", specialization: "hunter" })).toEqual([
      "folk",
      "archer_hunter",
    ]);
    expect(withOwnLook(SCENE_ART.BarrowspireScene, { className: "warrior", specialization: "berserker" })).toEqual([
      "creatures",
      "boss",
      "mercenary_whole",
      "knight_berserker",
    ]);
  });

  it("should add the selected character's head group, read from the manifest, beside his look's (FS-4X983 R28)", () => {
    const art = w0().library;
    const own = { className: "mercenary", race: "orc", gender: "male" as const, appearance: { hairstyle: 1, hairColour: 0, skinShade: 0 } };
    expect(withOwnLook(SCENE_ART.HubScene, own, art)).toEqual(["folk", "head_mercenary_base_m_orc"]);
    expect(withOwnLook(SCENE_ART.HubScene, { ...own, specialization: "sellsword" }, art)).toEqual([
      "folk",
      "mercenary_sellsword",
      "head_mercenary_sellsword_m_orc",
    ]);
    // the race's default head is on his look's group: nothing more
    expect(withOwnLook(SCENE_ART.HubScene, { ...own, appearance: { hairstyle: 0, hairColour: 0, skinShade: 0 } }, art)).toEqual(["folk"]);
  });

  it("should leave the set as it is with no character, no spec, or a spec it does not know", () => {
    expect(withOwnLook(SCENE_ART.HubScene, null)).toBe(SCENE_ART.HubScene);
    expect(withOwnLook(SCENE_ART.HubScene, { className: "archer" })).toBe(SCENE_ART.HubScene);
    expect(withOwnLook(SCENE_ART.HubScene, { className: "archer", specialization: "berserker" })).toBe(
      SCENE_ART.HubScene,
    );
  });
});

describe("containedBodies (the town's and the fields' views)", () => {
  const view = (anim: CharacterAnimator, body: AnimatedSprite | null) => ({
    sprite: { getByName: (name: string) => (name === "body" ? body : null) },
    anim,
  });

  it("should find a view's body sprite by its name, and keep a re-dress as the view's animator", () => {
    const w = world();
    const first = new CharacterAnimator(w.library, "warrior");
    const next = new CharacterAnimator(w.library, "mage");
    const sprite = fakeSprite();
    const views = new Map([["a", view(first, sprite)], ["b", view(first, null)]]);
    const bodies = containedBodies(views);

    expect(bodies.body("a")).toEqual({ anim: first, sprite });
    expect(bodies.body("b")).toBeUndefined();
    expect(bodies.body("gone")).toBeUndefined();
    bodies.wear("a", next);
    bodies.wear("gone", next);
    expect(views.get("a")!.anim).toBe(next);
  });
});
