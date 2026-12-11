// The notice board's contact sheet (FS-S7HGK §Change: The notice board window, W7, W8, W11, W19; owner
// 2026-12-12, "old and worn"): the dev gallery's board notices card (`src/dev/gallery/boardNoticesSheet.ts`),
// a notice of each rarity and of each state on a strip of the window's own board, drawn by the window's own
// `drawBoard` and `drawNotice`, rendered headless, so what is approved is what ships.
//
//   npm run contact:board            -> ../docs/art/notice-board-window-worn.png
//   npm run contact:board -- out.png -> out.png
//
// Shot at zoom 1 (`lib/contact.mjs` holds the headless plumbing and says what it needs).

import { join, resolve } from "node:path";
import { ART_DIR, renderSheet, shootCanvas } from "./lib/contact.mjs";

const ENTRY = `
import { roundEveryObject } from "@/render/viewport";
import * as Phaser from "phaser";
import { BARROW } from "@/utils/theme";
import { mountBoardNotices } from "@/dev/gallery/boardNoticesSheet";
roundEveryObject(Phaser.GameObjects);
mountBoardNotices(document.getElementById("host"), BARROW.charcoal, 1);
`;

await renderSheet({
  entry: ENTRY,
  sourcefile: "boardNoticesContact.ts",
  out: resolve(process.argv[2] ?? join(ART_DIR, "notice-board-window-worn.png")),
  shots: async (page) => [await shootCanvas(page)],
});
