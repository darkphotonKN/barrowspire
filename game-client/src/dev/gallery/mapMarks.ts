/**
 * The map-marks card's glyphs (FS-310T5 §E R27): every run map mark, today's four and the found
 * objects' families, each named by what it marks. Built from {@link RUN_MARKS}, so a glyph added
 * there is on the card. Pure: the sheet draws them.
 */

import { RUN_MARKS, type MinimapFixture } from "@/ui/minimap";

type RunMark = MinimapFixture["kind"];

/** What each glyph marks, as the card captions it. */
const NAMES: Record<RunMark, string> = {
  switch: "Escape switch",
  "escape-door": "Escape door, way out",
  stairs: "Stairs up",
  "stairs-down": "Stairs down",
  "secret-door": "Secret door, passage",
  trap: "Trap",
  barrier: "Gate, portcullis, cage",
  pit: "Chasm",
  mechanism: "Lever, plate, block, brazier, winch",
  lore: "Mural, shrine, clue, tome",
  key: "Key lying",
  cache: "Loose stone",
  font: "Fountain, altar",
};

export const MAP_MARK_CARDS: readonly { kind: RunMark; name: string }[] = RUN_MARKS.map((kind) => ({ kind, name: NAMES[kind] }));
