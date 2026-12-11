// The quest log corner icon's contact sheet (FS-VHYYH §G R52): the new icon beside the "Take a Contract"
// page roundel and the class book's icon, and the real corner row with all eight icons, rendered headless
// through the real Phaser renderers (`src/dev/gallery/questLogIconSheet.ts`), so what is approved is what
// ships.
//
//   npm run contact:quests            -> ../docs/art/quest-log-icon-contact-sheet.png
//   npm run contact:quests -- out.png -> out.png
//
// Its canvas is shot at render scales 1, 1.5 and 2, stacked top to bottom (`lib/contact.mjs` holds the
// headless plumbing and says what it needs).

import { join, resolve } from "node:path";
import { ART_DIR, renderSheet, settle, shootCanvas } from "./lib/contact.mjs";

const SCALES = [1, 1.5, 2];

const ENTRY = `
import * as Phaser from "phaser";
import { roundEveryObject, viewport } from "@/render/viewport";
import { QUEST_ICON_SHEET, mountQuestLogIconSheet } from "@/dev/gallery/questLogIconSheet";
roundEveryObject(Phaser.GameObjects);
mountQuestLogIconSheet(document.getElementById("host"));
window.setScale = (s) => viewport.set({ ...QUEST_ICON_SHEET, renderScale: s, cssScale: s });
`;

await renderSheet({
  entry: ENTRY,
  sourcefile: "questLogIconContact.ts",
  out: resolve(process.argv[2] ?? join(ART_DIR, "quest-log-icon-contact-sheet.png")),
  shots: async (page) => {
    const shots = [];
    for (const s of SCALES) {
      await page.evaluate((scale) => window.setScale(scale), s);
      await settle(page);
      shots.push(await shootCanvas(page));
    }
    return shots;
  },
});
