// A specialization look (FS-1J1CB §B R9): one class's figure re-dressed on its own rig, build and
// clips. Each class builder in cast.js (`knight(look)`, `wizard(look)`, `archer(look)`,
// `mercenary(look)`) builds its figure as a run of named pieces through `dress`, and a look names
// the pieces it changes. No look, or `{}`, builds today's figure exactly: every piece takes its own
// material and options, in today's order.
//
// A look is a plain object; every key is optional:
//   tones(F, M)   fabric keys re-dyed for the whole figure, merged over `fabrics()` before any
//                 piece is built: { coat: charcoalWool } turns every piece cut from F.coat
//   mats(F, M)    one piece's material: { boots: soot } dyes the boots and nothing else cut
//                 from the same cloth
//   opts          options merged over one piece's own: { cloak: { length: 0.3, ragged } }. A
//                 garment worn over the legs (the hauberk, tunic, gown, coat) also draws the legs
//                 in under the merged cut, so a lengthened skirt keeps them inside it (R11)
//   omit          pieces left off: ["helm", "shield"]
//   swap          pieces built by the look instead: { helm: (rig, kit) => greatHelm(rig, kit.F) };
//                 `kit` is the builder's materials and measures, plus the piece's own `mat` and `o`
//   bones(rig, kit)  bones a look's own garment hangs on (a half-cloak's chain), added before any
//                 mesh is skinned
//   add(rig, kit) gear the base figure lacks, added after every base piece
//   style         the clips' style in place of the class's (the Berserker's carry and cut)
//
// The head and the face are never pieces: every bare human head is `head()` with `face()` (R14).
// A look that names a piece its builder lacks, or a key that is not one of the above, fails the
// bake, so a typo cannot silently bake today's figure under a spec's name.
//
// The layered player figure (FS-4X983 §A, ADR-0105): a builder builds its head inside
// `headLayer(build)`, which tags every mesh `build` adds `userData.layer = "head"`; every other
// mesh is the body sheet's, all head gear included (D2). The tags change no pixel of a whole-figure
// bake. A head's hair and beard are `hair` pieces, which `dress(look, { hair: false })` leaves off,
// for a head layer baked under head gear (R4).
//
// A player's own head (FS-4X983 §H, `dress(look, { player: true })`): the head layer is the
// player's race and hairstyle (raceHeads.js), built through `playerHair`, so the builder's own
// `hair` pieces and any look's change to them are left off (R42: a spec look follows the player's
// hairstyle); they are still named, so a look that names one still dresses the figure.

const KEYS = ["tones", "mats", "opts", "omit", "swap", "bones", "add", "style"];

/**
 * Dresses one figure in `look` (or none). `kit` holds the builder's materials (`F`, `M`) and is
 * handed to the look's hooks; the builder adds its rig and measures to it as it goes.
 *
 * `hair: false` leaves every `hair` piece off (a head layer under head gear, FS-4X983 R4).
 * `player: true` leaves the builder's own `hair` pieces off for the player's (`playerHair`, R42).
 *
 * @returns {{ F: object, kit: object, opts: Function, mat: Function, piece: Function, hair: Function, playerHair: Function, headLayer: Function, bones: Function, finish: Function }}
 */
export function dress(look, { F: fabrics, M, hair: withHair = true, player = false }) {
  const L = look ?? {};
  for (const k of Object.keys(L)) if (!KEYS.includes(k)) throw new Error(`look: no key "${k}" (one of ${KEYS.join(", ")})`);
  const F = L.tones ? { ...fabrics, ...L.tones(fabrics, M) } : fabrics;
  const mats = L.mats ? L.mats(F, M) : {};
  // `player`: a player's layered figure, whose hair is the player's own (R42): a look's own hair
  // added in `add` or a swap (the Berserker's, the Hunter's) is left off for it
  const kit = { F, M, player };
  const named = new Set();

  /** A piece's options: its own, with the look's for it merged over them. */
  const opts = (name, o) => {
    named.add(name);
    return L.opts?.[name] ? { ...o, ...L.opts[name] } : o;
  };
  /** A piece's material: its own, or the look's for it. */
  const mat = (name, m) => {
    named.add(name);
    return mats[name] ?? m;
  };
  /**
   * Builds the piece `name` as `build(mat, o)`, or the look's swap for it, or nothing when the look
   * omits it. Returns what was built.
   */
  const piece = (name, m, o, build) => {
    named.add(name);
    if (L.omit?.includes(name)) return undefined;
    const pm = mat(name, m);
    const po = opts(name, o);
    return L.swap?.[name] ? L.swap[name](kit.rig, { ...kit, mat: pm, o: po }) : build(pm, po);
  };
  /**
   * A hair piece (hair, falls, locks, ties, a beard: R2): a piece, left off when hair is off (R4)
   * and on a player's head, whose hair is the player's own (R42).
   */
  const hair = (name, m, o, build) => {
    named.add(name);
    return withHair && !player ? piece(name, m, o, build) : undefined;
  };
  /** A player's own hairstyle (`build`, raceHeads.js), left off when hair is off (R4). */
  const playerHair = (build) => (withHair ? build() : undefined);
  /**
   * Builds the head layer (R2): runs `build`, then tags every mesh it added to the rig
   * `userData.layer = "head"`. Called after `bones`, so the rig is known.
   */
  const headLayer = (build) => {
    const before = new Set();
    kit.rig.root.traverse((o) => o.isMesh && before.add(o));
    build();
    kit.rig.root.traverse((o) => {
      if (o.isMesh && !before.has(o)) o.userData.layer = "head";
    });
  };
  /** The look's own bones, after the builder's and before any mesh. */
  const bones = (rig) => {
    kit.rig = rig;
    L.bones?.(rig, kit);
  };
  /** Adds the look's own gear and returns the figure; fails on a piece the builder never named. */
  const finish = (rig, style) => {
    kit.rig = rig;
    L.add?.(rig, kit);
    const asked = [...(L.omit ?? []), ...Object.keys(L.swap ?? {}), ...Object.keys(mats), ...Object.keys(L.opts ?? {})];
    const unknown = asked.filter((n) => !named.has(n));
    if (unknown.length) throw new Error(`look: no piece ${unknown.map((n) => `"${n}"`).join(", ")} on this figure (pieces: ${[...named].join(", ")})`);
    return { rig, style: L.style ?? style };
  };
  return { F, kit, opts, mat, piece, hair, playerHair, headLayer, bones, finish };
}

/**
 * A garment's cut as `legs({ under })` draws the thighs in under it: its top, hem and radii, from
 * its `skirt` options (anatomy.js `underGarment`). Its hang over the legs (`legFollow`, `panels`,
 * `trail`, ...) is the skirt's own.
 */
export const cut = ({ top, bottom, rTop, rBottom }) => ({ top, bottom, rTop, rBottom });
