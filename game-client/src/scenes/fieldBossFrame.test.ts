import { describe, expect, it } from "vitest";
import { BOSS_LEASH_PX } from "@/render/creatures/targetPick";
import type { MonsterState, PlayerState } from "@/types/gameState";
import { FieldBossFrame, type BossFrameView } from "./fieldBossFrame";

// FS-THHST §G R32 (I-THHST-7): in a field an engaged boss shows the boss target frame, latched by
// the run's engagement rule with the field's players as the members; nothing else is framed.

const monster = (entity_id: string, fields: Partial<MonsterState> = {}): MonsterState => ({
  entity_id,
  archetype: "demon",
  name: "Demon",
  level: 5,
  elite: false,
  boss: true,
  position: { x: 500, y: 500 },
  facing: { x: 1, y: 0 },
  action: "idle",
  current_health: 400,
  max_health: 400,
  ...fields,
});

const player = (entity_id: string, x: number, y = 500) =>
  ({ entity_id, position: { x, y }, current_health: 100 }) as PlayerState;

/** The frame as the field drives it: what it was last told to name, and whether covered. */
function recordedFrame() {
  const seen: { target: MonsterState | null; covered: boolean }[] = [];
  const view: BossFrameView = {
    update: (_delta, target, covered) => void seen.push({ target, covered }),
    relayout: () => {},
    texts: () => [],
  };
  return { view, named: () => seen.at(-1)?.target?.entity_id ?? null, seen };
}

/** A field whose every monster is shown; one frame of it with `monsters` and `players`. */
function onField() {
  const frame = recordedFrame();
  const boss = new FieldBossFrame(frame.view);
  const tick = (monsters: MonsterState[], me: PlayerState | null, others: PlayerState[] = [], covered = false) =>
    boss.update(16, { current_player: me, other_players: others, monsters }, monsters, covered);
  return { ...frame, boss, tick };
}

describe("FieldBossFrame (FS-THHST §G R32: an engaged boss in a field shows the boss frame)", () => {
  it("should name a hurt boss near the player, and let it go at full health beyond every player's leash", () => {
    const { tick, named } = onField();
    tick([monster("d", { current_health: 300 })], player("me", 450));
    expect(named()).toBe("d");

    // healed but someone is still near: held
    tick([monster("d")], player("me", 450));
    expect(named()).toBe("d");

    // healed and out of range of everyone: let go
    tick([monster("d")], player("me", 500 + BOSS_LEASH_PX + 50));
    expect(named()).toBeNull();
  });

  it("should let go when the boss dies or leaves the state", () => {
    const { tick, named } = onField();
    tick([monster("d", { current_health: 300 })], player("me", 450));
    tick([monster("d", { current_health: 0, action: "dead" })], player("me", 450));
    expect(named()).toBeNull();

    tick([monster("d", { current_health: 300 })], player("me", 450));
    expect(named()).toBe("d");
    tick([], player("me", 450));
    expect(named()).toBeNull();
  });

  it("should frame no monster that is not a boss, hurt and next to the player or not", () => {
    const { tick, named } = onField();
    tick([monster("boar", { boss: false, archetype: "boar", name: "Boar", current_health: 5 })], player("me", 490));
    expect(named()).toBeNull();
  });

  it("should hold the latch while another player in the field stands within the leash", () => {
    const { tick, named } = onField();
    const far = player("me", 500 + BOSS_LEASH_PX + 50);
    tick([monster("d", { current_health: 300 })], far, [player("ally", 450)]);
    tick([monster("d")], far, [player("ally", 450)]);
    expect(named()).toBe("d");
    tick([monster("d")], far, []);
    expect(named()).toBeNull();
  });

  it("should not name an engaged boss whose sprite is not shown", () => {
    const frame = recordedFrame();
    const boss = new FieldBossFrame(frame.view);
    const hurt = monster("d", { current_health: 300 });
    boss.update(16, { current_player: player("me", 450), other_players: [], monsters: [hurt] }, [], false);
    expect(frame.named()).toBeNull();
  });

  it("should fade out with no state, and pass the cover on to the frame", () => {
    const frame = recordedFrame();
    const boss = new FieldBossFrame(frame.view);
    boss.update(16, undefined, [], true);
    expect(frame.seen.at(-1)).toEqual({ target: null, covered: true });
  });
});
