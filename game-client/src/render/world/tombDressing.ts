/**
 * The tombs as drawn (FS-RSRDG §E R33–R35, §B R17): five interior levels in the tower's dark with
 * the tomb kit in them. The server's walls arrive by kind: a `wall`, or a keep-out with no kind, is
 * cut into sandstone-block masonry (`walls.ts`'s `TOMB_WALLS`, the wall-sheet option the tomb look
 * names); a `brazier`, `sarcophagus`, `canopic` or `rubble` stands its prop on its rect's middle, the
 * brazier a fixed light; any other kind is handed back for its stand-in. The golden's dressing
 * (`tombs_map.go`'s golden test writes it to `tombs.golden.json`, keyed by field id and imported here
 * as data, never hand-edited) stands at its points by look: gold heaps, burial urns, glyph panels and
 * open sarcophagi, never blocking; each gold heap glints above the light-map and casts no pool.
 *
 * Every choice is a hash of a position, never `Math.random`. Pure planning, no Phaser; `FieldScene`
 * draws it.
 */

import type { FieldId } from "@/assets/types/client";
import type { ArtLight } from "@/render/art/manifest";
// by path, not the barrel: the barrel pulls in the Phaser drawing helpers
import type { Point, Rect } from "@/render/iso/projection";
import golden from "./tombs.golden.json";
import type { FieldPiece, KeepOut } from "./fieldDressing";
import { tileHash } from "./ground";
import type { GoldenDressing, GoldenDressingLook } from "./sandsDressing";

/** The five tomb levels (FS-RSRDG §B R10), each its own interior world. */
export const TOMB_FIELDS = [
  "tomb_veiled_queen",
  "tomb_scribe_priest_1",
  "tomb_scribe_priest_2",
  "tomb_nine_kings_1",
  "tomb_nine_kings_2",
] as const satisfies readonly FieldId[];
export type TombField = (typeof TOMB_FIELDS)[number];

/** A tomb level's dressing entries, in the golden's order. */
const dressingOf = (field: TombField): readonly GoldenDressing[] => golden[field].dressing.map(({ x, y, look }) => ({ at: { x, y }, look }));

/** Each tomb level's dressing entries, by its field id. */
export const TOMB_DRESSING: Readonly<Record<TombField, readonly GoldenDressing[]>> = {
  tomb_veiled_queen: dressingOf("tomb_veiled_queen"),
  tomb_scribe_priest_1: dressingOf("tomb_scribe_priest_1"),
  tomb_scribe_priest_2: dressingOf("tomb_scribe_priest_2"),
  tomb_nine_kings_1: dressingOf("tomb_nine_kings_1"),
  tomb_nine_kings_2: dressingOf("tomb_nine_kings_2"),
};

/** How a keep-out kind is drawn on its rect: its sheet and animation, and the light it casts. */
export interface TombPropLook {
  sheet: string;
  animation?: string;
  tall: boolean;
  light?: ArtLight;
}

/** The tomb kit (FS-RSRDG §E R33–R34, §F R40): its keep-out props, its golden's looks, its glints. */
export interface TombKit {
  /** Each prop keep-out kind (§B R17), by dressing kind. */
  props: Readonly<Record<string, TombPropLook>>;
  /** Each golden dressing look's sheet. */
  dressing: GoldenDressingLook["sheets"];
  /** The looks that twinkle above the light-map, a glint in the dark that lights nothing. */
  glints: readonly string[];
}

/** A tomb prop keep-out as planned: the piece on its rect, with its kind and its rect, for the stand-in. */
export type TombPiece = FieldPiece & { kind: string; rect: Rect };

/**
 * The tomb kit's sheets. The brazier is the run's (resident), its flame relit for a tomb (§E R34:
 * radius 200, amber, flicker 0.6, in place of the run's wider pool); a dressing sarcophagus is drawn
 * shut and never moves, an open one open (§E R35); the rest the tomb kit's own (I-RSRDG-13's bake).
 */
export const TOMB_KIT: TombKit = {
  props: {
    brazier: { sheet: "brazier", tall: false, light: { offset: { x: 0, y: -58 }, radius: 200, color: "amber", flicker: 0.6 } },
    sarcophagus: { sheet: "sarcophagus", animation: "shut", tall: false },
    canopic: { sheet: "tomb_canopic", tall: false },
    rubble: { sheet: "tomb_rubble", tall: false },
  },
  dressing: {
    gold: { sheet: "tomb_gold", flat: false },
    urn: { sheet: "tomb_urn", flat: false, animation: "closed" },
    glyph_panel: { sheet: "tomb_glyph_panel", flat: false },
    sarcophagus_open: { sheet: "sarcophagus", flat: false, animation: "open" },
  },
  glints: ["gold"],
};

/** Whether a tomb keep-out of this kind is cut as masonry: a `wall`, or one with no kind (§E R33). */
export const isTombMasonry = (dressing: string | undefined): boolean => dressing === undefined || dressing === "wall";

const middle = (r: Rect): Point => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });

/**
 * A tomb level's prop keep-outs (§E R33): each kind the kit knows its piece on its rect's middle; the
 * masonry left out (cut by the wall sheets) and every other kind handed back, for its stand-in.
 */
export function planTombKeepOuts(keepOuts: readonly KeepOut[], kit: TombKit): { props: TombPiece[]; rest: KeepOut[] } {
  const props: TombPiece[] = [];
  const rest: KeepOut[] = [];
  for (const keepOut of keepOuts) {
    if (isTombMasonry(keepOut.dressing)) continue;
    const look = Object.hasOwn(kit.props, keepOut.dressing!) ? kit.props[keepOut.dressing!] : undefined;
    if (!look) {
      rest.push(keepOut);
      continue;
    }
    const at = middle(keepOut);
    const { x, y, width, height } = keepOut;
    props.push({
      kind: keepOut.dressing!,
      rect: { x, y, width, height },
      sheet: look.sheet,
      index: tileHash(Math.round(at.x), Math.round(at.y), 71),
      at,
      tall: look.tall,
      ...(look.animation ? { animation: look.animation } : {}),
      ...(look.light ? { light: look.light } : {}),
    });
  }
  return { props, rest };
}

/** The points a golden's glinting looks stand on (§E R34: gold twinkles and casts no pool). */
export function planTombGlints(entries: readonly GoldenDressing[], kit: Pick<TombKit, "glints">): Point[] {
  return entries.filter(({ look }) => kit.glints.includes(look)).map(({ at }) => at);
}
