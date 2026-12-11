"use client";

import { useEffect, useRef, useState } from "react";
import * as Phaser from "phaser";
import { roundEveryObject } from "@/render/viewport";
import { BARROW } from "@/utils/theme";
import { QUEST_NOTICE_CARDS, QUEST_TAB_CARDS, type QuestTabCard } from "./questCards";
import { mountBoardNotices } from "./boardNoticesSheet";
import { mountQuestMarks } from "./questMarksSheet";
import { mountQuestNotices, type QuestNoticesScene } from "./questNoticesSheet";
import { mountQuestTab, type QuestTabScene } from "./questTabSheet";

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
 * and a field place them. The banner's chime is on /dev/sounds. And the inventory's Quest tab (FS-JSMBB §E R30),
 * the game's own panel, with a delivery item, a collected item stacked, and empty. And the notice board's notices
 * (FS-S7HGK W19): each rarity and each state, drawn by the window's own notice drawing.
 */
export default function QuestsPanel() {
  const notices = useRef<HTMLDivElement | null>(null);
  const marks = useRef<HTMLDivElement | null>(null);
  const boardNotices = useRef<HTMLDivElement | null>(null);
  const scene = useRef<QuestNoticesScene | null>(null);
  const [zoom, setZoom] = useState<Zoom>(1);
  const questTab = useRef<HTMLDivElement | null>(null);
  const tabScene = useRef<QuestTabScene | null>(null);
  const [tabCard, setTabCard] = useState<QuestTabCard>(QUEST_TAB_CARDS[0]);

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
    if (!questTab.current) return;
    const mounted = mountQuestTab(questTab.current, QUEST_TAB_CARDS[0]);
    tabScene.current = mounted.sheet;
    return () => {
      tabScene.current = null;
      mounted.unmount();
    };
  }, []);

  const showTabCard = (card: QuestTabCard) => {
    setTabCard(card);
    tabScene.current?.show(card);
  };

  useEffect(() => {
    if (!marks.current) return;
    const mounted = mountQuestMarks(marks.current, BARROW.charcoal, zoom);
    return () => mounted.unmount();
  }, [zoom]);

  useEffect(() => {
    if (!boardNotices.current) return;
    const mounted = mountBoardNotices(boardNotices.current, BARROW.charcoal, zoom);
    return () => mounted.unmount();
  }, [zoom]);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-text-dim">
        Quest notices and the QUEST COMPLETE banner, at the top of a 1080-wide view. A quest made ready shows its line and
        its banner; two made ready at once show their banners one after the other. A field&apos;s line is the town&apos;s.
        The banner&apos;s chime (quest_complete) plays on /dev/sounds.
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
      <p className="text-sm text-text-dim">
        The notice board&apos;s notices, drawn by the window&apos;s own notice drawing on its wooden board: one of each
        rarity (its pin, wax seal, border and name in the rarity&apos;s colour, the paper never), then one in each state:
        available, Taken stamped, ready with its glow and &quot;?&quot;, Done faded and stamped, and one chosen. The golden
        posts no legendary notice yet: that one is a golden notice in the legendary colour. Choosing a notice plays one of
        notice_pick_1–3 on /dev/sounds.
      </p>
      <div className="overflow-x-auto">
        <div ref={boardNotices} className="w-fit border border-border" />
      </div>
      <p className="text-sm text-text-dim">
        The inventory&apos;s Quest tab, the game&apos;s own panel in a 1080 × 720 view: one cell per quest item carried,
        a collected item&apos;s count from 2, and the empty tab&apos;s words. Hover a cell for its tip; a click, a drag or E
        on one does nothing. The quests are the shipped ones: the Herbwife&apos;s Sealed Letter and the Ploughman&apos;s Boar Hides.
      </p>
      <ul className="flex flex-wrap gap-2">
        {QUEST_TAB_CARDS.map((card) => (
          <li key={card.name}>
            <button type="button" className={card === tabCard ? chosen : button} onClick={() => showTabCard(card)}>
              {card.name}
            </button>
          </li>
        ))}
      </ul>
      <div className="overflow-x-auto">
        <div ref={questTab} className="w-fit border border-border" />
      </div>
    </div>
  );
}
