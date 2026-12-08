// Each class's roll (FS-7P736 R15): a `roll` clip baked from its own rig, one whole forward turn in the
// server's 8/15 s (about 0.53 s), in the class's own look (the warrior a heavy shoulder roll, the mage a robe-tumbling
// roll, the archer a light tuck, the mercenary a low sword-held roll), on every class sheet and look.
import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { ROLL_ANIMATIONS, ROLL_CURL, ROLL_TURN, applyPose, clipsFor, groundPose, rollClip } from "./clips.js";
import { createRig } from "./rig.js";
import { boots, legs } from "./anatomy.js";
import {
  ARCHER_BUILD,
  ARCHER_SHEET,
  ARCHER_STYLE,
  BERSERKER_SHEET,
  BERSERKER_STYLE,
  KNIGHT_BUILD,
  KNIGHT_ROLL,
  KNIGHT_SHEET,
  KNIGHT_STYLE,
  MERCENARY_BUILD,
  MERCENARY_ROLL,
  MERCENARY_SHEET,
  MERCENARY_STYLE,
  WIZARD_BUILD,
  WIZARD_SHEET,
  WIZARD_STYLE,
  ARCHER_ROLL,
  WIZARD_ROLL,
  SPELLWARDEN_STYLE,
  PYROMANCER_STYLE,
} from "./classStyles.js";
import { ROLL_DURATION_MS } from "../../../../src/render/world/rollPrediction";

function rigOf(build) {
  const rig = createRig(...build);
  legs(rig, new THREE.MeshBasicMaterial());
  boots(rig, new THREE.MeshBasicMaterial(), { top: 0.1 });
  return rig;
}
const at = (rig, b) => new THREE.Vector3().setFromMatrixPosition(rig.bones[b].matrixWorld);
const posed = (rig, p) => (applyPose(rig, p), groundPose(rig));

const CLASSES = [
  { name: "knight", build: KNIGHT_BUILD, style: KNIGHT_STYLE, sheet: KNIGHT_SHEET, roll: KNIGHT_ROLL },
  { name: "Berserker", build: KNIGHT_BUILD, style: BERSERKER_STYLE, sheet: BERSERKER_SHEET, roll: KNIGHT_ROLL },
  { name: "wizard", build: WIZARD_BUILD, style: WIZARD_STYLE, sheet: WIZARD_SHEET, roll: WIZARD_ROLL },
  { name: "archer", build: ARCHER_BUILD, style: ARCHER_STYLE, sheet: ARCHER_SHEET, roll: ARCHER_ROLL },
  { name: "mercenary", build: MERCENARY_BUILD, style: MERCENARY_STYLE, sheet: MERCENARY_SHEET, roll: MERCENARY_ROLL },
];

describe("the roll's clip (FS-7P736 R15)", () => {
  it("plays once in the server's roll time: 8 frames at 15 fps, the client's ROLL_DURATION_MS", () => {
    const { roll } = ROLL_ANIMATIONS;
    expect([roll.frames, roll.fps, roll.loop]).toEqual([8, 15, false]);
    expect((roll.frames / roll.fps) * 1000).toBe(ROLL_DURATION_MS);
    expect(ROLL_TURN).toHaveLength(roll.frames);
    expect(ROLL_CURL).toHaveLength(roll.frames);
  });

  it.each(CLASSES)("is the last clip on the $name's sheet, after every clip the sheet had", ({ sheet }) => {
    expect(sheet.animations.roll).toBe(ROLL_ANIMATIONS.roll);
    const clips = Object.keys(sheet.animations).filter((a) => a !== "attack_offhand");
    expect(clips.at(-1)).toBe("roll");
  });
});


