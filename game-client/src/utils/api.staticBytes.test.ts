import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchStaticBytes } from "./api";

// The owner's quests browser check, 2026-12-11: the dev sound board plays the interface sounds from their
// files (`public/audio/sfx/`), same-origin static assets fetched where a raw fetch is allowed (ADR-0001 §4).

describe("fetchStaticBytes", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("should hand back a static file's bytes", async () => {
    const bytes = new Uint8Array([1, 2, 3]).buffer;
    const fetched = vi.fn(async () => ({ ok: true, arrayBuffer: async () => bytes }));
    vi.stubGlobal("fetch", fetched);

    await expect(fetchStaticBytes("/audio/sfx/notify.m4a")).resolves.toBe(bytes);
    expect(fetched).toHaveBeenCalledWith("/audio/sfx/notify.m4a");
  });

  it("should hand back none for a file that is not there, or a fetch that fails", async () => {
    vi.stubGlobal("fetch", async () => ({ ok: false, status: 404 }));
    await expect(fetchStaticBytes("/audio/sfx/gone.m4a")).resolves.toBeNull();

    vi.stubGlobal("fetch", async () => {
      throw new TypeError("offline");
    });
    await expect(fetchStaticBytes("/audio/sfx/notify.m4a")).resolves.toBeNull();
  });
});
