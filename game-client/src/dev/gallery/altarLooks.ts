import type { ArtManifest } from "@/render/art/manifest";

const ART_URL = "/art/";

/**
 * The altar model's looks as the run draws them (FS-544VP §F R36): the Altar of Consecration
 * (FS-3103M), the hallowed altar (FS-5FZ4J) and the Altar of Transferring Light (FS-544VP), each
 * baked sheet in each of its states. A later look of the altar is added here.
 */
export const ALTAR_LOOKS = [
  { sheet: "altar", state: "dormant", name: "Altar of Consecration" },
  { sheet: "altar", state: "burned", name: "Altar of Consecration, burned" },
  { sheet: "hallowed_altar", state: "dormant", name: "Hallowed Altar" },
  { sheet: "hallowed_altar", state: "prayed", name: "Hallowed Altar, prayed" },
  { sheet: "transfer_altar", state: "lit", name: "Altar of Transferring Light" },
] as const;

/** A baked frame cut from its atlas as a CSS background, at the frame's own shape. */
export interface FrameCrop {
  image: string;
  width: number;
  height: number;
  /** `background-position`. */
  position: string;
  /** `background-size`: the whole atlas, scaled with the frame. */
  sheetSize: string;
}

export interface AltarLookCell {
  name: string;
  /** Null when the look is not baked, or there is no manifest yet: the cell stays empty. */
  crop: FrameCrop | null;
}

/** One cell per altar look, its frame cropped from the manifest's atlas at `scale`. */
export function altarLookCells(manifest: ArtManifest | null, scale: number): AltarLookCell[] {
  return ALTAR_LOOKS.map(({ sheet: name, state, name: label }) => {
    const sheet = manifest?.sheets[name];
    const atlas = sheet && manifest?.atlases[sheet.atlas];
    const frame = sheet?.animations[state]?.frames[0]?.[0];
    if (!sheet || !atlas || !frame) return { name: label, crop: null };
    const px = (n: number) => `${n * scale}px`;
    return {
      name: label,
      crop: {
        image: `${ART_URL}${atlas.image}`,
        width: sheet.frameWidth * scale,
        height: sheet.frameHeight * scale,
        position: `${px(-frame.x)} ${px(-frame.y)}`,
        sheetSize: `${px(atlas.width)} ${px(atlas.height)}`,
      },
    };
  });
}
