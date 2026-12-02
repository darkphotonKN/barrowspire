import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The tutorial-card calls (FS-PG5A4 §API surface): the read answers the account's seen card ids, the mark
 * a 204 with no body.
 */

type Api = typeof import("./api");

const requests: Request[] = [];
let answer: () => Response;

async function loadApi(): Promise<Api> {
  vi.resetModules();
  return import("./api");
}

beforeEach(() => {
  requests.length = 0;
  // openapi-fetch takes the global fetch when the client is made, so stub before loading.
  vi.stubGlobal("fetch", async (input: Request) => {
    requests.push(input);
    return answer();
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const json = (status: number, body: unknown) => () =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("apiClient.listSeenTutorialCards", () => {
  it("should GET the member's tutorials and answer the seen card ids", async () => {
    answer = json(200, { seen: ["welcome", "reveal_key"] });
    const { apiClient } = await loadApi();

    await expect(apiClient.listSeenTutorialCards()).resolves.toEqual(["welcome", "reveal_key"]);
    expect(requests[0].method).toBe("GET");
    expect(new URL(requests[0].url).pathname).toBe("/api/member/tutorials");
  });

  it("should answer none when the server sends no list", async () => {
    answer = json(200, { seen: null });
    const { apiClient } = await loadApi();

    await expect(apiClient.listSeenTutorialCards()).resolves.toEqual([]);
  });

  it("should throw when the read fails", async () => {
    answer = json(503, { status: 503, detail: "down", code: "SERVICE_UNAVAILABLE", errors: [] });
    const { apiClient } = await loadApi();

    const err = await apiClient.listSeenTutorialCards().catch((e: unknown) => e);
    expect((err as { code: string }).code).toBe("SERVICE_UNAVAILABLE");
  });
});

describe("apiClient.markTutorialCardSeen", () => {
  it("should POST to the card's seen path with no body and resolve on a 204", async () => {
    answer = () => new Response(null, { status: 204 });
    const { apiClient } = await loadApi();

    await expect(apiClient.markTutorialCardSeen("welcome")).resolves.toBeUndefined();
    expect(requests[0].method).toBe("POST");
    expect(new URL(requests[0].url).pathname).toBe("/api/member/tutorials/welcome/seen");
  });
});
