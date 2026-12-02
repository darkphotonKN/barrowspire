"use client";

import { useEffect, useRef, useState } from "react";
import * as Phaser from "phaser";
import { roundEveryObject } from "@/render/viewport";
import { BARROW } from "@/utils/theme";
import { MAP_MARKS_SHEET, MapMarksScene } from "./mapMarksSheet";

// Rounded as the game is (ADR-0057), whichever page loaded Phaser first.
roundEveryObject(Phaser.GameObjects);

const ZOOMS = [1, 2] as const;
type Zoom = (typeof ZOOMS)[number];

const button = "rounded-[6px] border border-border px-3 py-1.5 text-sm text-text hover:bg-bg-card-2";
const chosen = "rounded-[6px] border border-brass px-3 py-1.5 text-sm text-text bg-bg-card-2";

/**
 * The Map marks section (FS-310T5 §E R27): every glyph a run's minimap draws, today's four and the
 * found objects' families, each on the minimap's stone at its size and blown up 4x, drawn by the
 * minimap's own glyph drawing; at 1x or zoomed 2x to read the pixels.
 */
export default function MapMarksPanel() {
  const host = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState<Zoom>(1);

  useEffect(() => {
    if (!host.current) return;
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      width: MAP_MARKS_SHEET.width,
      height: MAP_MARKS_SHEET.height,
      zoom,
      parent: host.current,
      backgroundColor: BARROW.charcoal,
      render: { roundPixels: true, antialias: true, pixelArt: false },
      scene: [new MapMarksScene()],
    });
    return () => game.destroy(true);
  }, [zoom]);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-text-dim">
        Every run map mark: the amber ones can be acted on, the hazards (trap, chasm) are oxblood. Each at the map&apos;s
        size (9 x 9 in every mode) and blown up 4x.
      </p>
      <div className="flex flex-wrap items-center gap-2 text-sm text-text-dim">
        <span>Zoom</span>
        {ZOOMS.map((z) => (
          <button key={z} type="button" className={z === zoom ? chosen : button} onClick={() => setZoom(z)}>
            {z}x
          </button>
        ))}
      </div>
      <div className="overflow-x-auto">
        <div ref={host} className="w-fit border border-border" />
      </div>
    </div>
  );
}
