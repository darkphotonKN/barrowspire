// A group-scoped bake (bake.mjs `BAKE_GROUPS`): bake the named atlas groups alone and merge them into
// the manifest on disk, every other group's pages and sheets left as they stand. A new group's first
// bake, or a re-bake of a group whose sources changed, costs that group's sheets, never the hours of
// the whole catalogue.

/** The atlas group a page belongs to, as the bake names it: its key without the page number (lib/pack.mjs). */
export const groupOfAtlas = (key) => key.replace(/-\d+$/, "");

/** Every page a manifest sheet sits on: its atlas and any page a split animation names. */
const pagesOf = (sheet) => [sheet.atlas, ...Object.values(sheet.animations).flatMap((a) => (a.atlas ? [a.atlas] : []))];

/**
 * Parses `BAKE_GROUPS` (comma-separated group names) into a set, or null when it is unset or empty.
 */
export function parseGroups(value) {
  if (!value) return null;
  const groups = new Set(
    value
      .split(",")
      .map((g) => g.trim())
      .filter(Boolean),
  );
  return groups.size ? groups : null;
}

/**
 * The catalogue's rows (`{ name, group, layers? }`, page/main.js `bakeInit`) in the named groups, in
 * catalogue order. Throws on a group the catalogue has no row in (a typo would bake nothing), and on
 * a layered figure's group: its families, proofs and borrowed heads span groups (cast.js
 * `layeredRows`), so it bakes with the whole catalogue only.
 */
export function groupRows(rows, groups) {
  const known = new Set(rows.map((r) => r.group));
  const unknown = [...groups].filter((g) => !known.has(g));
  if (unknown.length) throw new Error(`bake: BAKE_GROUPS names groups the catalogue has no sheet in: ${unknown.join(", ")}`);
  const picked = rows.filter((r) => groups.has(r.group));
  const layered = [...new Set(picked.filter((r) => r.layers).map((r) => r.group))];
  if (layered.length) throw new Error(`bake: BAKE_GROUPS can't bake a layered figure's group alone (bake the whole catalogue): ${layered.join(", ")}`);
  return picked;
}

/**
 * Merges `fresh`, the manifest of a bake of `groups` alone, into `old`, the manifest on disk: every
 * page and sheet of those groups is replaced by the fresh bake's, every other entry kept as it is.
 * The atlases are laid in the order one bake of the whole catalogue lays them (groups sorted, each
 * group's pages in page order), the sheets by name, so a group bake and a full bake write the same
 * manifest. Returns the merged manifest and the files of the groups' old pages the fresh bake no
 * longer has (to delete).
 */
export function mergeManifest(old, fresh, groups) {
  for (const k of ["version", "tile", "facings"])
    if (JSON.stringify(old[k]) !== JSON.stringify(fresh[k])) throw new Error(`bake: the group bake's manifest ${k} differs from manifest.json's: bake the whole catalogue`);
  const named = (key) => groups.has(groupOfAtlas(key));
  const strays = Object.keys(fresh.atlases).filter((k) => !named(k));
  if (strays.length) throw new Error(`bake: the group bake made pages outside BAKE_GROUPS: ${strays.join(", ")}`);

  const entries = [...Object.entries(old.atlases).filter(([k]) => !named(k)), ...Object.entries(fresh.atlases)];
  const byGroup = (a, b) => {
    const [ga, gb] = [groupOfAtlas(a.entry[0]), groupOfAtlas(b.entry[0])];
    return ga < gb ? -1 : ga > gb ? 1 : a.i - b.i;
  };
  const atlases = Object.fromEntries(
    entries
      .map((entry, i) => ({ entry, i }))
      .sort(byGroup)
      .map(({ entry }) => entry),
  );

  const sheets = {};
  for (const [name, s] of Object.entries(old.sheets)) {
    const pages = pagesOf(s);
    if (!pages.some(named)) sheets[name] = s;
    else if (!pages.every(named)) throw new Error(`bake: ${name} sits on pages of a named group and another: bake the whole catalogue`);
  }
  Object.assign(sheets, fresh.sheets);
  const sorted = {};
  for (const name of Object.keys(sheets).sort((a, b) => (a < b ? -1 : 1))) sorted[name] = sheets[name];

  const masks = old.masks ?? fresh.masks;
  const twinned = Object.values(atlases).some((a) => a.mask);
  const manifest = { version: fresh.version, tile: fresh.tile, facings: fresh.facings, ...(twinned && masks ? { masks } : {}), atlases, sheets: sorted };
  const stale = Object.entries(old.atlases)
    .filter(([k]) => named(k) && !fresh.atlases[k])
    .flatMap(([, a]) => [a.image, ...(a.mask ? [a.mask.image] : [])]);
  return { manifest, stale };
}
