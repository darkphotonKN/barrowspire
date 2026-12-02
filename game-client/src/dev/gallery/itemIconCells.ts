import {
  ITEM_ICONS,
  iconCrop,
  type IconCrop,
  type ItemIconName,
} from "@/render/art/itemIcons";
import type { ArtManifest } from "@/render/art/manifest";
import {
  PLAIN_LOOK,
  POTION_LOOKS,
  lookSize,
  type IconLook,
} from "@/render/art/potionLooks";
import { POTION_SIZES } from "@/items/potionSize";
import {
  CURRENCY_KINDS,
  currencySvgFacets,
  type CurrencyKind,
} from "@/render/art/currencyIcons";
import { keySvgFacets } from "@/render/art/keyIcons";
import { carriedKeys } from "@/ui/keyCells";

export interface ItemIconCell {
  /** The baked icon's name, or a potion size's ("potion_health grand"). */
  name: string;
  /** Null when there is no manifest to crop from: the cell draws an empty well. */
  crop: IconCrop | null;
  /** How the icon is drawn over its crop: a potion size's tint, else as baked. */
  look: IconLook;
}

const cell = (
  manifest: ArtManifest | null,
  icon: ItemIconName,
  size: number,
  name: string,
  look: IconLook,
): ItemIconCell => ({
  name,
  crop: iconCrop(manifest, icon, lookSize(size, look)),
  look,
});

/**
 * One gallery cell per baked icon, read straight from ITEM_ICONS (FS-1819Q R9), then the health
 * potion once per size in its look (FS-P9G8R §Change: Potion sizes S18).
 */
export function itemIconCells(
  manifest: ArtManifest | null,
  size: number,
): ItemIconCell[] {
  return [
    ...ITEM_ICONS.map((name) => cell(manifest, name, size, name, PLAIN_LOOK)),
    ...POTION_SIZES.map((s) =>
      cell(
        manifest,
        "potion_health",
        size,
        `potion_health ${s}`,
        POTION_LOOKS[s],
      ),
    ),
  ];
}

/** A code-built currency icon's card: its name, and its polygons as SVG in a `size` px box. */
export interface CurrencyIconCell {
  name: CurrencyKind;
  facets: { points: string; fill: string }[];
}

/** One card per run currency icon, code-built rather than baked (FS-T60CR §F R30). */
export function currencyIconCells(size: number): CurrencyIconCell[] {
  return CURRENCY_KINDS.map((name) => ({
    name,
    facets: currencySvgFacets(name, size),
  }));
}

/** A code-built carried key's card: its name, and its polygons as SVG in a `size` px box. */
export interface KeyIconCell {
  name: string;
  facets: { points: string; fill: string }[];
}

/**
 * One card per carried key's icon, in the bag's order (FS-310T5 §E R26), code-built rather than baked
 * (R10), each under its tip's name.
 */
export function keyIconCells(size: number): KeyIconCell[] {
  const all = carriedKeys({ seal: { key_carried: true }, reliquary_key_carried: true, cage_key_carried: true });
  return all.map((key) => ({ name: key.name, facets: keySvgFacets(key.kind, size) }));
}
