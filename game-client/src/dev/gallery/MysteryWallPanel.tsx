"use client";

import { useEffect, useRef } from "react";
import * as Phaser from "phaser";
import { roundEveryObject } from "@/render/viewport";
import { BARROW } from "@/utils/theme";
import { MYSTERY_WALL_SHEET, MysteryWallScene } from "./mysteryWallSheet";

// Rounded as the game is (ADR-0057), whichever page loaded Phaser first.
roundEveryObject(Phaser.GameObjects);

/**
 * The Mystery wall section (FS-36KZS §F R37): a tower room's wall shut, detected, worked and
 * opening, drawn by the run's own look and fed as a broadcast would feed it, looping.
 */
export default function MysteryWallPanel() {
  const host = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!host.current) return;
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      width: MYSTERY_WALL_SHEET.width,
      height: MYSTERY_WALL_SHEET.height,
      parent: host.current,
      backgroundColor: BARROW.charcoal,
      render: { roundPixels: true, antialias: true, pixelArt: false },
      scene: [new MysteryWallScene()],
    });
    return () => game.destroy(true);
  }, []);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-text-dim">
        The middle two pieces of each wall are the mystery wall. Shut, it is plain wall. Detected, a hairline seam
        outlines it. Worked through the 5 s timed interact, cracks spread and dust sifts down. Opened, it sinks into the
        floor. Under reduced motion there is no dust and no sink: it is simply gone.
      </p>
      <div className="overflow-x-auto">
        <div ref={host} className="w-fit border border-border" />
      </div>
    </div>
  );
}
