"use client";

import { useEffect, useRef, useState } from "react";
import * as Phaser from "phaser";
import { roundEveryObject } from "@/render/viewport";
import { BARROW } from "@/utils/theme";
import { QUEST_NOTICE_CARDS } from "./questCards";
import { mountQuestMarks } from "./questMarksSheet";
import { mountQuestNotices, type QuestNoticesScene } from "./questNoticesSheet";

// Rounded as the game is (ADR-0057), whichever page loaded Phaser first.
roundEveryObject(Phaser.GameObjects);

const ZOOMS = [1, 2] as const;
type Zoom = (typeof ZOOMS)[number];

const button = "rounded-[6px] border border-border px-3 py-1.5 text-sm text-text hover:bg-bg-card-2";
const chosen = "rounded-[6px] border border-brass px-3 py-1.5 text-sm text-text bg-bg-card-2";

/**
 * The Quests section (the owner's quests browser check, 2026-12-11; FS-VHYYH R54, R57): the top of a
 * 1080-wide view where a card says quest notices as the socket says them, drawn by the UI scene's own
 * notice layer and QUEST COMPLETE banner slot; and every NPC quest mark, on the town's folk as the town
 * and a field place them. The banner's chime is on /dev/sounds.
 */
export default function QuestsPanel() {
  const notices = useRef<HTMLDivElement | null>(null);
  const marks = useRef<HTMLDivElement | null>(null);
  const scene = useRef<QuestNoticesScene | null>(null);
  const [zoom, setZoom] = useState<Zoom>(1);

  useEffect(() => {
    if (!notices.current) return;
    const mounted = mountQuestNotices(notices.current, BARROW.pitch);
    scene.current = mounted.sheet;
    return () => {
      scene.current = null;
      mounted.unmount();
    };
  }, []);

  useEffect(() => {
    if (!marks.current) return;
    const mounted = mountQuestMarks(marks.current, BARROW.charcoal, zoom);
    return () => mounted.unmount();
  }, [zoom]);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-text-dim">
        Quest notices and the QUEST COMPLETE banner, at the top of a 1080-wide view. A quest made ready shows its line and
        its banner; two made ready at once show their banners one after the other. A field&apos;s line is the town&apos;s.
        The banner&apos;s chime (notify_important) plays on /dev/sounds.
      </p>
      <div className="overflow-x-auto">
        <div ref={notices} className="w-fit border border-border" />
      </div>
      <div>
        <button type="button" className={button} onClick={() => scene.current?.playAll(QUEST_NOTICE_CARDS)}>
          Play all in turn
        </button>
      </div>
      <ul className="flex flex-wrap gap-2">
        {QUEST_NOTICE_CARDS.map((card) => (
          <li key={card.name}>
            <button type="button" className={button} onClick={() => scene.current?.play(card)}>
              {card.name}
            </button>
          </li>
        ))}
      </ul>
      <p className="text-sm text-text-dim">
        NPC quest marks: an exclamation mark for a quest it gives that is available, a question mark for one ready to turn
        in to it (ready wins), none while a quest is in progress. Over the sigil or the name in the town, over the outlined
        name in a field.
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
        <div ref={marks} className="w-fit border border-border" />
      </div>
    </div>
  );
}
