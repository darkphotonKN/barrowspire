"use client";

import { useEffect, useState } from "react";
import { IconWell, loadManifest } from "@/components/ItemIcon";
import type { ArtManifest } from "@/render/art/manifest";
import { currencyIconCells, itemIconCells, keyIconCells } from "./itemIconCells";

const SIZE = 64;

/**
 * Every baked item icon with its name under it (FS-1819Q R9), then each potion size in its look,
 * then the code-built gold, diamond and fulgurite icons (FS-T60CR §F R30), then the carried keys'
 * code-built icons (FS-310T5 §E R26).
 */
export default function ItemIconGrid() {
  const [art, setArt] = useState<ArtManifest | null>(null);
  useEffect(() => {
    let live = true;
    loadManifest().then((m) => live && setArt(m));
    return () => {
      live = false;
    };
  }, []);

  return (
    <ul className="flex flex-wrap gap-4">
      {itemIconCells(art, SIZE).map(({ name, crop, look }) => (
        <li
          key={name}
          className="flex w-20 flex-col items-center gap-1 text-xs text-text-dim"
        >
          <IconWell size={SIZE} crop={crop} look={look} aria-hidden />
          {name}
        </li>
      ))}
      {[...currencyIconCells(SIZE), ...keyIconCells(SIZE)].map(({ name, facets }) => (
        <li
          key={name}
          className="flex w-20 flex-col items-center gap-1 text-xs text-text-dim"
        >
          <svg
            width={SIZE}
            height={SIZE}
            viewBox={`0 0 ${SIZE} ${SIZE}`}
            aria-hidden
          >
            {facets.map((f, i) => (
              <polygon key={i} points={f.points} fill={f.fill} />
            ))}
          </svg>
          {name}
        </li>
      ))}
    </ul>
  );
}
