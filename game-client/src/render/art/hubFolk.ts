/**
 * Which baked sheet a hub NPC is drawn from (FS-2325V §G): a resident's `appearance` or a
 * function NPC's `function`, as the server sends them, in; a sheet and palette variant out.
 *
 * Residents come in builds ("trousers", "skirt", "robe"), one sheet each, and an appearance is
 * `"<palette>_<build>"` (authored in the hub's map data). A build's sheet carries its first
 * palette as the plain `idle` / `walk` clips and every other palette in use as a variant,
 * `idle_<palette>` / `walk_<palette>` ({@link folkClip}), so one authored body serves every
 * resident of that build. A few residents are their own character instead, and their appearance
 * names a bespoke sheet ({@link BESPOKE_FOLK_SHEETS}; FS-R4MYX R18). Whatever does not resolve
 * falls back to the default villager, never to pixel art. Function NPCs are their own characters, whose role reads from the silhouette.
 * The notice board is the one NPC that is no person: it is drawn from a prop sheet ({@link npcProp};
 * FS-S7HGK R17), never through `folkLook`.
 *
 * Pure, so it is tested without a canvas; the scene plays the result through
 * `CharacterAnimator`, as it does a player.
 */

import type { NPCState } from "@/types/gameState";
import { variantClip, type CharacterLook } from "./character";

/** The fallback: an ordinary villager in the trousers build's first palette. */
export const DEFAULT_RESIDENT_SHEET = "folk_resident_trousers";

/**
 * The NPCs drawn as a baked prop rather than a person, by function, and the prop's sheet: the
 * notice board (FS-S7HGK R17). Such an NPC stands still where the server puts it: no folk sheet,
 * no walk, no facing.
 */
export const PROP_NPC_SHEETS = {
  notice_board: "notice_board",
} as const satisfies Partial<Record<NPCState["function"], string>>;

/** A function drawn as a prop. */
type PropFunction = keyof typeof PROP_NPC_SHEETS;

/** The prop sheet an NPC is drawn from, or none for a person (FS-S7HGK R17). */
export function npcProp(npc: Pick<NPCState, "function">): string | undefined {
  return Object.hasOwn(PROP_NPC_SHEETS, npc.function)
    ? PROP_NPC_SHEETS[npc.function as PropFunction]
    : undefined;
}

/**
 * Each function NPC's own character. The Elder, the storyteller, is an ordinary townsman; the
 * Confessor keeps his bespoke sheet as a function NPC (FS-8RZ51 § Change: A reset at the
 * Confessor, U30). The notice board is a prop, not here ({@link PROP_NPC_SHEETS}).
 */
export const FUNCTION_NPC_SHEETS: Record<
  Exclude<NPCState["function"], "" | PropFunction>,
  string
> = {
  storyteller: DEFAULT_RESIDENT_SHEET,
  storekeeper: "folk_quartermaster",
  confessor: "folk_confessor",
};

/**
 * The residents drawn from a sheet of their own rather than a build: their `appearance` names the
 * look (FS-R4MYX R18, amending FS-2325V §G.2). Until the sheet is baked they are the default
 * villager.
 */
export const BESPOKE_FOLK_SHEETS: Readonly<Record<string, string>> = {
  confessor: "folk_confessor",
  // Old Mosswick, the Meadows' hermit (FS-6J5F3 §E R35)
  hermit: "folk_hermit",
  // FS-RSRDG §G R45: Ishra the lantern-bearer, the Ashmar Sands' resident (I-RSRDG-16's bake)
  lantern_bearer: "folk_lantern_bearer",
  // Mother Silt, the Forlorn Fen's resident (FS-T1V3G, I-T1V3G-7's appearance `bog_witch`)
  bog_witch: "folk_bog_witch",
  // Brother Wend, the Wayfarers' Road's pilgrim (FS-W7RM2 §F R32, I-W7RM2-10's bake)
  road_pilgrim: "folk_road_pilgrim",
  // the Gatewarden's shade at the Greywold Barrens' castle door (FS-94CK3 §I R48), on `barrens_kit`
  gatewarden: "folk_gatewarden",
  // Tamsa, Ain Veshan's Keeper of the Spring (FS-R1SG7 §G R30, I-R1SG7-3's bake); the town's
  // other folk wear the robe build (`<palette>_robe`), a build like any other
  spring_keeper: "folk_spring_keeper",
};

/** The clips a resident plays: they idle and walk, and never fight or fall. */
const FOLK_CLIPS = ["idle", "walk"] as const;

/** The slice of the art library {@link folkLook} reads. */
export interface FolkSheets {
  sheet(name: string): { animations: Record<string, unknown> } | undefined;
}

/** A clip's manifest animation name under a palette variant: `walk` → `walk_slate`. */
export function folkClip(clip: string, variant: string | undefined): string {
  return variantClip(clip, variant);
}

/** The sheet and variant an NPC is drawn from. */
export function folkLook(
  npc: Pick<NPCState, "function" | "appearance">,
  art: FolkSheets,
): CharacterLook {
  const fallback = { sheet: DEFAULT_RESIDENT_SHEET, variant: undefined };
  if (npc.function !== "") {
    const own: Readonly<Record<string, string>> = FUNCTION_NPC_SHEETS;
    return Object.hasOwn(own, npc.function)
      ? { sheet: own[npc.function], variant: undefined }
      : fallback;
  }

  const appearance = npc.appearance ?? "";
  if (Object.hasOwn(BESPOKE_FOLK_SHEETS, appearance)) {
    const bespoke = BESPOKE_FOLK_SHEETS[appearance];
    return art.sheet(bespoke) ? { sheet: bespoke, variant: undefined } : fallback;
  }

  const [palette, build] = appearance.split("_");
  const sheet = build ? art.sheet(`folk_resident_${build}`) : undefined;
  if (!sheet) return fallback;

  const carries = FOLK_CLIPS.every(
    (clip) => folkClip(clip, palette) in sheet.animations,
  );
  return {
    sheet: `folk_resident_${build}`,
    variant: carries ? palette : undefined,
  };
}
