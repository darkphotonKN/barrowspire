import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SERVER_ADDR, SocketManager, TRAVEL_UNREACHABLE, type SocketLike } from "./SocketManager";
import { useGameStore } from "../../stores/gameStore";
import { useChatStore } from "../../stores/chatStore";
import { usePartyStore } from "../../stores/partyStore";
import { useAuthStore } from "../../stores/authStore";
import { useMailboxStore } from "../../stores/mailboxStore";
import { questLog, useQuestStore } from "../../stores/questStore";
import { questNotices, type QuestNotice } from "@/ui/questNotices";
import type { Character } from "@/characters/roster";
import { classDefaults } from "@/data/classDefaults";
import type { QuestDef } from "@/data/quests";

// One quest with a delivery item beside the golden's, which has none yet (FS-JSMBB slice 6): the socket's
// quest item notices read the golden's definitions, so the test lends it this one.
const LETTER = vi.hoisted(
  (): QuestDef => ({
    id: "fixture_letter",
    name: "A Sealed Letter",
    description: "Carry it.",
    giver: "herbwife",
    turn_in: "herbwife",
    poster: "",
    cadence: "",
    rarity: "",
    summary: "",
    prerequisites: { quests: [], min_level: 0, max_level: 0 },
    in_order: false,
    objectives: [
      { label: "Carry the letter to the Confessor", count: 1, kind: "npc_talked", filter: { npc: "confessor" }, note: "Given.", delivers: "sealed_letter" },
    ],
    rewards: { gold: 40, experience: 0, items: [] },
    quest_lines: { offer: ["Take this."], turn_in: ["Good."] },
    quest_items: [{ id: "sealed_letter", name: "Sealed Letter", description: "Wax over the fold.", icon: "scroll" }],
  }),
);
vi.mock("@/data/quests", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/data/quests")>();
  return { ...real, questDefinition: (id: string) => (id === LETTER.id ? LETTER : real.questDefinition(id)) };
});

/** A socket the test drives by hand: the server side of each event is a method. */
class FakeSocket implements SocketLike {
  readyState = 0; // CONNECTING
  sent: string[] = [];
  closedWith?: { code?: number; reason?: string };

  onopen: ((ev: any) => void) | null = null;
  onclose: ((ev: any) => void) | null = null;
  onerror: ((ev: any) => void) | null = null;
  onmessage: ((ev: any) => void) | null = null;

  constructor(public url: string) {}

  send(data: string) {
    this.sent.push(data);
  }

  close(code?: number, reason?: string) {
    this.closedWith = { code, reason };
    this.readyState = 3;
  }

  // the server's side
  open() {
    this.readyState = 1;
    this.onopen?.({});
  }
  receive(message: object) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
  serverClose(code: number, reason = "") {
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }
  /**
   * A handshake game-service refuses, as it really does: it upgrades first, so the socket OPENS,
   * then says auth_error and closes 4001 (game-service auth/middleware.go rejectWebSocket).
   */
  refuse() {
    this.open();
    this.receive({ action: "auth_error", payload: { message: "invalid or expired token" } });
    this.serverClose(4001, "invalid or expired token");
  }
  /** A server that cannot be reached, as a browser reports it: error, then close (1006), never open. */
  unreachable() {
    this.readyState = 3;
    this.onerror?.({ type: "error" });
    this.onclose?.({ code: 1006, reason: "" });
  }
}

const HOST = "ws://localhost:5669/game/ws";

function setup() {
  const sockets: FakeSocket[] = [];
  const manager = new SocketManager((url) => {
    const socket = new FakeSocket(url);
    sockets.push(socket);
    return socket;
  });

  manager.connectToGame("jwt-1", "Ash");
  const old = sockets[0];
  old.open();

  return { manager, sockets, old };
}

const handoff = (sessionId = "run-1", addr = HOST) => ({
  action: "world_handoff",
  payload: { addr, session_id: sessionId },
});
const runEntered = { action: "world_entered", payload: { session_id: "run-1", world_type: "run" } };

describe("SocketManager handoff", () => {
  let env: ReturnType<typeof setup>;
  beforeEach(() => {
    env = setup();
  });

  it("connects to the default server with the token on the way in", () => {
    expect(env.old.url).toBe(`${DEFAULT_SERVER_ADDR}?token=jwt-1&name=Ash`);
  });

  it("opens a socket to the host with the token and session id, keeping the old one open", () => {
    env.old.receive(handoff());

    expect(env.sockets).toHaveLength(2);
    expect(env.sockets[1].url).toBe(`${HOST}?token=jwt-1&session_id=run-1`);
    expect(env.old.closedWith).toBeUndefined();
  });

  // The host refuses by upgrading and then closing (4002), so an open socket is
  // not yet an accepted one. FS-K2HKP §Requirements 24.
  it("does not treat the new socket opening as acceptance", () => {
    env.old.receive(handoff());
    env.sockets[1].open();

    expect(env.old.closedWith).toBeUndefined();
  });

  it("swaps sockets on the host's world_entered: old closed with 1000, new one carries traffic", () => {
    const entered = vi.fn();
    env.manager.on("world_entered", entered);

    env.old.receive(handoff());
    const next = env.sockets[1];
    next.open();
    next.receive(runEntered);

    expect(env.old.closedWith).toEqual({ code: 1000, reason: "handoff" });
    expect(entered).toHaveBeenCalledWith(runEntered.payload);

    env.manager.sendMessage("move" as any, { vx: 1, vy: 0 } as any);
    expect(next.sent).toHaveLength(1);
    expect(env.old.sent).toHaveLength(0);
  });

  it("does not report a disconnect or an auth error when the old socket closes for a handoff", () => {
    const authError = vi.fn();
    env.manager.setOnAuthError(authError);

    env.old.receive(handoff());
    env.sockets[1].open();
    env.sockets[1].receive(runEntered);
    env.old.serverClose(4001);

    expect(authError).not.toHaveBeenCalled();
    expect(env.manager.getConnectionStatus()).toBe("connected");
  });

  it("ignores a second world_handoff for the run it is already moving to", () => {
    env.old.receive(handoff("run-1"));
    env.old.receive(handoff("run-1"));

    expect(env.sockets).toHaveLength(2);
  });

  it("stays on the old socket and says so when the host refuses (4002)", () => {
    const failed = vi.fn();
    env.manager.on("world_handoff_failed", failed);

    env.old.receive(handoff());
    env.sockets[1].open();
    env.sockets[1].serverClose(4002, "no seat");

    expect(env.old.closedWith).toBeUndefined();
    expect(failed).toHaveBeenCalledTimes(1);
    expect(env.manager.getConnectionStatus()).toBe("connected");

    env.manager.sendMessage("move" as any, { vx: 1, vy: 0 } as any);
    expect(env.old.sent).toHaveLength(1);
  });

  it("stays on the old socket when the host cannot be reached at all", () => {
    const failed = vi.fn();
    env.manager.on("world_handoff_failed", failed);

    env.old.receive(handoff());
    env.sockets[1].serverClose(1006);

    expect(env.old.closedWith).toBeUndefined();
    expect(failed).toHaveBeenCalledTimes(1);
  });

  it("reconnects to the original address when the handoff fails and the old socket is gone", () => {
    env.old.receive(handoff());
    env.old.readyState = 3;
    env.sockets[1].serverClose(4002);

    expect(env.sockets).toHaveLength(3);
    expect(env.sockets[2].url).toBe(`${DEFAULT_SERVER_ADDR}?token=jwt-1&name=Ash`);
  });

  it("reconnects to the host it moved to, not the server it started on", () => {
    env.old.receive(handoff());
    env.sockets[1].open();
    env.sockets[1].receive(runEntered);

    expect(env.manager.getServerAddress()).toBe(HOST);

    env.sockets[1].serverClose(1006);
    env.manager.reconnect();

    expect(env.sockets[2].url).toBe(`${HOST}?token=jwt-1&name=Ash`);
  });
});

describe("SocketManager field worlds (FS-X2F2H §Requirements 10, 14, 55, 60)", () => {
  // and its walls, kept before the scene switch hears it, so the field scene it starts has them
  // (FS-JMQ16 §H R35b, §G R30d; I-JMQ16-7)
  it("records the field a field's world_entered names, and its walls, before the switch hears it", () => {
    const { manager, old } = setup();
    const walls = [{ entity_id: "w1", position: { x: 10, y: 20 }, width: 40, height: 30 }];
    let wallsWhenHeard: unknown;
    const entered = vi.fn(() => (wallsWhenHeard = useGameStore.getState().fieldWalls));
    manager.on("world_entered", entered);

    old.receive({
      action: "world_entered",
      payload: { session_id: "meadows-1", world_type: "field", field: "gentle_meadows", walls },
    });

    expect(useGameStore.getState()).toMatchObject({
      sessionId: "meadows-1",
      worldType: "field",
      fieldId: "gentle_meadows",
    });
    expect(entered).toHaveBeenCalledOnce();
    expect(wallsWhenHeard).toEqual(walls);
  });

  it("hands a refusal's stable reason to the action's listener", () => {
    const { manager, old } = setup();
    const refused = vi.fn();
    manager.onError("enter_field", refused);

    old.receive({
      action: "enter_field",
      payload: { message: "Walk to the gate first.", reason: "not_at_gate" },
      error: "Walk to the gate first.",
    });

    expect(refused).toHaveBeenCalledWith({
      action: "enter_field",
      error: "Walk to the gate first.",
      message: "Walk to the gate first.",
      reason: "not_at_gate",
      payload: { message: "Walk to the gate first.", reason: "not_at_gate" },
    });
  });
});

describe("SocketManager refused actions (FS-QPDKN req 13, 14)", () => {
  const refusal = {
    action: "leave_run",
    payload: { message: "You are not in a delve." },
    error: "not in run",
  };

  it("hands an action's error reply to that action's own listener, not the global handler", () => {
    const { manager, old } = setup();
    const global = vi.fn();
    manager.setOnMessageError(global);
    const refused = vi.fn();
    manager.onError("leave_run", refused);

    old.receive(refusal);

    expect(refused).toHaveBeenCalledWith({
      action: "leave_run",
      error: "not in run",
      message: "You are not in a delve.",
      payload: { message: "You are not in a delve." },
    });
    expect(global).not.toHaveBeenCalled();
  });

  it("hands on the refusal's whole payload: a reset refusal's reset id (FS-8RZ51 § Change: A reset at the Confessor, U34)", () => {
    const { manager, old } = setup();
    const refused = vi.fn();
    manager.onError("reset_passive_tree", refused);

    const payload = { message: "Nothing to unlearn.", reason: "nothing_held", reset_id: "id-1" };
    old.receive({ action: "reset_passive_tree", error: "Nothing to unlearn.", payload });

    expect(refused).toHaveBeenCalledWith({
      action: "reset_passive_tree",
      error: "Nothing to unlearn.",
      message: "Nothing to unlearn.",
      reason: "nothing_held",
      payload,
    });
  });

  it("falls back to the global handler for an action nobody listens to, and once the listener is gone", () => {
    const { manager, old } = setup();
    const global = vi.fn();
    manager.setOnMessageError(global);
    const refused = vi.fn();
    manager.onError("leave_run", refused);

    old.receive({ ...refusal, action: "find_game" });
    manager.offError("leave_run");
    old.receive(refusal);

    expect(refused).not.toHaveBeenCalled();
    expect(global).toHaveBeenCalledTimes(2);
  });

  it("keeps an error reply away from the action's ordinary listener", () => {
    const { manager, old } = setup();
    const ordinary = vi.fn();
    manager.on("leave_run", ordinary);
    manager.onError("leave_run", vi.fn());

    old.receive(refusal);

    expect(ordinary).not.toHaveBeenCalled();
  });
});

describe("SocketManager chat (FS-WJGFJ §Requirements C20, C29: the socket feeds the chat store)", () => {
  const stamped = {
    message_id: "22222222-2222-4222-8222-222222222222",
    sender_id: "11111111-1111-4111-8111-111111111111",
    sender_name: "Wren",
    channel: "area",
    scope: "pod-host",
    sent_at: "2026-10-31T09:30:15.250Z",
    text: "hi",
  };

  it("puts a chat line in the chat store whether or not a scene listens, and still tells a listener", () => {
    const { manager, old } = setup();
    const heard = vi.fn();
    manager.on("chat", heard);

    old.receive({ action: "chat", payload: stamped });

    expect(useChatStore.getState().lines).toContainEqual({ kind: "line", ...stamped });
    expect(heard).toHaveBeenCalledWith(stamped);
  });

  it("keeps a malformed chat frame out of the store (review 2026-10-31)", () => {
    const { old } = setup();
    const before = useChatStore.getState().lines.length;

    old.receive({ action: "chat", payload: { text: "no channel, no id" } });
    old.receive({ action: "chat", payload: { ...stamped, channel: "shout" } });
    old.receive({ action: "chat_notice", payload: { code: 7 } });

    expect(useChatStore.getState().lines.length).toBe(before);
  });

  it("puts a chat_notice in the chat store as a system line", () => {
    const { old } = setup();

    old.receive({ action: "chat_notice", payload: { code: "channel_closed", text: "That channel is not open yet." } });

    expect(useChatStore.getState().lines).toContainEqual({
      kind: "system",
      code: "channel_closed",
      text: "That channel is not open yet.",
    });
  });

  it("shows a line refused for its item links like any other notice (FS-KBA4Q R28)", () => {
    const { old } = setup();
    const refusal = { code: "bad_item_link", text: "That item could not be shown. Your line was not sent." };

    old.receive({ action: "chat_notice", payload: refusal });

    expect(useChatStore.getState().lines).toContainEqual({ kind: "system", ...refusal });
  });
});

describe("SocketManager party (FS-R82NV §Requirements R21, R31: the socket feeds the party store and the chat window)", () => {
  const ME = "11111111-1111-4111-8111-111111111111";
  const update = {
    party_id: "99999999-9999-4999-8999-999999999999",
    leader_id: ME,
    members: [
      { player_id: ME, name: "Aldric", class: "warrior", joined_at: "2026-11-01T05:00:00Z", where: "hub", online: true },
    ],
    size: 2,
    reason: "joined",
    subject_id: ME,
  };

  beforeEach(() => {
    useAuthStore.setState({ memberInfo: { id: ME, email_verified: false } });
  });
  afterEach(() => {
    usePartyStore.setState({ party: null, invites: [], readyCheck: null });
    useAuthStore.setState({ memberInfo: null });
  });

  it("puts a party_update in the party store, and still tells a listener", () => {
    const { manager, old } = setup();
    const heard = vi.fn();
    manager.on("party_update", heard);

    old.receive({ action: "party_update", payload: update });

    expect(usePartyStore.getState().party).toEqual(update);
    expect(heard).toHaveBeenCalledWith(update);
  });

  it("keeps a malformed party_update out of the store", () => {
    const { old } = setup();

    old.receive({ action: "party_update", payload: { ...update, members: null } });

    expect(usePartyStore.getState().party).toBeNull();
  });

  it("puts a party_notice in the chat window as a system line in the client's own words (R36)", () => {
    const { old } = setup();

    old.receive({ action: "party_notice", payload: { code: "already_in_party", name: "Wren" } });

    expect(useChatStore.getState().lines.at(-1)).toMatchObject({
      kind: "system",
      code: "already_in_party",
      text: expect.stringContaining("Wren"),
    });
  });

  it("puts a party_ready_check in the party store, and still tells the scene's one listener (FS-BJNYC R23)", () => {
    const { manager, old } = setup();
    const heard = vi.fn();
    manager.on("party_ready_check", heard);
    const check = {
      check_id: "chk-1",
      leader_id: ME,
      expires_in_ms: 30_000,
      members: [{ player_id: ME, name: "Aldric", state: "accepted" }],
      outcome: "open",
    };

    old.receive({ action: "party_ready_check", payload: check });

    expect(usePartyStore.getState().readyCheck).toMatchObject({ check_id: "chk-1", answer: null });
    expect(heard).toHaveBeenCalledWith(check);

    old.receive({
      action: "party_ready_check",
      payload: { ...check, outcome: "cancelled", reason: "declined", names: ["Wren"] },
    });

    expect(usePartyStore.getState().readyCheck).toBeNull();
    expect(useChatStore.getState().lines.at(-1)).toMatchObject({
      kind: "system",
      text: expect.stringContaining("Wren"),
    });
  });

  it("keeps a malformed party_ready_check out of the store and from the scene", () => {
    const { manager, old } = setup();
    const heard = vi.fn();
    manager.on("party_ready_check", heard);

    old.receive({ action: "party_ready_check", payload: { check_id: "chk-1", outcome: "open" } });

    expect(usePartyStore.getState().readyCheck).toBeNull();
    expect(heard).not.toHaveBeenCalled();
  });

  it("says a party_enter's not_in_town with every name it carries, as the server sends it (FS-BJNYC R22)", () => {
    const { old } = setup();

    old.receive({ action: "party_notice", payload: { code: "not_in_town", names: ["Wren", "Mira"] } });

    expect(useChatStore.getState().lines.at(-1)).toMatchObject({
      kind: "system",
      code: "not_in_town",
      text: expect.stringContaining("Mira"),
    });
  });

  it("shows nothing for a party_notice whose names are not a list of names", () => {
    const { old } = setup();
    const before = useChatStore.getState().lines.length;

    old.receive({ action: "party_notice", payload: { code: "not_in_town", names: "Wren" } });
    old.receive({ action: "party_notice", payload: { code: "not_in_town", names: ["Wren", 7] } });

    expect(useChatStore.getState().lines.length).toBe(before);
  });

  it("shows nothing for a party_notice code it has no words for", () => {
    const { old } = setup();
    const before = useChatStore.getState().lines.length;

    old.receive({ action: "party_notice", payload: { code: "brand_new" } });
    old.receive({ action: "party_notice", payload: { name: "no code" } });

    expect(useChatStore.getState().lines.length).toBe(before);
  });

  const invite = {
    invite_id: "inv-1",
    party_id: "99999999-9999-4999-8999-999999999999",
    party_pod_addr: "10.0.0.7:5660",
    leader_name: "Wren",
    member_count: 2,
    size: 4,
    expires_at: "2026-11-01T05:01:00Z",
  };

  it("raises a prompt for a party_invite, and still tells a listener (R32)", () => {
    const { manager, old } = setup();
    const heard = vi.fn();
    manager.on("party_invite", heard);

    old.receive({ action: "party_invite", payload: invite });

    expect(usePartyStore.getState().invites).toMatchObject([invite]);
    expect(heard).toHaveBeenCalledWith(invite);
  });

  it("raises no prompt for a malformed party_invite", () => {
    const { old } = setup();

    old.receive({ action: "party_invite", payload: { ...invite, invite_id: null } });

    expect(usePartyStore.getState().invites).toEqual([]);
  });
});

// FS-NCC9J §Requirements R18, R20, R28; I-NCC9J-8. A travel's handoff is to a hub: no run, no
// seat; the client connects to the leader's server and enters its hub as the character it plays.
// What it enters with, and how a refusal is told, come in as a HubArrival: the socket only moves.
describe("SocketManager hub handoff (FS-NCC9J R20)", () => {
  const LEADER_POD = "ws://pod-a.test/game/ws";
  const hubHandoff = { action: "world_handoff", payload: { addr: LEADER_POD, hub: true } };
  const hubEntered = { action: "world_entered", payload: { session_id: "hub-a", world_type: "hub" } };
  const enterAs = { characterId: "c-1", class: "warrior", className: "warrior", characterName: "Marl", username: "Marl" };

  function hubSetup(character: typeof enterAs | null = enterAs) {
    const sockets: FakeSocket[] = [];
    const arrival = { enterHub: vi.fn(() => character), refused: vi.fn() };
    const manager = new SocketManager((url) => {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      return socket;
    }, arrival);
    manager.connectToGame("jwt-1", "Ash");
    const old = sockets[0];
    old.open();
    return { manager, sockets, old, arrival };
  }

  const sentOn = (socket: FakeSocket) => socket.sent.map((raw) => JSON.parse(raw));

  // A connection a server directed the client to make is seated where it lands, never
  // redirected back to the traveller's old pod. FS-MCYWK C19.
  it("connects to the leader's server, flagged redirected, and enters its hub as the arrival says once open", () => {
    const { old, sockets } = hubSetup();

    old.receive(hubHandoff);
    expect(sockets).toHaveLength(2);
    const next = sockets[1];
    expect(next.url).toBe(`${LEADER_POD}?token=jwt-1&name=Ash&redirected=1`);
    expect(old.closedWith).toBeUndefined();

    next.open();
    const [enter] = sentOn(next);
    expect(enter.action).toBe("enter_hub");
    expect(enter.payload.characterId).toBe("c-1");
    expect(sentOn(old).some((m) => m.action === "enter_hub")).toBe(false);
  });

  it("swaps sockets on the hub's world_entered, replays what came before it, and reconnects there afterwards", () => {
    const { manager, old, sockets } = hubSetup();
    const entered = vi.fn();
    const said = vi.fn();
    manager.on("world_entered", entered);
    manager.on("hub_greeting", said);

    old.receive(hubHandoff);
    sockets[1].open();
    sockets[1].receive({ action: "hub_greeting", payload: { hello: 1 } });
    expect(said).not.toHaveBeenCalled();
    sockets[1].receive(hubEntered);

    expect(old.closedWith).toEqual({ code: 1000, reason: "handoff" });
    expect(entered).toHaveBeenCalledWith(hubEntered.payload);
    expect(said).toHaveBeenCalledWith({ hello: 1 });
    expect(manager.getServerAddress()).toBe(LEADER_POD);

    sockets[1].serverClose(1006);
    manager.reconnect();
    expect(sockets[2].url).toBe(`${LEADER_POD}?token=jwt-1&name=Ash`);
  });

  it("never tells the delve's world_handoff listener: a travel is not a match", () => {
    const { manager, old } = hubSetup();
    const delve = vi.fn();
    manager.on("world_handoff", delve);

    old.receive(hubHandoff);

    expect(delve).not.toHaveBeenCalled();
  });

  it("stays on the old socket and has the refusal told when the hub refuses the entry", () => {
    const { manager, old, sockets, arrival } = hubSetup();
    old.receive(hubHandoff);
    const next = sockets[1];
    next.open();

    next.receive({
      action: "enter_hub",
      payload: { message: "The hub is full. Try again shortly." },
      error: "The hub is full. Try again shortly.",
    });

    expect(next.closedWith?.code).toBe(1000);
    expect(old.closedWith).toBeUndefined();
    expect(manager.isConnected()).toBe(true);
    expect(arrival.refused).toHaveBeenCalledWith("The hub is full. Try again shortly.");
    expect(sockets).toHaveLength(2);
  });

  it("reconnects to the server it was on when the hub refuses and the old socket died meanwhile", () => {
    const { old, sockets } = hubSetup();
    old.receive(hubHandoff);
    sockets[1].open();
    old.serverClose(1006);

    sockets[1].receive({ action: "enter_hub", payload: { message: "The hub is full." }, error: "The hub is full." });

    expect(sockets).toHaveLength(3);
    expect(sockets[2].url).toBe(`${DEFAULT_SERVER_ADDR}?token=jwt-1&name=Ash`);
  });

  it("stays on the old socket, and says so, when the leader's server cannot be reached", () => {
    const { manager, old, sockets, arrival } = hubSetup();
    old.receive(hubHandoff);

    sockets[1].serverClose(1006);

    expect(old.closedWith).toBeUndefined();
    expect(manager.isConnected()).toBe(true);
    expect(sockets).toHaveLength(2);
    expect(arrival.refused).toHaveBeenCalledWith(TRAVEL_UNREACHABLE);
  });

  it("moves nowhere, and says so, with no character to enter as", () => {
    const { old, sockets, arrival } = hubSetup(null);

    old.receive(hubHandoff);

    expect(sockets).toHaveLength(1);
    expect(arrival.refused).toHaveBeenCalledWith(TRAVEL_UNREACHABLE);
  });

  it("ignores a second travel while one is under way, and gives way to a run's handoff", () => {
    const { old, sockets } = hubSetup();
    old.receive(hubHandoff);
    old.receive(hubHandoff);
    expect(sockets).toHaveLength(2);

    old.receive(handoff());

    expect(sockets[1].closedWith).toEqual({ code: 1000, reason: "handoff_cancelled" });
    expect(sockets).toHaveLength(3);
    expect(sockets[2].url).toContain("session_id=run-1");
  });

  it("does not follow a redirect on the travel's connection once it is the game's (FS-MCYWK C17, C19)", () => {
    const { manager, old, sockets } = hubSetup();
    old.receive(hubHandoff);
    sockets[1].open();
    sockets[1].receive(hubEntered);

    sockets[1].receive({ action: "world_handoff", payload: { addr: "ws://pod-b/game/ws", reconnect: true } });

    expect(sockets).toHaveLength(2);
    expect(sockets[1].closedWith).toBeUndefined();
    expect(manager.getServerAddress()).toBe(LEADER_POD);
  });
});

describe("SocketManager redirect to the holding pod (FS-MCYWK C14–C19)", () => {
  const HOLDING = "ws://pod-a/game/ws";
  const redirect = (addr: string | null = HOLDING) => ({
    action: "world_handoff",
    payload: { ...(addr === null ? {} : { addr }), reconnect: true },
  });

  it("lets the landing socket go and connects to the holding pod as the same player, flagged redirected", () => {
    const { manager, old, sockets } = setup();

    old.receive(redirect());

    expect(sockets).toHaveLength(2);
    expect(sockets[1].url).toBe(`${HOLDING}?token=jwt-1&name=Ash&redirected=1`);
    expect(manager.getServerAddress()).toBe(HOLDING);
    expect(old.closedWith?.code).toBe(1000);
  });

  it("reads the landing socket's close as neither a disconnect nor an auth failure", () => {
    const { manager, old } = setup();
    const authError = vi.fn();
    manager.setOnAuthError(authError);
    const statuses: string[] = [];
    manager.onConnectionStatusChange((status) => statuses.push(status));

    old.receive(redirect());
    old.serverClose(4001);

    expect(authError).not.toHaveBeenCalled();
    expect(statuses).not.toContain("disconnected");
    expect(manager.getConnectionStatus()).toBe("connecting");
  });

  it("goes connected on open and dispatches what the holding pod sends as on any connection", () => {
    const { manager, old, sockets } = setup();
    const reconnected = vi.fn();
    manager.on("reconnected", reconnected);

    old.receive(redirect());
    const holding = sockets[1];
    holding.open();
    holding.receive({ action: "reconnected", payload: { x: 3 } });
    holding.receive({ action: "world_entered", payload: { session_id: "hub-a", world_type: "hub" } });

    expect(manager.getConnectionStatus()).toBe("connected");
    expect(reconnected).toHaveBeenCalledWith({ x: 3 });
    expect(useGameStore.getState().sessionId).toBe("hub-a");
    expect(useGameStore.getState().worldType).toBe("hub");

    manager.sendMessage("move" as any, { vx: 1, vy: 0 } as any);
    expect(holding.sent).toHaveLength(1);
    expect(old.sent).toHaveLength(0);
  });

  it("reconnects later to the holding pod plainly, without the redirected flag", () => {
    const { manager, old, sockets } = setup();

    old.receive(redirect());
    sockets[1].open();
    sockets[1].serverClose(1006);
    manager.reconnect();

    expect(sockets).toHaveLength(3);
    expect(sockets[2].url).toBe(`${HOLDING}?token=jwt-1&name=Ash`);
  });

  it("ignores a redirect on a connection it opened as redirected: one redirect per connect", () => {
    const { manager, old, sockets } = setup();

    old.receive(redirect());
    sockets[1].open();
    sockets[1].receive(redirect("ws://pod-b/game/ws"));

    expect(sockets).toHaveLength(2);
    expect(sockets[1].closedWith).toBeUndefined();
    expect(manager.getServerAddress()).toBe(HOLDING);
  });

  it("ignores a redirect with no addr, so the landing pod's close is an ordinary disconnect", () => {
    const { manager, old, sockets } = setup();

    old.receive(redirect(null));
    expect(sockets).toHaveLength(1);
    expect(old.closedWith).toBeUndefined();

    old.serverClose(1000);
    expect(manager.getConnectionStatus()).toBe("disconnected");
    expect(manager.getServerAddress()).toBe(DEFAULT_SERVER_ADDR);
  });

  it("falls back once to the default address, still redirected, when the holding pod cannot be reached", () => {
    const { manager, old, sockets } = setup();
    const authError = vi.fn();
    manager.setOnAuthError(authError);

    old.receive(redirect());
    const statuses: string[] = [];
    manager.onConnectionStatusChange((status) => statuses.push(status));
    sockets[1].unreachable();

    expect(sockets).toHaveLength(3);
    expect(sockets[2].url).toBe(`${DEFAULT_SERVER_ADDR}?token=jwt-1&name=Ash&redirected=1`);
    expect(manager.getServerAddress()).toBe(DEFAULT_SERVER_ADDR);
    expect(manager.getConnectionStatus()).toBe("connecting");
    // invisible beyond a brief connecting: no error painted before the fallback (R15)
    expect(statuses).not.toContain("error");

    sockets[2].unreachable();

    expect(sockets).toHaveLength(3);
    expect(manager.getConnectionStatus()).toBe("disconnected");
    expect(authError).not.toHaveBeenCalled();
  });

  it("is seated wherever the fallback lands, and a redirect there is not followed", () => {
    const { manager, old, sockets } = setup();

    old.receive(redirect());
    sockets[1].unreachable();
    sockets[2].open();
    sockets[2].receive(redirect());

    expect(manager.getConnectionStatus()).toBe("connected");
    expect(sockets).toHaveLength(3);
  });

  it("treats a redirected socket that opened and then closed as an ordinary close: no fallback", () => {
    const { manager, old, sockets } = setup();

    old.receive(redirect());
    sockets[1].open();
    sockets[1].serverClose(1006);

    expect(sockets).toHaveLength(2);
    expect(manager.getConnectionStatus()).toBe("disconnected");
    expect(manager.getServerAddress()).toBe(HOLDING);
  });

  it("still routes a 4001 on a redirected socket that opened to the auth error handler", () => {
    const { manager, old, sockets } = setup();
    const authError = vi.fn();
    manager.setOnAuthError(authError);

    old.receive(redirect());
    sockets[1].open();
    sockets[1].serverClose(4001);

    expect(authError).toHaveBeenCalledTimes(1);
    expect(sockets).toHaveLength(2);
  });

  it("does not fall back when the client itself disconnected while the redirect was connecting", () => {
    const { manager, old, sockets } = setup();

    old.receive(redirect());
    manager.disconnect();
    sockets[1].serverClose(1000); // the browser's close event for the client's own close

    expect(sockets).toHaveLength(2);
    expect(manager.getConnectionStatus()).toBe("disconnected");
  });
});

describe("SocketManager mailbox (FS-1GZGD R34, R43, A4: mail_arrived goes to the mailbox store)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("hands a mail_arrived to the mailbox store once, and still tells a listener", () => {
    const { manager, old } = setup();
    const arrived = vi.spyOn(useMailboxStore.getState(), "arrived").mockResolvedValue(undefined);
    const heard = vi.fn();
    manager.on("mail_arrived", heard);

    old.receive({ action: "mail_arrived", payload: {} });

    expect(arrived).toHaveBeenCalledTimes(1);
    expect(heard).toHaveBeenCalledWith({});
  });

  it("never sends a mail_arrived itself", () => {
    const { old } = setup();
    vi.spyOn(useMailboxStore.getState(), "arrived").mockResolvedValue(undefined);

    old.receive({ action: "mail_arrived", payload: {} });

    expect(old.sent.some((m) => JSON.parse(m).action === "mail_arrived")).toBe(false);
  });
});

describe("SocketManager quests (FS-VHYYH R25, R28, R29, R58: the socket feeds the quest store)", () => {
  const list = {
    held: [{ quest_id: "thin_the_dead", state: "in_progress", progress: [3] }],
    available: ["a_word_with_the_confessor"],
    cap: 20,
  };

  afterEach(() => {
    useQuestStore.setState({ held: [], available: [], cap: 0, refusal: null, accepting: null });
  });

  it("puts a quest_list in the quest store, and a quest_progress after it moves the count, with no scene listening", () => {
    const { old } = setup();

    old.receive({ action: "quest_list", payload: list });
    old.receive({ action: "quest_progress", payload: { quest_id: "thin_the_dead", objective: 0, progress: 4, state: "in_progress" } });

    expect(useQuestStore.getState().available).toEqual(["a_word_with_the_confessor"]);
    expect(questLog(useQuestStore.getState())[0].objectives[0].progress).toBe(4);
  });

  it("still tells a listener of each", () => {
    const { manager, old } = setup();
    const heard = vi.fn();
    manager.on("quest_list", heard);

    old.receive({ action: "quest_list", payload: list });

    expect(heard).toHaveBeenCalledWith(list);
  });

  it("keeps a malformed quest_list or quest_progress out of the store", () => {
    const { old } = setup();
    old.receive({ action: "quest_list", payload: list });

    old.receive({ action: "quest_list", payload: { ...list, held: null } });
    old.receive({ action: "quest_progress", payload: { quest_id: "thin_the_dead", objective: 0, progress: "4", state: "in_progress" } });

    expect(useQuestStore.getState().held).toEqual(list.held);
  });

  it.each(["accept_quest", "abandon_quest", "turn_in_quest"])("hands a refused %s to the quest store, never to the global handler", (action) => {
    const { manager, old } = setup();
    const global = vi.fn();
    manager.setOnMessageError(global);
    const payload = { quest_id: "thin_the_dead", message: "One thing at a time.", reason: "busy" };

    old.receive({ action, error: "One thing at a time.", payload });

    expect(useQuestStore.getState().refusal).toEqual({ command: action, ...payload });
    expect(global).not.toHaveBeenCalled();
  });

  it("still hands a quest command's refusal to that action's own listener", () => {
    const { manager, old } = setup();
    const refused = vi.fn();
    manager.onError("accept_quest", refused);

    old.receive({ action: "accept_quest", error: "Your quest log is full.", payload: { quest_id: "thin_the_dead", message: "Your quest log is full.", reason: "log_full" } });

    expect(refused).toHaveBeenCalledTimes(1);
    expect(useQuestStore.getState().refusal?.reason).toBe("log_full");
  });

  // FS-VHYYH R57: the quest notices, said on the quest notice channel for the UI scene to show.
  const listenNotices = () => {
    const said: QuestNotice[] = [];
    const stop = questNotices.listen((n) => void said.push(n));
    return { said, stop };
  };

  it("says no notice for the quest_list sent at a seat, and a progress line for a live quest_progress", () => {
    const { old } = setup();
    const { said, stop } = listenNotices();

    old.receive({ action: "quest_list", payload: list });
    old.receive({ action: "quest_progress", payload: { quest_id: "thin_the_dead", objective: 0, progress: 4, state: "in_progress" } });
    stop();

    expect(said).toEqual([{ kind: "progress", text: "Spire monsters put down: 4 / 15" }]);
  });

  it("says the ready line, from the store's move to ready to turn in, for the quest_progress that makes a quest ready", () => {
    const { old } = setup();
    const { said, stop } = listenNotices();

    old.receive({ action: "quest_list", payload: { ...list, held: [{ quest_id: "thin_the_dead", state: "in_progress", progress: [14] }] } });
    old.receive({ action: "quest_progress", payload: { quest_id: "thin_the_dead", objective: 0, progress: 15, state: "ready_to_turn_in" } });
    stop();

    // the ready notice names its quest: the quest complete banner's words (R57, owner 2026-12-11)
    expect(said).toEqual([
      { kind: "ready", text: "Spire monsters put down: 15 / 15. Thin the Dead is ready to turn in." },
    ]);
    expect(useQuestStore.getState().held[0].state).toBe("ready_to_turn_in");
  });

  // FS-JSMBB R23: what the player received, on the answer to their own accept alone.
  it("says what an accepted quest gave to carry on the quest list answering the player's own accept, and nothing at a seat", () => {
    const { old } = setup();
    const { said, stop } = listenNotices();
    const letter = { quest_id: "fixture_letter", state: "in_progress", progress: [0] };

    // a seat's list holding it: no accept waited on
    old.receive({ action: "quest_list", payload: { ...list, held: [letter] } });
    useQuestStore.getState().clear();
    old.receive({ action: "quest_list", payload: list });
    useQuestStore.getState().sentAccept("fixture_letter");
    old.receive({ action: "quest_list", payload: { ...list, held: [...list.held, letter] } });
    // a later list (a seat, a reconnect) says nothing again
    old.receive({ action: "quest_list", payload: { ...list, held: [...list.held, letter] } });
    stop();

    expect(said).toEqual([{ kind: "progress", text: "Received: Sealed Letter." }]);
    expect(useQuestStore.getState().accepting).toBeNull();
  });

  // FS-JSMBB Edge States: a quest list after a reconnect says nothing of items, even one holding an
  // accept the server took before the socket dropped.
  it("forgets an accept still waited on when the socket closes, so the reconnect's list says nothing", () => {
    const { old } = setup();
    const { said, stop } = listenNotices();
    const letter = { quest_id: "fixture_letter", state: "in_progress", progress: [0] };

    old.receive({ action: "quest_list", payload: list });
    useQuestStore.getState().sentAccept("fixture_letter");
    old.serverClose(1006);
    old.receive({ action: "quest_list", payload: { ...list, held: [...list.held, letter] } });
    stop();

    expect(said).toEqual([]);
    expect(useQuestStore.getState().accepting).toBeNull();
  });

  it("says the letter handed over on the quest_progress that meets its delivering objective", () => {
    const { old } = setup();
    const { said, stop } = listenNotices();

    old.receive({ action: "quest_list", payload: { ...list, held: [{ quest_id: "fixture_letter", state: "in_progress", progress: [0] }] } });
    old.receive({ action: "quest_progress", payload: { quest_id: "fixture_letter", objective: 0, progress: 1, state: "ready_to_turn_in" } });
    stop();

    expect(said).toEqual([{ kind: "ready", text: "Sealed Letter handed over. A Sealed Letter is ready to turn in." }]);
  });

  it("says what a quest_rewarded gave, and still tells its listener", () => {
    const { manager, old } = setup();
    const heard = vi.fn();
    manager.on("quest_rewarded", heard);
    const { said, stop } = listenNotices();
    const payload = {
      quest_id: "thin_the_dead",
      state: "done",
      given: { gold: 150, experience: 300, items: [{ template_id: "aa900000-0000-0000-0000-000000000003", quantity: 1 }] },
    };

    old.receive({ action: "quest_rewarded", payload });
    stop();

    expect(said).toEqual([{ kind: "rewarded", text: "Thin the Dead turned in: 150 gold, 300 experience, Superior Heal Potion." }]);
    expect(heard).toHaveBeenCalledWith(payload);
  });

  it("writes what a quest_rewarded gave into the chat window as a system line", () => {
    const { old } = setup();
    const payload = {
      quest_id: "thin_the_dead",
      state: "done",
      given: { gold: 150, experience: 0, items: [{ template_id: "aa900000-0000-0000-0000-000000000003", quantity: 1 }] },
    };

    old.receive({ action: "quest_rewarded", payload });

    expect(useChatStore.getState().lines.at(-1)).toEqual({
      kind: "system",
      code: "quest_rewarded",
      text: "Thin the Dead turned in: 150 gold, Superior Heal Potion.",
    });
  });

  it("writes nothing into the chat window for a malformed quest_rewarded", () => {
    const { old } = setup();
    const before = useChatStore.getState().lines.length;

    old.receive({ action: "quest_rewarded", payload: { quest_id: "thin_the_dead", state: "done", given: { gold: "150" } } });

    expect(useChatStore.getState().lines.length).toBe(before);
  });

  it("drops a malformed quest_rewarded unsaid", () => {
    const { old } = setup();
    const { said, stop } = listenNotices();

    old.receive({ action: "quest_rewarded", payload: { quest_id: "thin_the_dead", state: "done", given: { gold: "150" } } });
    stop();

    expect(said).toEqual([]);
  });

  it("sends the quest commands as the ActionMap names them", () => {
    const { manager, old } = setup();

    manager.sendMessage("accept_quest", { quest_id: "thin_the_dead" });
    manager.sendMessage("abandon_quest", { quest_id: "thin_the_dead" });
    manager.sendMessage("turn_in_quest", { quest_id: "thin_the_dead" });

    expect(old.sent.map((m) => JSON.parse(m)).map(({ action, payload }) => ({ action, payload }))).toEqual([
      { action: "accept_quest", payload: { quest_id: "thin_the_dead" } },
      { action: "abandon_quest", payload: { quest_id: "thin_the_dead" } },
      { action: "turn_in_quest", payload: { quest_id: "thin_the_dead" } },
    ]);
  });
});

// Review fix round 1 (FS-8RZ51 § Change: A reset at the Confessor, U36): every own state keeps the active
// character's specialization in the game store, so the controls panel and the next world's own look
// follow a reset landed late, one made in another tab, and a path newly taken.
describe("SocketManager the active character's specialization (FS-8RZ51 § Change: A reset at the Confessor, U36)", () => {
  const brand: Character = {
    id: "c1",
    name: "Brand",
    className: "warrior",
    level: 20,
    experience: 0,
    levelFloor: 0,
    ...classDefaults("warrior"),
    createdAt: "",
  };
  const state = (world_type: string, current_player: Record<string, unknown> | null) => ({
    session_id: "s-1",
    world_type,
    current_player: current_player && { entity_id: "me", username: "Brand", class: "warrior", position: { x: 0, y: 0 }, ...current_player },
    other_players: [],
  });
  afterEach(() => useGameStore.setState({ characters: [], activeCharacterId: null }));

  it.each(["hub", "field", "run"])("should take a specialization gained, then lost, from the own state in a %s", (world) => {
    useGameStore.setState({ characters: [brand], activeCharacterId: "c1" });
    const { old } = setup();

    old.receive(state(world, { specialization: "guardian" }));
    expect(useGameStore.getState().getActiveCharacter()?.specialization).toBe("guardian");

    old.receive(state(world, {}));
    expect(useGameStore.getState().getActiveCharacter()).not.toHaveProperty("specialization");
  });

  it("should have the store current before the scenes hear the state", () => {
    useGameStore.setState({ characters: [brand], activeCharacterId: "c1" });
    const { manager, old } = setup();
    const seen: (string | undefined)[] = [];
    manager.onGameStateUpdate(() => void seen.push(useGameStore.getState().getActiveCharacter()?.specialization));

    old.receive(state("hub", { specialization: "berserker" }));

    expect(seen).toEqual(["berserker"]);
  });

  it("should leave the specialization alone on a state with no own player", () => {
    useGameStore.setState({ characters: [{ ...brand, specialization: "guardian" }], activeCharacterId: "c1" });
    const { old } = setup();

    old.receive(state("run", null));

    expect(useGameStore.getState().getActiveCharacter()?.specialization).toBe("guardian");
  });
});

describe("SocketManager floor map (FS-KE075 §H.40: floor_map goes to the game store)", () => {
  const map = {
    session_id: "run-1",
    floor: 2,
    width: 1440,
    height: 960,
    walls: [{ house_id: "h1", entity_id: "w1", position: { x: 10, y: 20 }, width: 200, height: 20 }],
  };

  it("hands a floor_map to the game store, after the world it belongs to", () => {
    const { old } = setup();
    old.receive(runEntered);
    old.receive({ action: "floor_map", payload: map });

    expect(useGameStore.getState().floorMap).toEqual(map);
  });

  it("drops a floor_map that is not one", () => {
    const { old } = setup();
    old.receive(runEntered);
    old.receive({ action: "floor_map", payload: map });
    old.receive({ action: "floor_map", payload: { session_id: "run-1", floor: 3 } });

    expect(useGameStore.getState().floorMap).toEqual(map);
  });
});

describe("SocketManager currency plunder (FS-T60CR §F R27: currency_plunder goes to the run)", () => {
  it("hands a currency_plunder to the run's listener as sent", () => {
    const { manager, old } = setup();
    const heard = vi.fn();
    manager.on("currency_plunder", heard);

    old.receive({ action: "currency_plunder", payload: { taker: "Grimm", gold: 5, gem: "diamond", yours: false } });
    old.receive({ action: "currency_plunder", payload: { taker: "Grimm", gold: 0, yours: true } });

    expect(heard.mock.calls).toEqual([
      [{ taker: "Grimm", gold: 5, gem: "diamond", yours: false }],
      [{ taker: "Grimm", gold: 0, yours: true }],
    ]);
  });

  it("drops a currency_plunder that is not one", () => {
    const { manager, old } = setup();
    const heard = vi.fn();
    manager.on("currency_plunder", heard);

    old.receive({ action: "currency_plunder", payload: { taker: "Grimm", gold: "5", yours: false } });
    old.receive({ action: "currency_plunder", payload: { taker: "Grimm", gold: 5 } });
    old.receive({ action: "currency_plunder", payload: { taker: "Grimm", gold: 5, yours: true, gem: 1 } });

    expect(heard).not.toHaveBeenCalled();
  });
});

describe("SocketManager and the current access token (FS-ZPX58 §D)", () => {
  type Outcome = "renewed" | "refused" | "unavailable";
  const LEADER = "ws://pod-a.test/game/ws";
  const marl = { characterId: "c-1", class: "warrior", className: "warrior", characterName: "Marl", username: "Marl" };

  function signedIn(outcomes: Outcome[] = []) {
    const sockets: FakeSocket[] = [];
    const arrival = { enterHub: vi.fn(() => marl), refused: vi.fn() };
    const manager = new SocketManager((url) => {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      return socket;
    }, arrival);
    let token = "jwt-1";
    let renewals = 0;
    manager.setTokenSource(() => token);
    const renew = vi.fn(async (): Promise<Outcome> => {
      const outcome = outcomes[Math.min(renewals, outcomes.length - 1)] ?? "renewed";
      renewals++;
      if (outcome === "renewed") token = `jwt-${renewals + 1}`;
      return outcome;
    });
    const authError = vi.fn();
    manager.setOnAuthError(authError);
    manager.connectToGame("jwt-1", "Ash");
    return { manager, sockets, authError, renew, arrival, last: () => sockets[sockets.length - 1] };
  }

  /** Lets a renewal's promise settle and runs any backoff timer due by then. */
  const flush = async (ms = 0) => {
    await vi.advanceTimersByTimeAsync(ms);
  };

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("should open every socket with the token current at that moment (R20)", () => {
    const env = signedIn();
    let token = "jwt-1";
    env.manager.setTokenSource(() => token);
    env.sockets[0].open();

    token = "jwt-2";
    env.sockets[0].receive(handoff("run-1"));
    expect(env.sockets[1].url).toBe(`${HOST}?token=jwt-2&session_id=run-1`);

    env.sockets[1].serverClose(4002);
    token = "jwt-3";
    env.sockets[0].serverClose(1006);
    env.manager.reconnect();
    expect(env.last().url).toBe(`${DEFAULT_SERVER_ADDR}?token=jwt-3&name=Ash`);
  });

  it("should open a hub handoff with the current token (R20)", () => {
    const env = signedIn();
    let token = "jwt-1";
    env.manager.setTokenSource(() => token);
    env.sockets[0].open();

    token = "jwt-2";
    env.sockets[0].receive({ action: "world_handoff", payload: { addr: LEADER, hub: true } });

    expect(env.last().url).toBe(`${LEADER}?token=jwt-2&name=Ash&redirected=1`);
  });

  it("should renew and reconnect at once with the new token when the handshake is refused (R21)", async () => {
    const env = signedIn(["renewed"]);
    env.manager.setRenewSession(env.renew);

    env.sockets[0].refuse();
    await flush();

    expect(env.renew).toHaveBeenCalledTimes(1);
    expect(env.authError).not.toHaveBeenCalled();
    expect(env.sockets).toHaveLength(2);
    expect(env.sockets[1].url).toBe(`${DEFAULT_SERVER_ADDR}?token=jwt-2&name=Ash`);
  });

  it("should sign out only when renewal is refused (R21)", async () => {
    const env = signedIn(["refused"]);
    env.manager.setRenewSession(env.renew);

    env.sockets[0].refuse();
    await flush();

    expect(env.authError).toHaveBeenCalledTimes(1);
    expect(env.sockets).toHaveLength(1);
  });

  it("should not loop: a handshake refused again after a renewal retries only after a backoff (H1)", async () => {
    const env = signedIn(["renewed"]);
    env.manager.setRenewSession(env.renew);

    env.sockets[0].refuse();
    await flush();
    env.sockets[1].refuse(); // opened, then refused: opening proves nothing
    await flush();

    expect(env.sockets).toHaveLength(2);
    expect(env.renew).toHaveBeenCalledTimes(1);
    expect(env.authError).not.toHaveBeenCalled();
    expect(env.manager.getConnectionStatus()).toBe("connecting");

    await flush(999);
    expect(env.sockets).toHaveLength(2);
    await flush(1);
    expect(env.renew).toHaveBeenCalledTimes(2);
    expect(env.sockets).toHaveLength(3);
  });

  it("should back off further on every refusal, up to 30 s (H1)", async () => {
    const env = signedIn(["renewed"]);
    env.manager.setRenewSession(env.renew);

    env.sockets[0].refuse();
    await flush();
    const waits: number[] = [];
    for (let i = 0; i < 7; i++) {
      env.last().refuse();
      const before = env.sockets.length;
      let waited = 0;
      while (env.sockets.length === before) {
        await flush(250);
        waited += 250;
      }
      waits.push(waited);
    }

    expect(waits).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000]);
    expect(env.authError).not.toHaveBeenCalled();
  });

  it("should keep retrying with a backoff, never signing out, while renewal is unavailable (M3)", async () => {
    const env = signedIn(["unavailable"]);
    env.manager.setRenewSession(env.renew);

    env.sockets[0].refuse();
    await flush();
    expect(env.sockets).toHaveLength(2);
    env.sockets[1].refuse();
    await flush(1000);
    expect(env.sockets).toHaveLength(3);

    expect(env.authError).not.toHaveBeenCalled();
    expect(env.manager.getConnectionStatus()).toBe("connecting");
  });

  it("should start over once a socket is really let in: its first message is not auth_error (H1)", async () => {
    const env = signedIn(["renewed"]);
    env.manager.setRenewSession(env.renew);

    env.sockets[0].refuse();
    await flush();
    env.sockets[1].open();
    env.sockets[1].receive({ action: "world_entered", payload: { session_id: "hub-1", world_type: "hub" } });
    env.sockets[1].refuse();
    await flush();

    expect(env.renew).toHaveBeenCalledTimes(2);
    expect(env.sockets).toHaveLength(3);
  });

  it("should cancel a pending retry on disconnect", async () => {
    const env = signedIn(["renewed"]);
    env.manager.setRenewSession(env.renew);
    env.sockets[0].refuse();
    await flush();
    env.sockets[1].refuse();
    await flush();

    env.manager.disconnect();
    await flush(60_000);

    expect(env.sockets).toHaveLength(2);
  });

  it("should keep redirected=1 when the refused socket was a redirect target (L4, FS-MCYWK C17)", async () => {
    const env = signedIn(["renewed"]);
    env.manager.setRenewSession(env.renew);
    env.sockets[0].open();

    env.sockets[0].receive({ action: "world_handoff", payload: { addr: LEADER, reconnect: true } });
    env.sockets[1].refuse();
    await flush();

    expect(env.sockets).toHaveLength(3);
    expect(env.sockets[2].url).toBe(`${LEADER}?token=jwt-2&name=Ash&redirected=1`);
    // a redirect arriving on it is still never followed
    env.sockets[2].open();
    env.sockets[2].receive({ action: "world_handoff", payload: { addr: HOST, reconnect: true } });
    expect(env.sockets).toHaveLength(3);
  });

  it("should renew once and open the run handoff again when its host refuses the token (L4)", async () => {
    const env = signedIn(["renewed"]);
    env.manager.setRenewSession(env.renew);
    const failed = vi.fn();
    env.manager.on("world_handoff_failed", failed);
    env.sockets[0].open();

    env.sockets[0].receive(handoff("run-1"));
    env.sockets[1].refuse();
    await flush();

    expect(failed).not.toHaveBeenCalled();
    expect(env.sockets).toHaveLength(3);
    expect(env.sockets[2].url).toBe(`${HOST}?token=jwt-2&session_id=run-1`);

    env.sockets[2].open();
    env.sockets[2].receive(runEntered);
    expect(env.manager.getServerAddress()).toBe(HOST);
  });

  it("should report the run handoff failed when its host refuses the renewed token too (L4)", async () => {
    const env = signedIn(["renewed"]);
    env.manager.setRenewSession(env.renew);
    const failed = vi.fn();
    env.manager.on("world_handoff_failed", failed);
    env.sockets[0].open();

    env.sockets[0].receive(handoff("run-1"));
    env.sockets[1].refuse();
    await flush();
    env.sockets[2].refuse();
    await flush();

    expect(env.renew).toHaveBeenCalledTimes(1);
    expect(failed).toHaveBeenCalledTimes(1);
    expect(env.authError).not.toHaveBeenCalled();
  });

  it("should sign out when a refused handoff's renewal is refused (L4)", async () => {
    const env = signedIn(["refused"]);
    env.manager.setRenewSession(env.renew);
    env.sockets[0].open();

    env.sockets[0].receive(handoff("run-1"));
    env.sockets[1].refuse();
    await flush();

    expect(env.authError).toHaveBeenCalledTimes(1);
  });

  it("should renew once and open the hub handoff again, flagged redirected, when refused (L4)", async () => {
    const env = signedIn(["renewed"]);
    env.manager.setRenewSession(env.renew);
    env.sockets[0].open();

    env.sockets[0].receive({ action: "world_handoff", payload: { addr: LEADER, hub: true } });
    env.sockets[1].refuse();
    await flush();

    expect(env.arrival.refused).not.toHaveBeenCalled();
    expect(env.sockets).toHaveLength(3);
    expect(env.sockets[2].url).toBe(`${LEADER}?token=jwt-2&name=Ash&redirected=1`);

    env.sockets[2].refuse();
    await flush();
    expect(env.arrival.refused).toHaveBeenCalledWith(TRAVEL_UNREACHABLE);
  });

  it("should sign out on 4001 as before when no renewal is wired", () => {
    const env = signedIn();

    env.sockets[0].refuse();

    expect(env.authError).toHaveBeenCalledTimes(1);
  });
});

describe("SocketManager hands a renewed token to the server (FS-ZPX58 R27)", () => {
  function connected() {
    const sockets: FakeSocket[] = [];
    const manager = new SocketManager((url) => {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      return socket;
    });
    const messageError = vi.fn();
    manager.setOnMessageError(messageError);
    manager.connectToGame("jwt-1", "Ash");
    return { manager, sockets, messageError };
  }
  const sentOn = (socket: FakeSocket) => socket.sent.map((raw) => JSON.parse(raw));

  it("should send renew_token with the new token on the open game socket", () => {
    const { manager, sockets } = connected();
    sockets[0].open();

    manager.renewToken("jwt-2");

    expect(sentOn(sockets[0])).toEqual([
      expect.objectContaining({ action: "renew_token", payload: expect.objectContaining({ token: "jwt-2" }) }),
    ]);
  });

  it("should send nothing when the socket is not open", () => {
    const { manager, sockets } = connected();

    manager.renewToken("jwt-2"); // still connecting
    sockets[0].serverClose(1006);
    manager.renewToken("jwt-3"); // gone

    expect(sockets[0].sent).toEqual([]);
  });

  it("should never treat a refused renew_token as a session problem", () => {
    const { manager, sockets, messageError } = connected();
    sockets[0].open();
    manager.renewToken("jwt-2");

    sockets[0].receive({ action: "renew_token", error: "Too many token renewals.", payload: { message: "Too many token renewals." } });

    expect(messageError).not.toHaveBeenCalled();
    expect(sockets[0].closedWith).toBeUndefined();
  });
});

describe("SocketManager round 2: late opens and disposal (FS-ZPX58 L-a, L-b)", () => {
  type Outcome = "renewed" | "refused" | "unavailable";
  const marl = { characterId: "c-1", class: "warrior", className: "warrior", characterName: "Marl", username: "Marl" };

  function rig() {
    const sockets: FakeSocket[] = [];
    const arrival = { enterHub: vi.fn(() => marl), refused: vi.fn() };
    const manager = new SocketManager((url) => {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      return socket;
    }, arrival);
    let token = "jwt-1";
    manager.setTokenSource(() => token);
    const authError = vi.fn();
    manager.setOnAuthError(authError);
    manager.connectToGame("jwt-1", "Ash");
    return {
      manager,
      sockets,
      arrival,
      authError,
      setToken: (next: string) => {
        token = next;
      },
    };
  }
  const renewSent = (socket: FakeSocket) =>
    socket.sent.map((raw) => JSON.parse(raw)).filter((m) => m.action === "renew_token");
  /** A renewal the test settles by hand. */
  function deferredRenewal() {
    let settle!: (o: Outcome) => void;
    const renew = vi.fn(() => new Promise<Outcome>((r) => (settle = r)));
    return { renew, settle: (o: Outcome) => settle(o) };
  }

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("should hand over a token renewed while the game socket was still connecting, once it opens (L-a)", () => {
    const env = rig();

    env.setToken("jwt-2"); // renewed while CONNECTING: renewToken had no open socket
    env.manager.renewToken("jwt-2");
    env.sockets[0].open();

    expect(renewSent(env.sockets[0]).map((m) => m.payload.token)).toEqual(["jwt-2"]);
  });

  it("should send nothing on open when the token is the one the URL carried (L-a)", () => {
    const env = rig();

    env.sockets[0].open();

    expect(renewSent(env.sockets[0])).toEqual([]);
  });

  it("should hand over a token renewed while a run handoff was pending, once it is promoted (L-a)", () => {
    const env = rig();
    env.sockets[0].open();
    env.sockets[0].receive(handoff("run-1"));
    const next = env.sockets[1];
    next.open();

    env.setToken("jwt-2");
    env.manager.renewToken("jwt-2"); // reaches the old socket, not the pending one
    next.receive(runEntered);

    expect(renewSent(next).map((m) => m.payload.token)).toEqual(["jwt-2"]);
  });

  it("should hand over a token renewed while a hub handoff was pending, once it is promoted (L-a)", () => {
    const env = rig();
    env.sockets[0].open();
    env.sockets[0].receive({ action: "world_handoff", payload: { addr: "ws://pod-a.test/game/ws", hub: true } });
    const next = env.sockets[1];
    next.open();

    env.setToken("jwt-2");
    next.receive({ action: "world_entered", payload: { session_id: "hub-a", world_type: "hub" } });

    expect(renewSent(next).map((m) => m.payload.token)).toEqual(["jwt-2"]);
  });

  it("should do nothing with a renewal that resolves after disconnect: game socket (L-b)", async () => {
    const env = rig();
    const { renew, settle } = deferredRenewal();
    env.manager.setRenewSession(renew);

    env.sockets[0].refuse();
    await vi.advanceTimersByTimeAsync(0);
    expect(renew).toHaveBeenCalledTimes(1);
    env.manager.disconnect();
    settle("renewed");
    await vi.advanceTimersByTimeAsync(60_000);

    expect(env.sockets).toHaveLength(1);
    expect(env.authError).not.toHaveBeenCalled();
  });

  it("should do nothing with a refused renewal that resolves after disconnect (L-b)", async () => {
    const env = rig();
    const { renew, settle } = deferredRenewal();
    env.manager.setRenewSession(renew);

    env.sockets[0].refuse();
    await vi.advanceTimersByTimeAsync(0);
    env.manager.disconnect();
    settle("refused");
    await vi.advanceTimersByTimeAsync(0);

    expect(env.authError).not.toHaveBeenCalled();
  });

  it("should do nothing with a renewal that resolves after disconnect: run handoff (L-b)", async () => {
    const env = rig();
    const { renew, settle } = deferredRenewal();
    env.manager.setRenewSession(renew);
    env.sockets[0].open();

    env.sockets[0].receive(handoff("run-1"));
    env.sockets[1].refuse();
    env.manager.disconnect();
    settle("renewed");
    await vi.advanceTimersByTimeAsync(0);

    expect(env.sockets).toHaveLength(2);
  });

  it("should do nothing with a renewal that resolves after disconnect: hub handoff (L-b)", async () => {
    const env = rig();
    const { renew, settle } = deferredRenewal();
    env.manager.setRenewSession(renew);
    env.sockets[0].open();

    env.sockets[0].receive({ action: "world_handoff", payload: { addr: "ws://pod-a.test/game/ws", hub: true } });
    env.sockets[1].refuse();
    env.manager.disconnect();
    settle("renewed");
    await vi.advanceTimersByTimeAsync(0);

    expect(env.sockets).toHaveLength(2);
    expect(env.arrival.refused).not.toHaveBeenCalled();
  });
});

/**
 * The server takes who acts from the connection, never from the payload (FS-29KSH §Change: The
 * acting player is the connection's). Every client is told the others' ids, so a player_id on
 * the wire would only be one more field for a modified client to forge: none is sent, on any
 * action, whoever is signed in.
 */
describe("SocketManager wire: no player_id (FS-29KSH §Change: The acting player is the connection's)", () => {
  const ME = "11111111-1111-4111-8111-111111111111";
  const samples: Record<string, Record<string, unknown>> = {
    enter_hub: { characterId: "c-1", class: "mage", className: "mage", characterName: "Wren", username: "Wren" },
    move: { vx: 1, vy: 0 },
    attack: { enemy_entity_id: "m-1" },
    pickup: { itemId: "i-1" },
    use: { itemId: "i-1" },
    chat: { channel: "area", text: "well met" },
    find_game: {},
    interact: { entity_id: "e-1" },
    equip: { item_entity_id: "i-1" },
    unequip: { item_entity_id: "i-1" },
    cast_skill: { skill_id: "dash", target_x: 10, target_y: 20 },
    leave_run: {},
    leave_queue: {},
    leave_hub: {},
    start_solo: {},
    forfeit_run: {},
    request_floor_map: {},
    enter_field: { field: "meadows" },
    leave_field: {},
    drink_potion: {},
    renew_token: { token: "jwt-2" },
    party_create: {},
    party_invite: { name: "Kaelen" },
    party_kick: { target_id: "p-2" },
    party_transfer: { target_id: "p-2" },
    party_leave: {},
    party_accept: { invite_id: "inv-1" },
    party_decline: { invite_id: "inv-1" },
    party_travel: {},
    party_enter: {},
    party_ready: { check_id: "chk-1", accept: true },
  };

  beforeEach(() => {
    useAuthStore.setState({ memberInfo: { id: ME, email_verified: false } });
  });
  afterEach(() => {
    useAuthStore.setState({ memberInfo: null });
  });

  it.each(Object.keys(samples))("sends %s with its own fields and no player_id", (action) => {
    const { manager, old } = setup();

    manager.sendMessage(action as never, samples[action] as never);

    const sent = old.sent.map((raw) => JSON.parse(raw));
    expect(sent).toHaveLength(1);
    expect(sent[0].action).toBe(action);
    expect(sent[0].payload).toEqual(samples[action]);
    expect(sent[0].payload).not.toHaveProperty("player_id");
  });

  it("sends the renewed token with no player_id", () => {
    const { manager, old } = setup();

    manager.renewToken("jwt-2");

    const sent = old.sent.map((raw) => JSON.parse(raw));
    expect(sent.map((m) => m.action)).toEqual(["renew_token"]);
    expect(sent[0].payload).not.toHaveProperty("player_id");
  });
});

describe("SocketManager lost connection (FS-R6EYZ §A R1–R5: only a close the client did not choose)", () => {
  const LEADER = "ws://pod-a.test/game/ws";
  const marl = { characterId: "c-1", class: "warrior", className: "warrior", characterName: "Marl", username: "Marl" };

  /** Signed in on the default server, the game socket open, a lost listener counting. */
  function playing({ renewer = true } = {}) {
    const sockets: FakeSocket[] = [];
    const arrival = { enterHub: vi.fn(() => marl), refused: vi.fn() };
    const manager = new SocketManager((url) => {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      return socket;
    }, arrival);
    if (renewer) manager.setRenewSession(vi.fn(async () => "renewed" as const));
    const authError = vi.fn();
    manager.setOnAuthError(authError);
    const lost = vi.fn();
    const stop = manager.onConnectionLost(lost);
    manager.connectToGame("jwt-1", "Ash");
    sockets[0].open();
    return { manager, sockets, lost, stop, authError, last: () => sockets[sockets.length - 1] };
  }

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([1006, 1001, 1012, 1000])("should tell the listener once when the open game socket closes with %i (R1, R2)", (code) => {
    const env = playing();
    env.sockets[0].serverClose(code);
    expect(env.lost).toHaveBeenCalledTimes(1);
    expect(env.manager.getConnectionStatus()).toBe("disconnected");
  });

  it("should tell no listener that was removed (R1)", () => {
    const env = playing();
    env.stop();
    env.sockets[0].serverClose(1006);
    expect(env.lost).not.toHaveBeenCalled();
  });

  it("should tell it when a reconnect cannot reach the server, the socket never opening (R3)", () => {
    const env = playing();
    env.sockets[0].serverClose(1006);
    env.manager.reconnect();
    env.last().unreachable();
    expect(env.lost).toHaveBeenCalledTimes(2);
  });

  it("should tell nothing for the close of a socket disconnect() let go (R2)", () => {
    const env = playing();
    env.manager.disconnect();
    // the browser reports the close after the client asked for it
    env.sockets[0].serverClose(1000, "client_disconnect");
    expect(env.lost).not.toHaveBeenCalled();
  });

  it.each([
    ["with a renewer: the recovery runs", true],
    ["without one: the auth error runs", false],
  ])("should tell nothing for a 4001, %s (R2)", async (_name, renewer) => {
    const env = playing({ renewer });
    env.sockets[0].serverClose(4001);
    await vi.advanceTimersByTimeAsync(0);
    expect(env.lost).not.toHaveBeenCalled();
    if (renewer) expect(env.sockets).toHaveLength(2);
    else expect(env.authError).toHaveBeenCalledTimes(1);
  });

  it("should tell nothing for a redirect's landing socket, nor for the redirect target failing while the default is still to try (R2)", () => {
    const env = playing();
    env.sockets[0].receive({ action: "world_handoff", payload: { addr: LEADER, reconnect: true } });
    env.sockets[0].serverClose(1000, "redirected");
    env.sockets[1].unreachable();
    expect(env.lost).not.toHaveBeenCalled();

    // the one try at the default address failing too is an ordinary loss
    expect(env.sockets).toHaveLength(3);
    env.sockets[2].unreachable();
    expect(env.lost).toHaveBeenCalledTimes(1);
  });

  it("should tell nothing for the old socket a promoted handoff let go (R2)", () => {
    const env = playing();
    env.sockets[0].receive(handoff());
    env.sockets[1].open();
    env.sockets[1].receive(runEntered);
    env.sockets[0].serverClose(1000, "handoff");
    expect(env.lost).not.toHaveBeenCalled();

    // the host's socket is the game's now: its close is a loss
    env.sockets[1].serverClose(1006);
    expect(env.lost).toHaveBeenCalledTimes(1);
  });

  it("should tell nothing while a run handoff is pending; its failure's reconnect closing is the loss (R2)", () => {
    const env = playing();
    env.sockets[0].receive(handoff());
    env.sockets[0].serverClose(1006);
    expect(env.lost).not.toHaveBeenCalled();

    // the host refuses: back to the server the player was on, which cannot be reached either
    env.sockets[1].serverClose(4002);
    expect(env.sockets).toHaveLength(3);
    env.sockets[2].unreachable();
    expect(env.lost).toHaveBeenCalledTimes(1);
  });

  it("should tell nothing while a hub handoff is pending, and nothing if it lands (R2)", () => {
    const env = playing();
    env.sockets[0].receive({ action: "world_handoff", payload: { addr: LEADER, hub: true } });
    env.sockets[0].serverClose(1006);
    expect(env.lost).not.toHaveBeenCalled();

    env.sockets[1].open();
    env.sockets[1].receive({ action: "world_entered", payload: { session_id: "hub-a", world_type: "hub" } });
    expect(env.lost).not.toHaveBeenCalled();
    expect(env.manager.getConnectionStatus()).toBe("connected");
  });

  it("should follow a handoff to the run last handed off to once the connection was lost (R5)", () => {
    const env = playing();
    env.sockets[0].receive(handoff("run-1"));
    env.sockets[1].open();
    env.sockets[1].receive(runEntered);
    env.sockets[1].serverClose(1006);

    env.manager.reconnect();
    env.last().open();
    const before = env.sockets.length;
    env.last().receive(handoff("run-1"));
    expect(env.sockets).toHaveLength(before + 1);
    expect(env.last().url).toBe(`${HOST}?token=jwt-1&session_id=run-1`);
  });
});

describe("SocketManager reconnect from the menu (FS-R6EYZ R16: the server last on, else once the default)", () => {
  function moved() {
    const sockets: FakeSocket[] = [];
    const manager = new SocketManager((url) => {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      return socket;
    });
    const lost = vi.fn();
    manager.onConnectionLost(lost);
    manager.connectToGame("jwt-1", "Ash");
    sockets[0].open();
    return { manager, sockets, lost, last: () => sockets[sockets.length - 1] };
  }

  /** Handed off to the run's host, then the host's socket lost. */
  function lostOnTheHost() {
    const env = moved();
    env.sockets[0].receive(handoff());
    env.sockets[1].open();
    env.sockets[1].receive(runEntered);
    env.sockets[1].serverClose(1006);
    env.lost.mockClear();
    return env;
  }

  it("should reconnect to the server the player was last on, as the same player, on a plain connection", () => {
    const env = lostOnTheHost();
    env.manager.reconnectFromMenu();
    expect(env.last().url).toBe(`${HOST}?token=jwt-1&name=Ash`);
  });

  it("should try once at the default address when that server cannot be reached, which is then the server", () => {
    const env = lostOnTheHost();
    env.manager.reconnectFromMenu();
    env.last().unreachable();
    expect(env.lost).not.toHaveBeenCalled();
    expect(env.manager.getConnectionStatus()).toBe("connecting");
    expect(env.last().url).toBe(`${DEFAULT_SERVER_ADDR}?token=jwt-1&name=Ash`);
    expect(env.manager.getServerAddress()).toBe(DEFAULT_SERVER_ADDR);

    // the default out of reach too: an ordinary loss, and no third try
    const count = env.sockets.length;
    env.last().unreachable();
    expect(env.sockets).toHaveLength(count);
    expect(env.lost).toHaveBeenCalledTimes(1);
    expect(env.manager.getConnectionStatus()).toBe("disconnected");
  });

  it("should not try the default twice when the server last on was the default", () => {
    const env = moved();
    env.sockets[0].serverClose(1006);
    env.manager.reconnectFromMenu();
    const count = env.sockets.length;
    env.last().unreachable();
    expect(env.sockets).toHaveLength(count);
    expect(env.lost).toHaveBeenCalledTimes(2);
  });

  it("should leave a socket that is open alone", () => {
    const env = moved();
    env.manager.reconnectFromMenu();
    expect(env.sockets).toHaveLength(1);
  });

  it("should take an opened socket's later close as an ordinary loss, with no fallback", () => {
    const env = lostOnTheHost();
    env.manager.reconnectFromMenu();
    env.last().open();
    const count = env.sockets.length;
    env.last().serverClose(1006);
    expect(env.sockets).toHaveLength(count);
    expect(env.lost).toHaveBeenCalledTimes(1);
  });
});
