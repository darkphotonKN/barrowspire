/**
 * A field's boss frame (FS-THHST §G R32): an engaged boss shows the run's boss target frame, its
 * name, level and health bar at boss size, latched by the run's engagement rule
 * ({@link BossEngagement}, FS-48CTQ §D.10–11) with the field's players as the members. It lets go
 * when the boss dies, leaves the state, or is back at full health beyond the leash of every player,
 * which a tethered reset brings about (FS-THHST R13).
 *
 * Only the boss part comes to the field: no hovered or last-hit monster is framed, and a monster
 * that is not a boss never is. The pieces are the run's ({@link TargetFrame}, {@link pickTarget}),
 * never a copy; the client decides nothing of the fight (R33), it reads the state.
 */

import type * as Phaser from "phaser";
import { BossEngagement, pickTarget } from "@/render/creatures/targetPick";
import { crispen, viewport } from "@/render/viewport";
import type { ClientGameState, MonsterState } from "@/types/gameState";
import { TargetFrame } from "@/ui/targetFrame";

/** What of the frame the field drives: each frame's target, a re-layout, and its text to crispen. */
export type BossFrameView = Pick<TargetFrame, "update" | "relayout" | "texts">;

/** The slice of a field's state the frame reads: its players and its monsters. */
export type FieldBossState = Pick<ClientGameState, "current_player" | "other_players" | "monsters">;

export class FieldBossFrame {
  private readonly bosses = new BossEngagement();

  constructor(private readonly view: BossFrameView) {}

  /**
   * One frame: `state` is the field's latest (none yet: fade out), `shown` the living monsters
   * whose sprites are shown, `covered` whether the top centre is held (the arrival card).
   */
  update(
    deltaMs: number,
    state: FieldBossState | undefined,
    shown: readonly MonsterState[],
    covered: boolean,
  ): void {
    let target: MonsterState | null = null;
    if (state) {
      const { current_player, other_players = [] } = state;
      const members = current_player ? [current_player, ...other_players] : other_players;
      target = pickTarget({
        shown,
        engagedBoss: this.bosses.observe(state.monsters ?? [], members, shown),
      });
    }
    this.view.update(deltaMs, target, covered);
  }

  /** Back to the view's centre, its text at the render scale of now (FS-ZAJMH R5, R13). */
  relayout(): void {
    this.view.relayout();
    crispen(this.view.texts());
  }
}

/** The field's boss frame on its scene: the run's target frame, top centre of the logical view. */
export function fieldBossFrameOnScene(scene: Pick<Phaser.Scene, "add">): FieldBossFrame {
  const frame = new TargetFrame(
    {
      text: (content, style) => scene.add.text(0, 0, content, style),
      graphics: () => scene.add.graphics(),
    },
    () => viewport.centerX,
    () => viewport.renderScale,
  );
  return new FieldBossFrame(frame);
}
