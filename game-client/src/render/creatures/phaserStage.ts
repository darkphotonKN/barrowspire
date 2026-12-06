import type * as Phaser from "phaser";
import { PLACEHOLDER_TEXTURE } from "@/render/art/library";
import { prefersReducedMotion } from "@/render/effects/mist";
import { viewport } from "@/render/viewport/viewport";
import type { HoundStage } from "./hounds";
import type { MonsterStage } from "./monsters";

/**
 * A Phaser scene as the monster roster's stage: every world with monsters draws them through the
 * same roster on its own scene (FS-77AB6 req 34–39, FS-X2F2H §Requirements 56).
 */
export function phaserMonsterStage(scene: Phaser.Scene): MonsterStage {
  return {
    sprite: () => scene.add.sprite(0, 0, PLACEHOLDER_TEXTURE),
    text: (content, style) => scene.add.text(0, 0, content, style),
    graphics: () => scene.add.graphics(),
    ground: () => scene.add.graphics(),
    renderScale: () => viewport.renderScale,
    reducedMotion: prefersReducedMotion(),
  };
}

/**
 * A Phaser scene as the hound set's stage (FS-X2CMM §I R47): the hound's sprite, its overhead bar, and its
 * ring and the mark of its hound bay (§J R49) laid on the floor at `groundDepth`, under everything that stands.
 */
export function phaserHoundStage(scene: Phaser.Scene, groundDepth: number): HoundStage {
  return {
    sprite: () => scene.add.sprite(0, 0, PLACEHOLDER_TEXTURE).setName("hound:body"),
    bar: () => scene.add.graphics().setName("hound:bar"),
    ring: () => scene.add.graphics().setName("hound:ring").setDepth(groundDepth),
    houndBay: () => scene.add.graphics().setName("hound:bay").setDepth(groundDepth),
    renderScale: () => viewport.renderScale,
    reducedMotion: prefersReducedMotion(),
  };
}
