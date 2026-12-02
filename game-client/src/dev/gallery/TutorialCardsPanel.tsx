"use client";

import { useEffect, useRef, useState } from "react";
import * as Phaser from "phaser";
import { roundEveryObject, viewport } from "@/render/viewport";
import { TUTORIAL_SHEET, mountTutorialCards, type TutorialCardsScene } from "./tutorialCardsSheet";

// Rounded as the game is (ADR-0057), whichever page loaded Phaser first.
roundEveryObject(Phaser.GameObjects);

const SCALES = [1, 1.5, 2] as const;
type Scale = (typeof SCALES)[number];

const button = "rounded-[6px] border border-border px-3 py-1.5 text-sm text-text hover:bg-bg-card-2";
const chosen = "rounded-[6px] border border-brass px-3 py-1.5 text-sm text-text bg-bg-card-2";

/**
 * The Tutorial cards section (FS-PG5A4 R9): every card in the catalogue, the Left Alt card and the
 * welcome, drawn by the real piece at the size it stands in the game, under the game's dim, at render
 * scale 1, 1.5 or 2. Live: hover a button, press it to watch the card fade out and in again, or replay.
 */
export default function TutorialCardsPanel() {
  const host = useRef<HTMLDivElement | null>(null);
  const sheet = useRef<TutorialCardsScene | null>(null);
  const [scale, setScale] = useState<Scale>(1);

  useEffect(() => {
    if (!host.current) return;
    const mounted = mountTutorialCards(host.current);
    sheet.current = mounted.sheet;
    return () => {
      sheet.current = null;
      mounted.unmount();
    };
  }, []);

  useEffect(() => {
    viewport.set({ ...TUTORIAL_SHEET, renderScale: scale, cssScale: 1 });
  }, [scale]);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-text-dim">
        The one card piece, drawn from the catalogue: Look closer (Left Alt, the reveal) and The Spire (the welcome).
        Hover the button for its glow; press it to see the fade out and in.
      </p>
      <div className="flex flex-wrap items-center gap-2 text-sm text-text-dim">
        <span>Render scale</span>
        {SCALES.map((s) => (
          <button key={s} type="button" className={s === scale ? chosen : button} onClick={() => setScale(s)}>
            {s}
          </button>
        ))}
        <button type="button" className={`${button} ml-4`} onClick={() => sheet.current?.replay()}>
          Replay
        </button>
      </div>
      <div className="overflow-x-auto">
        <div ref={host} className="w-fit border border-border" />
      </div>
    </div>
  );
}
