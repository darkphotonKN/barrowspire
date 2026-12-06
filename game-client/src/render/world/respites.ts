/**
 * A floor's respites on the canvas (FS-5FZ4J §J R51, R52): the healing fountain and the hallowed
 * altar, each drawn from its baked sheet on the resident `sealed` group at its server position, in
 * the frame its state names: the fountain full or dry, the altar dormant or prayed. The broadcast
 * is the whole truth: one no longer listed goes. The altar's sheet declares its candlelight, which
 * burns only while it is dormant (I-5FZ4J-8); the fountain declares none.
 *
 * And the Altar of Transferring Light (FS-544VP §E R26): drawn the same way, from its own sheet once
 * the manifest holds it and a stand-in until then, its held light always lit, as its own kind of
 * fixed light. It goes with its floor as the hallowed altar does.
 *
 * The hallowed altar is the E target (Pray) in reach until it is prayed at, and the Altar of
 * Transferring Light always (Send home, which opens its pick, FS-544VP §E R28); the fountain never is
 * (it heals whoever stands by it, on the server's tick). It drives the scene through the seal's own stage ({@link SealStage}), so
 * the scene draws, stands and lights a respite as it does a seal piece, and is tested without a
 * canvas, as `SummoningSet` is.
 */

import type { Point } from "@/render/iso/projection";
import type { FountainState, HallowedAltarState, TransferAltarState } from "@/types/gameState";
import type { FixedLightKind } from "./floorLights";
import type { SealStage } from "./seal";
import { TRANSFER_ALTAR_SHEET, fountainLook, hallowedAltarLook, transferAltarLook, type SealLook } from "./sealLooks";
import { INTERACT_RANGE } from "./stairs";

/**
 * What E reaches here: the hallowed altar, to Pray at (R52); the Altar of Transferring Light, to Send
 * home, which opens its pick (FS-544VP §E R28).
 */
export type RespiteTarget = { kind: "hallowed_altar" | "transfer_altar"; entityId: string };

/** The part of the seal's stage a respite needs: no decal, and one layer. */
export type RespiteStage<S extends { destroy(): void }> = Pick<SealStage<S>, "add" | "show" | "stand" | "glow">;

type Kind = "fountain" | "hallowed_altar" | "transfer_altar";

type Wire = FountainState | HallowedAltarState | TransferAltarState;

/**
 * Each respite's light among the floor's fixed lights, dropped as FS-8RBQY §C.6 orders it: the
 * hallowed altar's candles, the Altar of Transferring Light's held light; the fountain has none.
 */
const LIGHT: Record<Kind, FixedLightKind | null> = {
  fountain: null,
  hallowed_altar: "hallowed_altar",
  transfer_altar: "transfer_altar",
};

interface Drawn<S> {
  entityId: string;
  sprite: S;
  pos: Point;
  look: SealLook;
  /**
   * Its light burns: a hallowed altar not yet prayed at (its candles, and E reaches it), the Altar of
   * Transferring Light always. Never the fountain.
   */
  lit: boolean;
}

export class RespiteSet<S extends { destroy(): void }> {
  private readonly drawn = new Map<Kind, Drawn<S>>();

  /**
   * @param baked whether the art manifest holds a sheet: the Altar of Transferring Light draws its
   *   own once it does, a stand-in until then
   */
  constructor(
    private readonly stage: RespiteStage<S>,
    private readonly baked: (sheet: string) => boolean = () => false,
  ) {}

  /** Make the canvas match the broadcast. */
  sync(state: { fountain?: FountainState; hallowed_altar?: HallowedAltarState; transfer_altar?: TransferAltarState }): void {
    this.syncOne("fountain", state.fountain);
    this.syncOne("hallowed_altar", state.hallowed_altar);
    this.syncOne("transfer_altar", state.transfer_altar);
  }

  /**
   * The altar the interact key reaches from `me`, the nearer where both are in reach, or `null`: the
   * dormant hallowed altar (R52), and the Altar of Transferring Light, never spent (FS-544VP §E R28).
   */
  nearby(me: Point): RespiteTarget | null {
    return this.reach(me)?.target ?? null;
  }

  /** {@link nearby}'s target with how far it stands from `me`: what E weighs against the other targets in reach. */
  reach(me: Point): { target: RespiteTarget; distance: number } | null {
    let best: { target: RespiteTarget; distance: number } | null = null;
    for (const kind of ["hallowed_altar", "transfer_altar"] as const) {
      const altar = this.drawn.get(kind);
      if (!altar?.lit) continue;
      const distance = Math.hypot(me.x - altar.pos.x, me.y - altar.pos.y);
      if (distance < INTERACT_RANGE && (!best || distance < best.distance)) best = { target: { kind, entityId: altar.entityId }, distance };
    }
    return best;
  }

  /**
   * Whether the respite drawn for `entityId` stands in reach of `me`, nearer one or not: what keeps the
   * Altar of Transferring Light's pick open (FS-544VP §E R29).
   */
  inReach(entityId: string, me: Point): boolean {
    return [...this.drawn.values()].some((d) => d.entityId === entityId && Math.hypot(me.x - d.pos.x, me.y - d.pos.y) < INTERACT_RANGE);
  }

  /** The sprite drawn for one listed respite: what a prayer's or an offering's bar stands over (R54; FS-544VP §E R30). */
  drawnFor(entityId: string): S[] {
    return [...this.drawn.values()].filter((d) => d.entityId === entityId).map((d) => d.sprite);
  }

  /** Each respite drawn, with where it stands: what the hide rule and the fog read. */
  placed(): { readonly sprite: S; readonly pos: Point }[] {
    return [...this.drawn.values()].map(({ sprite, pos }) => ({ sprite, pos }));
  }

  /** Destroy every one, each light out first, and forget them. */
  clear(): void {
    for (const [kind, d] of this.drawn) this.drop(kind, d);
    this.drawn.clear();
  }

  /** Forget every one without touching them: the scene has already destroyed its objects. */
  forget(): void {
    this.drawn.clear();
  }

  /** What one respite in its state draws, and whether its light burns. */
  private respiteOf(kind: Kind, wire: Wire): { look: SealLook; lit: boolean } {
    if (kind === "fountain") return { look: fountainLook((wire as FountainState).dry), lit: false };
    if (kind === "transfer_altar") return { look: transferAltarLook(this.baked(TRANSFER_ALTAR_SHEET)), lit: true };
    const prayed = (wire as HallowedAltarState).prayed;
    return { look: hallowedAltarLook(prayed), lit: !prayed };
  }

  private syncOne(kind: Kind, wire: Wire | undefined): void {
    const held = this.drawn.get(kind);
    if (held && held.entityId !== wire?.entity_id) {
      this.drop(kind, held);
      this.drawn.delete(kind);
    }
    if (!wire) return;

    const { look, lit } = this.respiteOf(kind, wire);
    const light = LIGHT[kind];
    const pos = { x: wire.position.x, y: wire.position.y };
    const drawn = this.drawn.get(kind);
    if (!drawn) {
      const sprite = this.stage.add(look, pos, "standing", 0);
      if (lit && light) this.stage.glow(sprite, pos, true, light);
      this.drawn.set(kind, { entityId: wire.entity_id, sprite, pos, look, lit });
      return;
    }
    if (drawn.look.frame !== look.frame) {
      drawn.look = look;
      this.stage.show(drawn.sprite, look);
    }
    if (drawn.pos.x !== pos.x || drawn.pos.y !== pos.y) {
      drawn.pos = pos;
      this.stage.stand(drawn.sprite, pos, 0);
    }
    if (drawn.lit !== lit) {
      drawn.lit = lit;
      if (light) this.stage.glow(drawn.sprite, pos, lit, light);
    }
  }

  private drop(kind: Kind, d: Drawn<S>): void {
    const light = LIGHT[kind];
    if (d.lit && light) this.stage.glow(d.sprite, d.pos, false, light);
    d.sprite.destroy();
  }
}
