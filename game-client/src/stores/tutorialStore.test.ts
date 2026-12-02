import { afterEach, describe, expect, it, vi } from "vitest";
import { useAuthStore } from "./authStore";
import { createTutorialStore, useTutorialStore, type TutorialApi } from "./tutorialStore";

// FS-PG5A4 §C R16–R17, §D R21–R24 (I-PG5A4-4): the account's seen tutorial cards, read once per load and
// marked on the button. A card is due only once the read answered, if unseen and not shown this load.

/** A read or a mark the test answers when it chooses. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function onStore() {
  const reads: ReturnType<typeof deferred<string[]>>[] = [];
  const marks: { id: string; answer: ReturnType<typeof deferred<void>> }[] = [];
  const api: TutorialApi = {
    list: () => {
      const read = deferred<string[]>();
      reads.push(read);
      return read.promise;
    },
    mark: (id) => {
      const answer = deferred<void>();
      marks.push({ id, answer });
      return answer.promise;
    },
  };
  const store = createTutorialStore({ api });
  const s = () => store.getState();
  /** The read sent, answered with `seen`, and settled. */
  const answered = async (seen: string[]) => {
    s().load();
    reads.at(-1)!.resolve(seen);
    await settle();
  };
  return { store, s, reads, marks, answered };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the welcome, read unseen (FS-PG5A4 R16, R22)", () => {
  it("should be due once, and marked on the press, never on the showing", async () => {
    const t = onStore();
    await t.answered([]);

    expect(t.s().claim("welcome")).toBe(true);
    expect(t.marks).toEqual([]);
    // shown this load: never due again this load (R16)
    expect(t.s().claim("welcome")).toBe(false);

    t.s().pressed("welcome");
    expect(t.marks.map((m) => m.id)).toEqual(["welcome"]);
    expect(t.s().claim("welcome")).toBe(false);
  });

  it("should not be due when the read says it was seen", async () => {
    const t = onStore();
    await t.answered(["welcome"]);

    expect(t.s().claim("welcome")).toBe(false);
    expect(t.s().claim("reveal_key")).toBe(true);
  });

  it("should ignore card ids it does not know", async () => {
    const t = onStore();
    await t.answered(["a_retired_card"]);

    expect(t.s().claim("welcome")).toBe(true);
  });
});

describe("never on a guess (FS-PG5A4 R17, R21)", () => {
  it("should hold every card until the read answers, then judge a trigger that asks again", async () => {
    const t = onStore();
    t.s().load();
    expect(t.s().claim("welcome")).toBe(false);

    t.reads[0].resolve([]);
    await settle();

    expect(t.s().claim("welcome")).toBe(true);
  });

  it("should hold every card when nothing has read yet", () => {
    const t = onStore();
    expect(t.s().claim("welcome")).toBe(false);
  });

  it("should read once per load", async () => {
    const t = onStore();
    t.s().load();
    t.s().load();
    t.reads[0].resolve([]);
    await settle();
    t.s().load();

    expect(t.reads).toHaveLength(1);
  });
});

describe("a failed read or mark (FS-PG5A4 R23, R24)", () => {
  it("should leave nothing due this load after a failed read, logged and read no more", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const t = onStore();
    t.s().load();
    t.reads[0].reject(new Error("down"));
    await settle();

    expect(t.s().claim("welcome")).toBe(false);
    t.s().load();
    expect(t.reads).toHaveLength(1);
    expect(warn).toHaveBeenCalled();
  });

  it("should keep a card whose mark failed from showing again this load, and log it", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const t = onStore();
    await t.answered([]);
    t.s().claim("welcome");
    t.s().pressed("welcome");

    t.marks[0].answer.reject(new Error("down"));
    await settle();

    expect(t.s().claim("welcome")).toBe(false);
    expect(t.marks).toHaveLength(1);
    expect(warn).toHaveBeenCalled();
  });
});

describe("sign-out (FS-PG5A4 Edge States)", () => {
  it("should drop the seen set and what was shown, and read again at the next load", async () => {
    const t = onStore();
    await t.answered(["reveal_key"]);
    t.s().claim("welcome");

    t.s().signedOut();
    expect(t.s().claim("reveal_key")).toBe(false);

    await t.answered([]);
    expect(t.reads).toHaveLength(2);
    expect(t.s().claim("welcome")).toBe(true);
    expect(t.s().claim("reveal_key")).toBe(true);
  });

  it("should drop a read still in flight at the sign-out", async () => {
    const t = onStore();
    t.s().load();
    t.s().signedOut();
    t.reads[0].resolve([]);
    await settle();

    expect(t.s().claim("welcome")).toBe(false);
  });
});

describe("the app's seen cards follow the signed-in member", () => {
  it("should be dropped when the member signs out", () => {
    useAuthStore.getState().setAuth({ accessToken: "a", refreshToken: "r", memberInfo: { id: "m1", email_verified: true } });
    useTutorialStore.setState({ read: "answered", seen: new Set(["welcome"]) });

    useAuthStore.getState().logout();

    expect(useTutorialStore.getState().read).toBe("unread");
    expect(useTutorialStore.getState().seen.size).toBe(0);
  });
});
