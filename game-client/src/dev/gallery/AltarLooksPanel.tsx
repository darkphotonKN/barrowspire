"use client";

import { useEffect, useState } from "react";
import { loadManifest } from "@/components/ItemIcon";
import type { ArtManifest } from "@/render/art/manifest";
import { altarLookCells } from "./altarLooks";

/** Baked px to screen px: the run draws these at 1, so 2 shows the pixels. */
const SCALE = 2;

/**
 * The Altar looks section (FS-544VP §F R36): the altar model's baked looks, the Altar of
 * Consecration, the hallowed altar and the Altar of Transferring Light, each state named. The
 * sprites only: each look's light is the run's, drawn there, not here.
 */
export default function AltarLooksPanel() {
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
      {altarLookCells(art, SCALE).map(({ name, crop }) => (
        <li key={name} className="flex w-44 flex-col items-center gap-1 text-xs text-text-dim">
          <span className="flex h-32 w-44 items-center justify-center rounded-[6px] bg-bg-darker">
            {crop && (
              <span
                aria-hidden
                className="block"
                style={{
                  width: crop.width,
                  height: crop.height,
                  backgroundImage: `url(${crop.image})`,
                  backgroundPosition: crop.position,
                  backgroundSize: crop.sheetSize,
                  backgroundRepeat: "no-repeat",
                  imageRendering: "pixelated",
                }}
              />
            )}
          </span>
          {name}
        </li>
      ))}
    </ul>
  );
}
