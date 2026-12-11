// The notice board's contact sheet (FS-S7HGK §Change: The notice board window, W7, W8, W11, W19; owner
// 2026-12-12, "old and worn", then old dark wood, real nails, parchment and a hand): the dev gallery's board
// notices card (`src/dev/gallery/boardNoticesSheet.ts`), a notice of each rarity and of each state on a strip of
// the window's own board, drawn by the window's own `drawBoard` and `drawNotice`, rendered headless, so what is
// approved is what ships.
//
//   npm run contact:board                 -> ../docs/art/notice-board-window-parchment.png (render scale 2)
//   npm run contact:board -- out.png      -> out.png
//   npm run contact:board -- out.png 1    -> out.png at render scale 1
//
// The page writes in the game's faces, the notice hand (Fondamento) and the body serif (EB Garamond), fetched
// from Google Fonts as next/font fetches them at build: this one sheet needs the network, and offline it says so
// and Georgia stands in. `lib/contact.mjs` holds the headless plumbing and says what it needs.

import { join, resolve } from "node:path";
import { ART_DIR, renderSheet, shootCanvas } from "./lib/contact.mjs";

const scale = Number(process.argv[3] ?? 2);

const ENTRY = `
import { roundEveryObject, viewport } from "@/render/viewport";
import * as Phaser from "phaser";
import { BARROW } from "@/utils/theme";
import { mountBoardNotices } from "@/dev/gallery/boardNoticesSheet";
roundEveryObject(Phaser.GameObjects);
const link = Object.assign(document.createElement("link"), {
  rel: "stylesheet",
  href: "https://fonts.googleapis.com/css2?family=Fondamento&family=EB+Garamond:ital,wght@0,400;0,700;1,400&display=block",
});
document.head.appendChild(link);
const root = document.documentElement.style;
root.setProperty("--font-notice", "'Fondamento', Georgia, serif");
root.setProperty("--font-body", "'EB Garamond', Georgia, serif");
const faces = ["16px 'Fondamento'", "16px 'EB Garamond'", "bold 16px 'EB Garamond'", "italic 16px 'EB Garamond'"];
new Promise((done) => {
  link.onload = done;
  link.onerror = done;
  setTimeout(done, 8000);
})
  .then(() => Promise.all(faces.map((f) => document.fonts.load(f))))
  .then((loaded) => loaded.some((l) => !l.length) && console.warn("contact: a face did not load; Georgia stands in"))
  .catch(() => console.warn("contact: the faces did not load; Georgia stands in"))
  .then(() => {
    viewport.set({ width: 1080, height: 720, renderScale: ${scale}, cssScale: ${scale} });
    mountBoardNotices(document.getElementById("host"), BARROW.charcoal, ${scale});
  });
`;

await renderSheet({
  entry: ENTRY,
  sourcefile: "boardNoticesContact.ts",
  out: resolve(process.argv[2] ?? join(ART_DIR, "notice-board-window-parchment.png")),
  shots: async (page) => [await shootCanvas(page)],
});
