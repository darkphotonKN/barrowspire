"use client";

import { useEffect, useState, type CSSProperties } from "react";
import {
  iconCrop,
  itemIcon,
  type IconCrop,
  type IconSubject,
} from "@/render/art/itemIcons";
import {
  iconLook,
  lookSize,
  lookTintCss,
  type IconLook,
} from "@/render/art/potionLooks";
import { validateManifest, type ArtManifest } from "@/render/art/manifest";
import { retryableOnce } from "@/render/art/retryableOnce";
import { fetchArtManifest } from "@/utils/api";

// One manifest read per page load, shared by every icon on it. A failed read resolves to null
// (an empty well where the icon would be) rather than breaking the row it sits in, and is not
// cached: the next icon to mount tries again.
export const loadManifest = retryableOnce(async (): Promise<ArtManifest> => {
  const result = validateManifest(await fetchArtManifest());
  if (!result.ok) throw new Error("art manifest failed validation");
  return result.manifest;
});

/**
 * An item's baked icon in the DOM (FS-8EGFA req 32): the same icon the canvas draws, cropped
 * out of the icon atlas at the frame the sprite manifest gives. Decorative by default, since
 * the item's name always sits beside it; pass `label` where it stands alone.
 */
export default function ItemIcon({
  item,
  size = 40,
  label,
}: {
  item: IconSubject;
  size?: number;
  label?: string;
}) {
  const [art, setArt] = useState<ArtManifest | null>(null);
  useEffect(() => {
    let live = true;
    loadManifest().then((m) => live && setArt(m));
    return () => {
      live = false;
    };
  }, []);

  const look = iconLook(item);
  const crop = iconCrop(art, itemIcon(item), lookSize(size, look));
  return (
    <IconWell
      size={size}
      crop={crop}
      look={look}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}

/**
 * The dark well an icon sits in, and the icon cropped out of its atlas at `crop.size`, centred. A
 * tinted look (a potion size, FS-P9G8R S18) multiplies the crop by its tint and masks it with the
 * crop's own alpha, as Phaser's `setTint` does, so the well around the bottle stays untouched.
 */
export function IconWell({
  size,
  crop,
  look,
  ...aria
}: {
  size: number;
  crop: IconCrop | null;
  look: IconLook;
  role?: string;
  "aria-label"?: string;
  "aria-hidden"?: boolean;
}) {
  const tint = lookTintCss(look);
  const image: CSSProperties | undefined = crop
    ? {
        width: crop.size,
        height: crop.size,
        backgroundImage: `url(${crop.image})`,
        backgroundPosition: crop.position,
        backgroundSize: crop.sheetSize,
        backgroundRepeat: "no-repeat",
        ...(tint && {
          backgroundColor: tint,
          backgroundBlendMode: "multiply",
          maskImage: `url(${crop.image})`,
          maskPosition: crop.position,
          maskSize: crop.sheetSize,
          maskRepeat: "no-repeat",
          WebkitMaskImage: `url(${crop.image})`,
          WebkitMaskPosition: crop.position,
          WebkitMaskSize: crop.sheetSize,
          WebkitMaskRepeat: "no-repeat",
        }),
      }
    : undefined;
  return (
    <span
      {...aria}
      className="inline-flex shrink-0 items-center justify-center rounded-[6px] bg-bg-darker"
      style={{ width: size, height: size }}
    >
      {image && <span className="block" style={image} />}
    </span>
  );
}
