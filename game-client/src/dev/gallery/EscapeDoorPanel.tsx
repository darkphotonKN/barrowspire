"use client";

import { useEffect, useRef } from "react";
import * as Phaser from "phaser";
import { roundEveryObject } from "@/render/viewport";
import { BARROW } from "@/utils/theme";
import { ESCAPE_DOOR_SHEET, EscapeDoorScene } from "./escapeDoorSheet";

// Rounded as the game is (ADR-0057), whichever page loaded Phaser first.
roundEveryObject(Phaser.GameObjects);

/**
 * The Escape door section (FS-36KZS §G R38, R39): the door set into its chamber's back wall in each
 * facing, locked, unlocked, open and first seen unlocked, drawn by the run's own look and fed as a
 * broadcast would feed it, the unlock looping.
 */
export default function EscapeDoorPanel() {
  const host = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!host.current) return;
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      width: ESCAPE_DOOR_SHEET.width,
      height: ESCAPE_DOOR_SHEET.height,
      parent: host.current,
      backgroundColor: BARROW.charcoal,
      render: { roundPixels: true, antialias: true, pixelArt: false },
      scene: [new EscapeDoorScene()],
    });
    return () => game.destroy(true);
  }, []);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-text-dim">
        The escape door on the middle cell of its chamber&apos;s back row, one row per facing. Locked: a slab in the
        arch, dim runes, an iron bar. Unlocked: the bar dropped, the slab sunk, the runes lit, cold light on the floor.
        Open: the passage lit. Facing north or west, the door stands in a cut-away south or east wall and is cut away
        with it: its lower courses, the slab&apos;s and bar&apos;s stubs, the runes on the near face, and the passage&apos;s
        light behind the slab. The last column is the door first seen unlocked, playing its unlock once a run; under
        reduced motion it simply shows unlocked. Until the arch is baked, every door is the free-standing one.
      </p>
      <div className="overflow-x-auto">
        <div ref={host} className="w-fit border border-border" />
      </div>
    </div>
  );
}
