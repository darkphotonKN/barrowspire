import { describe, expect, it, vi } from "vitest";
import { ControlsBadge } from "./ControlsBadge";

// FS-84N1G R3, R5–R9: the controls badge answers its press on the release, not on the press

function stage() {
  const zones: { handlers: Record<string, () => void> }[] = [];
  const self = <T extends object>(o: T): T =>
    new Proxy(o, { get: (t, prop) => (prop in t ? (t as Record<string | symbol, unknown>)[prop] : () => self(o)) }) as T;
  const scene = {
    add: {
      graphics: () => self({}),
      zone: () => {
        const z = { handlers: {} as Record<string, () => void> };
        zones.push(z);
        const api: Record<string, unknown> = {
          setDepth: () => api,
          setInteractive: () => api,
          on: (event: string, fn: () => void) => ((z.handlers[event] = fn), api),
        };
        return self(api);
      },
      text: () => self({ width: 80 }),
    },
  };
  return { scene: scene as never, zones };
}

describe("the controls badge (FS-84N1G R3, R5–R9)", () => {
  it("should answer a press on the release, not on the press", () => {
    const { scene, zones } = stage();
    const press = vi.fn();
    new ControlsBadge(scene, { press, hovered: () => {} });
    expect(zones[0].handlers.pointerdown).toBeUndefined();
    zones[0].handlers.pointerup();
    expect(press).toHaveBeenCalledTimes(1);
  });
});
