"use client";

import type { ComponentType } from "react";
import dynamic from "next/dynamic";
import { FAMILIES, type Family } from "./families";
import ItemIconGrid from "./ItemIconGrid";
import AltarLooksPanel from "./AltarLooksPanel";

// Phaser loads with SSR off and in its own chunk, never the gallery route's (FS-1819Q R5).
const EffectsPanel = dynamic(() => import("./EffectsPanel"), {
  ssr: false,
  loading: () => <p className="text-sm text-text-muted">Loading effects...</p>,
});

// The tree's colours on a canvas of their own, in their own chunk (FS-8RZ51 §Change: A lit node glows
// in its own colour, L13).
const TreeColoursPanel = dynamic(() => import("./TreeColoursPanel"), {
  ssr: false,
  loading: () => <p className="text-sm text-text-muted">Loading tree colours...</p>,
});

// The class book's page roundels, the art gate's contact sheet, on a canvas of their own (FS-X2CMM R46).
const PageRoundelsPanel = dynamic(() => import("./PageRoundelsPanel"), {
  ssr: false,
  loading: () => <p className="text-sm text-text-muted">Loading page roundels...</p>,
});

// The class book's open tome, on a sample book at its place in a run (FS-X2CMM §Change: the open tome).
const OpenTomePanel = dynamic(() => import("./OpenTomePanel"), {
  ssr: false,
  loading: () => <p className="text-sm text-text-muted">Loading the open tome...</p>,
});

// The player's own Health and resource bars, live, on a canvas of their own.
const ResourceBarsPanel = dynamic(() => import("./ResourceBarsPanel"), {
  ssr: false,
  loading: () => <p className="text-sm text-text-muted">Loading resource bars...</p>,
});

// The tutorial cards, the one piece drawn from its catalogue, on a canvas of their own (FS-PG5A4 R9).
const TutorialCardsPanel = dynamic(() => import("./TutorialCardsPanel"), {
  ssr: false,
  loading: () => <p className="text-sm text-text-muted">Loading tutorial cards...</p>,
});

// The run's map marks, every glyph named, drawn by the minimap's own glyph drawing (FS-310T5 R27).
const MapMarksPanel = dynamic(() => import("./MapMarksPanel"), {
  ssr: false,
  loading: () => <p className="text-sm text-text-muted">Loading map marks...</p>,
});

// The mystery wall shut, detected, worked and opening, by the run's own look (FS-36KZS R37).
const MysteryWallPanel = dynamic(() => import("./MysteryWallPanel"), {
  ssr: false,
  loading: () => <p className="text-sm text-text-muted">Loading the mystery wall...</p>,
});

// The escape door set into its chamber's back wall, every look and facing, by the run's own look (FS-36KZS R38, R39).
const EscapeDoorPanel = dynamic(() => import("./EscapeDoorPanel"), {
  ssr: false,
  loading: () => <p className="text-sm text-text-muted">Loading the escape door...</p>,
});

// The quest notices, the QUEST COMPLETE banner and the NPC quest marks, by the game's own pieces (FS-VHYYH
// R54, R57; the owner's quests browser check, 2026-12-11).
const QuestsPanel = dynamic(() => import("./QuestsPanel"), {
  ssr: false,
  loading: () => <p className="text-sm text-text-muted">Loading quests...</p>,
});

// One section per tracked family. Keyed by Family, so a family listed in families.ts with no
// section here fails the typecheck.
const SECTIONS: Record<Family, { title: string; Body: ComponentType }> = {
  effects: { title: "Effects", Body: EffectsPanel },
  "item-icons": { title: "Item icons", Body: ItemIconGrid },
  "tree-colours": { title: "Tree colours", Body: TreeColoursPanel },
  "page-roundels": { title: "Page roundels", Body: PageRoundelsPanel },
  "open-tome": { title: "Open tome", Body: OpenTomePanel },
  "resource-bars": { title: "Resource bars", Body: ResourceBarsPanel },
  "tutorial-cards": { title: "Tutorial cards", Body: TutorialCardsPanel },
  "map-marks": { title: "Map marks", Body: MapMarksPanel },
  "altar-looks": { title: "Altar looks", Body: AltarLooksPanel },
  "mystery-wall": { title: "Mystery wall", Body: MysteryWallPanel },
  "escape-door": { title: "Escape door", Body: EscapeDoorPanel },
  quests: { title: "Quests", Body: QuestsPanel },
};

export default function Gallery() {
  return (
    <main className="min-h-screen bg-bg-dark p-6 text-text">
      <h1 className="mb-6 text-xl uppercase tracking-[0.15em] text-text-dim">
        Dev gallery
      </h1>
      {FAMILIES.map((family) => {
        const { title, Body } = SECTIONS[family];
        return (
          <section key={family} className="mb-8">
            <h2 className="mb-3 text-sm uppercase tracking-[0.12em] text-text-dim">
              {title}
            </h2>
            <Body />
          </section>
        );
      })}
    </main>
  );
}
