# FS-R82NV: Party formation

> Status: work-order · SPECIFICATION.md: `game-server/game-service/SPECIFICATION.md` "### Party" → "Form a party across pods", "Player presence index across pods", "Joining a party moves the player to the party's pod"; `game-client/SPECIFICATION.md` "### Party" → "Party panel", "Party invites", "Follow a handoff into the hub", "Party frames" → this FS · Related ADRs: [ADR-0034](../adr/0034-a-party-lives-on-one-pod-joining-is-a-hub-handoff.md) (a party lives on one pod; joining is a hub handoff), [ADR-0035](../adr/0035-a-party-is-the-universal-instance-roster-ephemeral-and-locked-inside.md) (ephemeral, locked inside an instance), [ADR-0015](../adr/0015-hub-and-runs-share-one-process-and-one-connection.md) (per-pod ceiling), [ADR-0033](../adr/0033-chat-is-never-stored-a-report-carries-its-own-evidence.md) (nothing stored) · Siblings (scoped 2026-11-01): [FS-BJNYC](BJNYC-party-instance-entry.md) (party entry, auto-formed party, instance lock), [FS-XGW7H](XGW7H-party-chat.md) (party chat, system lines), [FS-V780R](V780R-party-loot-rule.md) (loot rule, a party setting), [FS-CH21F](CH21F-party-member-overhead-bars.md) (health and resource for members) · Builds on: [FS-K2HKP](K2HKP-cross-replica-matchmaking-and-handoff.md) (the handoff mechanic, `world_handoff`, pod address, pod liveness), [FS-JEAVX](JEAVX-hub-shared-across-replicas.md) (hub occupancy cap per pod), [FS-5SH4G](5SH4G-world-chat.md) (Redis subscriber → hub-loop path, reused for the pod inbox), [FS-WJGFJ](WJGFJ-in-game-chat.md) (`chat_notice`, carved panel) · Shares with: [FS-KCQ06](KCQ06-whisper.md) (the presence index) · Vocabulary: [`game-service/CONTEXT.md`](../../game-server/game-service/CONTEXT.md) § Party (party, leader, party pod, hub handoff, presence index, pod inbox, party invite) · Amended 2026-11-01 before ship: an explicit create action (R4a), Create and Invite buttons in the panel (R29, R30), frames list every member with bars (R34); wire facts settled in I-R82NV-1/-6 folded in (R13 `size`, R19 `target_id`, R21 `size` is the cap)

## Summary

A player forms a **party** by creating one, or by inviting others by character name, from any pod. Accepting an
invite moves the invitee to the leader's pod, so the party stands in one village, walks the
same fields, and later enters instances together (FS-BJNYC). A **T** panel lists the party and
holds its actions (create, invite, kick, transfer, leave); a persistent **party frame** on the left
of the screen lists every member, the player first, with name, health and resource. The party outlives any instance and
ends when its last member leaves; nothing about it is stored.

**Lane:** the server side is **human lane** (Nick hand-codes, or authorises the agent per
slice as with chat); the client side is agent lane.

## Requirements

### The party and its pod (game-service)

1. **A party** has an id (UUID, minted by the pod that creates it), one **leader**, an ordered
   member list (join order), a creation time, and the settings later specs add (FS-V780R's loot
   rule). Its size cap is `PARTY_SIZE` (R8). A player is in at most one party.
2. **The party pod** is the pod that created the party. The party's full state lives in that
   pod's memory, owned by the message hub's goroutine like the chat relay is (ADR-0034). Every
   member is connected to the party pod; a member is counted as a member only once seated there.
3. **Redis holds pointers only**, each with a TTL the party pod refreshes every 10 s and deletes
   when the party ends:
   - `party:<party_id>` → the party pod's id (TTL 30 s);
   - `player:<player_id>:party` → the party id (TTL 30 s), one per member.
   A pointer whose pod is not alive (`pod:alive:<podID>`, FS-K2HKP) means the party is gone.
4. **A party is created** either by `party_create` (R4a) or the first time a party-less player
   sends a party invite that is delivered (R12): the player becomes leader of a new party of one
   on their own pod. (FS-BJNYC adds the auto-formed party on a random match.)
4a. **`party_create` action** (no payload): a player seated in the hub and in no party becomes
   the leader of a new party of one, and gets a `party_update` (reason `joined`, subject = them).
   Refused with `party_notice` `not_in_hub` (not seated in the hub), `already_in_party` (in a
   party), or `queued` (in the Spire queue), checked in that order.
5. **A party ends** when its last member leaves (R20), when its pod shuts down gracefully (all
   members told with `party_update` reason `dissolved`), or silently when its pod dies (pointers
   expire; members reconnect party-less).
6. **Nothing is persisted.** No table, no event to other services. A party is state like a chat
   line (ADR-0033 stance).

### Presence index (game-service)

7. **Presence** is a Redis key `presence:name:<lower(name)>` → `{player_id, pod_id}`, written
   when a player is seated in the hub (`enter_hub` succeeds, or a hub arrival), refreshed by the
   pod every 10 s with a 30 s TTL, and deleted when the player leaves the hub for any reason
   (field, run, `leave_hub`, disconnect). Only hub-seated players are present; a player in a
   field or run is **busy**, a player with no key is **offline**. Character names are unique
   case-insensitively (character-service's `lower(name)` index), so the key is unambiguous.

### Size (game-service)

8. **`PARTY_SIZE`** (env, default 2, max 4) is the party cap **and** the matchmaker's match size:
   `NewMatchmaker` reads it instead of the literal 2. An invalid value fails startup with a clear
   error.

### Pod inbox (game-service)

9. Each pod subscribes at boot to `pod:<podID>:inbox` on the chat bus's subscriber path
   (FS-5SH4G: one goroutine, buffered channel into the hub loop, resubscribe after 1 s). Messages
   are JSON `{kind, to_player_id, payload}`; the hub loop delivers them to that player's
   connection if it holds one, otherwise drops them with a Debug log. Kinds in this FS:
   `party_invite` (R13) and `party_recall` (R24). Never chat lines; those stay on their own
   channels.
10. Publishing to another pod's inbox uses the same publisher goroutine and 2 s timeout as world
    chat; a failed publish is a Warn log and, for an invite, a `party_notice` `delivery_failed`
    to the inviter.

### Invites (game-service)

11. **Who may invite:** the leader, or any player not yet in a party (who becomes one, R4). A
    non-leader member's invite is refused with `party_notice` `not_leader`.
12. **`party_invite` action** `{name}`: `name` is a character name (case-insensitive) or a player
    UUID. The sender must be seated in the hub; otherwise `party_notice` `not_in_hub`.
    Refusals, each a `party_notice` with that code, checked in this order:
    `party_full` (members + pending accepts ≥ `PARTY_SIZE`), `self` (naming yourself),
    `not_found` (no presence key — offline, or busy per R7, or no such name; one code, the client
    says "not here right now"), `already_in_party` (the target's `player:<id>:party` pointer
    exists), `pod_full` (the party pod's hub occupancy is at FS-JEAVX's cap, counting pending
    accepts), `pending` (an invite to that player from this party is still open).
13. **Delivery:** the party pod publishes `party_invite` to the target's pod inbox with
    `{invite_id, party_id, party_pod_addr, leader_name, member_count, size, expires_at}`, where
    `size` is the party's cap (R21). The target's
    pod delivers it to the player as a `party_invite` message. The inviter gets `party_notice`
    `sent` with the target's name.
14. **Pending invites** live on the party pod: `{invite_id, target player id, target pod, sent
    at}`, expiring after **60 s** (`party_notice` `expired` to the inviter; the target's client
    hides the prompt on its own clock). A target may hold several invites from different parties;
    accepting one voids the others on acceptance arrival (R17).
15. **`party_decline` action** `{invite_id}` from the target: their pod publishes `party_reply`
    `{invite_id, declined: true}` to the party pod's inbox; the inviter gets `party_notice`
    `declined` with the name. Unknown or expired ids are ignored.
16. **`party_accept` action** `{invite_id}` from the target, who must be seated in the hub and in
    no party (else `party_notice` `not_in_hub` / `already_in_party`). The target's pod checks
    `party:<party_id>` still points at an alive pod (else `party_notice` `party_gone`), then:
    A queued player (FS-K2HKP) is refused with `queued`, on accept and on invite alike.
    - **same pod:** seats nothing new; sends `party_reply` `{invite_id, accepted: true}` to the
      party (in-process) and the player is added at once (R17).
    - **other pod:** sends the player `world_handoff` `{addr: party_pod_addr, hub: true,
      invite_id}` and publishes `party_reply` `{invite_id, accepted: true, arriving: true}` to the
      party pod's inbox. The player's old socket is dropped by the client once the new one is up
      (R23); the old pod treats the close like any disconnect.

### Arrival and membership (game-service)

17. **Expected arrival.** On an accepted `party_reply` with `arriving`, the party pod records an
    expected arrival `{player_id, invite_id, deadline: now + 15 s}` and tells the party
    `party_notice` `accepted` (name). When that player connects to the party pod and succeeds at
    `enter_hub` (a plain connect, FS-K2HKP's `?session_id=` is **not** used for a hub arrival —
    the invite id travels in the `enter_hub` payload as `invite_id`), the pod matches the id,
    adds them as the last member, voids their other pending invites, writes their pointer (R3),
    and broadcasts `party_update` (R21). A same-pod accept skips the arrival and adds at once.
18. **Missed arrival.** If the deadline passes, the expectation is dropped and the party gets
    `party_notice` `no_show` (name). A later `enter_hub` carrying that invite id is an ordinary
    hub entry on that pod, party-less; the player gets `party_notice` `expired`.
19. **Leader actions**, each a `party_notice` refusal when not the leader (`not_leader`), when
    the target is not a member (`not_member`), or while the party is inside an instance
    (`locked`, FS-BJNYC):
    - `party_kick` `{target_id}`: the member is removed, told `party_update` reason `kicked`, and
      stays on the pod where they stand.
    - `party_transfer` `{target_id}`: the target becomes leader; everyone gets `party_update`.
20. **`party_leave`** (any member, refused with `locked` inside an instance): the member is
    removed and stays where they stand; if they were leader, R22 applies; if they were the last
    member, the party ends (R5).
21. **`party_update`** is sent to every member on every change: `{party_id, leader_id,
    members: [{player_id, name, class, joined_at, where, online}], size, reason, subject_id}`
    where `where` is `hub` | `field:<place>` | `run` | `away` (disconnected within R24's grace)
    and `reason` ∈ `joined` | `left` | `kicked` | `leader` | `dissolved` | `away` | `back` |
    `settings`. `size` is the party's cap (`PARTY_SIZE`); the count is the length of `members`.
    A player being removed receives the update that removes them (their final one) with their
    own id as `subject_id`. (Kick and transfer name their target as `target_id`, never
    `player_id`: the client's socket writes the sender's own `player_id` over every payload.)
22. **Succession.** When the leader leaves, is dropped (R24), or disconnects inside an instance
    (FS-BJNYC), the **earliest-joined** remaining member becomes leader at once; `party_update`
    reason `leader`.
23. **Where members are** is tracked on the party pod from its own world switches (hub, field
    place, run); `party_update` reason `away`/`back` and the `where` field change on each.
24. **Disconnect grace and recall.** A member who disconnects while not in an instance stays a
    member for **5 minutes** (`where: away`). If they reconnect to **another** pod in that time
    and send `enter_hub`, that pod reads `player:<id>:party` → party pod and, if alive, replies
    with `world_handoff` `{addr, hub: true, recall: true}` instead of seating them; the party
    pod expects the arrival (R17 shape, kind `recall`) and marks them `back`. Reconnecting to the
    party pod itself marks them `back` directly. After 5 minutes the party pod removes them
    (`party_update` reason `left`) and deletes their pointer. Inside an instance the run's own
    grace applies (FS-BJNYC).
25. **Logs** never carry invite text beyond names; party ids and player ids are fine. Every
    refusal is Debug, every delivery failure Warn.

### Following a hub handoff (game-client)

26. `world_handoff` gains `hub: true` (+ `invite_id` or `recall: true`). The client follows it
    exactly as it follows a run handoff (make-before-break, K2HKP R31): opens a socket to `addr`,
    and on open sends `enter_hub` with the current character and the `invite_id` if any, then
    closes the old socket. On refusal or failure it keeps the old socket, stays where it is, and
    shows a notice "Could not reach your party". The transition screen is the existing one.
27. The hub arrival spawns at the village's normal spawn point.

### Party panel (game-client)

28. **T** toggles the party panel in the hub, fields and runs (not while a text input has focus).
    A carved panel (`carvedPanel.ts`), game palette, right of the party frames.
29. Contents: the member list (name, class, leader icon on the leader, `where`, away/offline
    greyed), and the actions the viewer may use: **Invite** (a DOM `<input>` like chat's, name or
    id, with an **Invite** button beside it; Enter or the button sends `party_invite`; usable only
    in the hub, greyed elsewhere), **Create party** (R30), **Kick** and
    **Transfer** on each other member (leader only), **Leave** (any member), and the loot-rule
    selector (FS-V780R, leader only). Actions that the server would refuse as `locked` are
    greyed inside an instance.
30. A player in no party sees a **Create party** button (sends `party_create`, R4a; usable only
    in the hub, greyed elsewhere), the Invite field with its button, and one line: "Create a
    party, or invite someone by name."
31. Every `party_notice` shows as a system line in the chat window (FS-XGW7H's system-line
    shape, channel `party`), with the copy in the notice table (R36).
31a. *(Amended 2026-11-02, Nick: "有人加入隊伍幫我顯示xxx加入隊伍的系統文字給所有成員")* When a
    `party_update` with reason `joined` names a member this client did not already list, every
    member's client writes a system line in the chat window, the same way as a notice: "<name>
    joined the party." for a teammate, "You joined the party." for the joiner. A party of one just
    created says nothing. Leaving likewise *(Nick: "離開時也顯示", "離開不用分是被踢還是自己離開")*:
    reason `left` or `kicked`, read the same, "<name> left the party." for the rest, "You left the
    party." for the one who went, the name taken from the party as the client last held it. A
    repeated update says nothing twice. Best-effort: an update the server skips (stale, or the
    runner behind) means no line for it, never a doubled one. Client-only: the server already sends these reasons with
    the subject to every member on every pod (R21). New-leader lines (user story 20) are not built.

### Invite prompt (game-client)

32. An incoming `party_invite` shows a small prompt (panel-styled, top centre, under the queue
    panel's spot): "<leader> invites you to their party (<n>/<size>)" with **Accept** / **Decline**
    buttons and a 60 s countdown; several prompts stack. Accept sends `party_accept`, Decline
    sends `party_decline`; the prompt also closes itself when the countdown ends or a
    `party_update` makes the player a member.
33. The prompt is not shown in a run or a field (the server never delivers there, R7), and is
    hidden by the end-of-run overlay like the chat input.

### Party frames (game-client)

34. **Party frames** sit on the left edge below the level/XP bar, exactly as wide as its outer
    frame, shown whenever the player is in a party: one row per member, **the player first**,
    then the others in join order. Each row: a **class bust** on the left (a medallion cut from
    that class's own baked standing frame with `ui/bust.ts`, the NPC dialogue card's crop, so the
    class is read from the figure, not a label), then the name (leader icon first on the leader),
    then a health bar and a resource bar in the HUD's own-bar style, half scale.
    - **The player's own row** always shows both bars, from their own state.
    - **A teammate's row** fills from the member's `current_health`/`max_health` and `resource` in
      the state broadcast when present (runs and fields carry health today; `resource` arrives
      with FS-CH21F, and its bar stays empty until then). When absent (hub, or the member is in
      another world) the bar slot shows a short state word instead: "village", "afield",
      "delving", "away". Teammates' bars in the hub are FS-CH21F's.
    *(Amended 2026-11-06, user: "when glancing my party i can see a tiny health and mana version of me in comparison so it needs to be spaced out". The frames stand under the
    resource bars where a world has them, at a fixed top per world: run y 160, field y 92, the
    bars' two-row bottom + 24, so they do not jump when the bars come down. The hub has no bars;
    its frames stay under the XP bar at y 56. R28 still holds, with `PARTY_PANEL_X` now 280. Was:
    under the level/XP bar where there is one (run y 84), at y 16 in a field, `PARTY_PANEL_X`
    208.)*
35. Frames and panel update from `party_update` and each state tick; nothing is requested.

### Notice copy (game-client)

36. `party_notice` codes and copy (lore voice, terse):

| code | copy |
|---|---|
| `sent` | "Word sent to <name>." |
| `accepted` | "<name> answers the call." |
| `no_show` | "<name> did not arrive." |
| `declined` | "<name> declines." |
| `expired` | "No answer from <name>." |
| `not_found` | "<name> is not here right now." |
| `already_in_party` | "<name> walks with another party." |
| `party_full` | "Your party is full." |
| `pod_full` | "No room where your party stands." |
| `pending` | "<name> has already been asked." |
| `self` | "You cannot invite yourself." |
| `not_leader` | "Only the leader may do that." |
| `not_member` | "They are not in your party." |
| `not_in_hub` | "Only from the village." |
| `locked` | "Not while delving." |
| `queued` | "Leave the queue first." |
| `party_gone` | "That party is no more." |
| `delivery_failed` | "Word could not be sent." |

## User Stories

1. As a player, I want to invite a friend by typing their character name, so that I need not find them on screen.
2. As a player, I want the invite to reach my friend wherever they are connected, so that which server we landed on does not matter.
3. As an invitee, I want a clear prompt with accept and decline, so that I am never pulled anywhere without agreeing.
4. As an invitee, I want accepting to put me in my friend's village, so that we can stand together, walk the same fields and enter the Spire together.
5. As an invitee on the same server as the leader, I want no transition at all, so that joining feels instant.
6. As an invitee, I want a failed move to leave me where I was with a short notice, so that a hiccup costs nothing.
7. As a leader, I want to know when an invitee accepted, arrived, declined, timed out or never arrived, so that I know whom I am waiting for.
8. As a leader, I want to be told why an invite could not be sent (not here, already grouped, full), so that I can act on it.
9. As a player, I want to press T and see my party with the leader marked, so that I know who decides.
10. As a leader, I want to kick a member, so that a bad fit does not spoil the group.
11. As a leader, I want to hand leadership to someone else, so that I can step back without dissolving the party.
12. As a member, I want to leave the party from the panel, so that I am never trapped in one.
13. As a member, I want leadership to pass automatically when the leader drops, so that the party keeps working without a vote.
14. As a member, I want a short disconnect to keep my place in the party and bring me back to its village, so that a flaky connection does not cost the group.
15. As a member, I want party frames on the left showing each teammate's name, health and resource, so that I can see at a glance that everyone is here and how they fare.
16. As a member, I want each frame to show the teammate's class as a small bust, so that I know who is the mage without reading.
17. As a member, I want the frames to say where a teammate is when I cannot see their bars, so that "away" and "afield" are not confused with "dead".
18. As a player with no party, I want no frames and a one-line hint in the panel, so that the screen stays clean.
19. As a player, I want party actions refused with a short line rather than silently, so that I know the rule I hit.
20. As a member, I want party events (joined, left, kicked, new leader) in the chat window, so that the panel and the chat agree.
21. As an operator, I want party size and match size to be one setting, so that a full party and a random roster are the same shape.
22. As an operator, I want nothing party-related in a database, so that there is nothing to migrate or clean up.
23. As a developer, I want the hub arrival to be the ordinary connect + `enter_hub` path with one extra id, so that the handoff code stays one mechanism.
24. As a developer, I want the pod inbox to ride the chat bus's subscriber path, so that cross-pod delivery has one implementation.
25. As a developer, I want the presence index shaped so whisper can use it unchanged, so that FS-KCQ06 adds no second index.
26. As a player, I want to create a party with a button, alone, so that I can stand as a party of one before inviting anyone.
27. As a player, I want an Invite button beside the name field, so that sending an invite does not depend on knowing to press Enter.
28. As a member, I want my own frame at the top of the party frames, with my health and resource, so that the whole party, me included, reads at a glance in one place.
29. As a member, I want the party frames as wide as the level bar above them, so that the left edge of the HUD reads as one column.

## Acceptance Criteria

- [ ] An invite by name from pod A to a player seated in pod B's hub shows the prompt on B within a second (two-pod miniredis test, as world chat's).
- [ ] Accepting on B sends `world_handoff` with `hub: true` and A's pod address; a connect to A followed by `enter_hub` with the invite id adds the player and broadcasts `party_update` to both.
- [ ] Accepting on the same pod adds the player with no `world_handoff`.
- [ ] A missed arrival (15 s) drops the expectation and notices `no_show`; a later `enter_hub` with that invite id seats a party-less player.
- [ ] Each refusal code in R12 fires in the stated order under a table-driven test.
- [ ] An invite expires at 60 s with `expired` to the inviter; the client prompt closes on its own at 60 s.
- [ ] Kick, transfer and leave update every member's `party_update`; leave by the leader promotes the earliest-joined member; the last leave ends the party and deletes both pointers.
- [ ] A member disconnected in the hub is `away` for up to 5 minutes; reconnecting to another pod yields a `world_handoff` recall; after 5 minutes they are removed.
- [ ] `PARTY_SIZE` feeds both the party cap and `NewMatchmaker`; an invalid value fails startup.
- [ ] Presence keys appear on hub seating, vanish on leaving the hub, and expire within 30 s of a pod dying.
- [ ] Pod inbox messages for a player not on this pod are dropped and logged at Debug; a publish failure notices `delivery_failed`.
- [ ] Client: T toggles the panel in hub, field and run; actions grey per role and lock; invite field only usable in the hub.
- [ ] `party_create` makes a party of one with the sender as leader and a `party_update`; refused `not_in_hub`, `already_in_party`, `queued` in that order.
- [ ] Client: the panel's Create party button (no party, hub only) sends `party_create`; the Invite button sends `party_invite` like Enter.
- [ ] Client: party frames render one row per member, the player first, as wide as the level/XP frame; the player's row always has both bars; a teammate's has bars when health/resource is present and a state word otherwise; none when not in a party.
- [ ] Client: a refused or failed hub handoff keeps the old socket and shows the notice.
- [ ] `go test ./... -race` on the touched packages and `vitest` green; no raw hex in client code (lint fence).

## Edge States

- **Empty:** no party → no frames, panel shows the Create party button, the Invite field and the hint; `party_leave` with no party → `not_member`.
- **Create while in a party, queued, or outside the hub:** `party_create` is refused `already_in_party`, `queued` or `not_in_hub` (R4a); a party of one made by create lasts until its leader leaves, like any other.
- **Concurrent:** two invites to the same player from two parties — both delivered; the first accept wins, the second accept gets `already_in_party` (on arrival or at accept). Two accepts of the same invite — the second is ignored (invite consumed). Kick and leave of the same member at once — first wins, second `not_member`.
- **Party pod full:** checked at invite and again at accept (`pod_full` at accept too, the inviter told); the pending-accept count reserves room between the two.
- **Party pod dies:** pointers expire; the invitee's accept finds no alive pod → `party_gone`; members on the dead pod reconnect wherever, party-less; the recall (R24) does nothing because `party:<id>` is gone.
- **Target pod dies after delivery:** the prompt vanishes with the connection; the invite expires at 60 s on the party pod.
- **Invitee is in a field or run:** no presence key → `not_found` to the inviter ("not here right now").
- **Invitee is queued for the Spire:** presence exists (they are in the hub), so the invite is delivered; their accept is **refused** with `queued`, since a handoff mid-queue would strand their queue entry. Inviting while queued is refused the same way.
- **Inviter leaves the hub before the reply:** the party pod still processes the reply; the party exists independently of where the leader stands.
- **Leader disconnects in the hub:** succession at once (R22) — the 5-minute grace keeps them a member, not leader; on return they are a member.
- **All members away:** the party persists until the grace removes the last one.
- **Pod graceful shutdown:** every party on it is dissolved with `party_update` `dissolved`; players reconnect elsewhere party-less.
- **Unauthorized:** every action is keyed by the connection's member id; a `party_kick` naming a non-member or sent by a non-leader is refused; nothing trusts a client-supplied party id.
- **Expired invite id on accept/decline:** ignored on the target side; the party pod never sees it.
- **Name with different case or trailing spaces:** trimmed and lowercased before lookup.

## Out of Scope

- Entering an instance as a party, the ready check, the auto-formed party and the instance lock
  (FS-BJNYC).
- Party chat lines and the chat-window rendering of system lines (FS-XGW7H); this FS only
  emits `party_notice` and `party_update`.
- The loot rule's semantics (FS-V780R); this FS only reserves the setting on the party and the
  selector's place on the panel.
- Health and resource in the broadcast for members (FS-CH21F), including teammates' bars in the
  hub; the frames draw what is there, and the player's own bars from their own state.
- Inviting by clicking a visible player, friends lists, offline invites, guilds.
- Spawning the arrival beside the leader (normal spawn point for now).
- Whisper (FS-KCQ06), which will reuse the presence index.

## Change: Minimap look and the run HUD's layout → FS-56CKV

## Change: The party panel closes on its × and stands nearer the middle
Status: work-order
Date: 2026-11-12

Charter "右下角圖示與面板操作", approved by the owner 2026-11-12 ("核准"). Owner:
"組隊ui增加右上角x關閉 然後移動到中間一點" (add an × at the party panel's top right that closes it, and
move it nearer the middle). Made alongside [FS-3EBCA](3EBCA-hud-corner-icons.md), whose Party icon
toggles the panel as T does. R28's place ("right of the party frames", `PARTY_PANEL_X` 280, y 56,
also restated in R34's amendment) is replaced by C3; R28's T rule and R29–R31 stand. The text
above is not edited; where this section and it disagree, this section wins.

Amended the same day, before the browser check, by the owner's finding "開道具欄跟角色欄時開不了隊伍"
(with the inventory or the character panel open, the party panel cannot be opened): C8, and C2's
order with it. FS-3EBCA R8 takes the overlay out of T's and the Party icon's rule.

Amended again the same day by the owner: "信箱似乎也會卡住其他面板 但信箱是全畫面 那設定成開信箱時其他視窗會被關閉 開其他視窗時信箱會被關閉 開menu時其他視窗也會關閉 然後menu開啟時其他都不能按" (opening the letter panel closes the other
windows, opening another window closes it, opening the menu closes every window, and while the menu
is open nothing else can be pressed): C8's refusals edited in place, C9 added (FS-3EBCA §D).

### Requirements

C1. **An × closes the panel.** At the panel's top right, in its title row: "×" at 22 px in
    `palette.interactable`, `palette.interactableBright` under the pointer, a hand cursor, centred
    in a 24 × 24 box whose right edge is the panel's inner edge (12 px in) and whose top is the
    title row's. A press closes the panel. The letter panel's close look (FS-1GZGD R36, R40),
    reused. **(charter default: owner, "右上角x關閉"; the look: the letter panel's)**
C2. **Esc closes it**, as it closes the letter panel: one press closes one thing. The order, which
    extends FS-HRH2J R5's: in the town, a dialogue's own Esc first (unchanged), then the letter
    panel, then the party panel, then the gear overlay, and only then does Esc open the ESC menu;
    in a run, the party panel, then the gear overlay, then the run's ESC menu; in a field, as in
    the town: the party panel, then the gear overlay, then the field's ESC menu (FS-G4VMQ
    § Change: The ESC menu in a field world). The corner row's Menu icon is one Esc press
    (FS-3EBCA R6). Esc in the invite field still only lets go of the field.
    **(charter default: "consistent with the mailbox"; the order derived here: what is drawn on
    top goes first, and the party panel is drawn over the gear overlay (C8); it first put the
    overlay first, when the overlay was drawn over the panel)**
C3. **Its place: centred across, nearer the middle.** The panel's left edge is
    `round((view width − 300) / 2)` and its top edge `round(0.18 × view height)`, 130 at 720:
    named `PARTY_PANEL_TOP_SHARE`. At 1080 the panel spans x 390–690, at 1280 x 490–790. Its width
    and what it holds are unchanged. **(charter default: owner, "移動到中間一點"; about 18%, since
    dead centre would cover the player the camera keeps there)**
C4. **The DOM invite field and its Invite button move with it**, inside the panel as before.
    **(charter default)**
C5. **It follows the view.** When the view's size changes, an open panel, its × and its invite
    field are placed again by C3 (FS-ZAJMH R13). **(charter default)**
C6. **The invite prompts and the ready check stay where they are**: top centre at y 92. While the
    panel is open they still step right of it, 12 px clear of its right edge (their existing rule),
    now the centred panel's edge: x 702 at 1080, 802 at 1280. **(charter default: "stay where they
    are"; derived here: the step-aside rule reads the panel's edge, so it follows the panel)**
C7. **A press on the open panel stays the panel's** wherever it now stands (R28's `covers`): it
    is never an attack, a cast or a hold, and it keeps the invite field's focus.
C8. **It opens over the inventory and the character panel.** T and the Party icon open and close
    the panel whether or not the inventory, the character panel or both are open, in the town, a
    field and a run (FS-3EBCA R8); the dialogue, the ESC menu, the run's end and an open container
    still refuse them (the letter panel no longer does: C9). The panel is drawn above the overlay's panels and their
    × (depth 1110, over the overlay's 1100–1103, under the letter panel and the menu), overlapping
    their inner edges a little at its centred place (C3). Its invite field shows and takes typing
    over them, and keys typed into it (I, B, C, T, E, Q) reach none of the scene's keys, as
    anywhere. A press, the pointer or the wheel at a point the panel covers is the panel's: the
    overlay underneath wears, takes off, closes or scrolls nothing there and shows no hover or
    tip. **(owner, 2026-11-12: "開道具欄跟角色欄時開不了隊伍"; the depth, the press rule and the Esc
    order (C2) derived here: the panel opened last over the overlay is the one on top)**
C9. **It closes the letter panel as it opens, and the letter panel and the menu close it.** In
    the town, T and the Party icon open the panel with the letter panel open, closing the letter
    panel first; the envelope opening the letter panel closes the party panel; and opening the ESC
    menu (Esc with nothing open, or the Menu icon) closes it in every world. While the menu is open
    T and the Party icon open nothing (FS-3EBCA R15–R18). **(owner, 2026-11-12: "開信箱時其他視窗會被關閉
    開其他視窗時信箱會被關閉 開menu時其他視窗也會關閉 然後menu開啟時其他都不能按")**

### Acceptance Criteria

- [ ] The open panel shows "×" at its top right; a press on it closes the panel; it brightens under the pointer.
- [ ] Esc closes the open panel in the town, a field and a run; in the town with the letter panel or the gear overlay also open, the first Esc closes that one and the second the party panel; with the party panel open, Esc does not open the ESC menu.
- [ ] At 1080 × 720 the panel's frame is (390, 130, 300, h) and at 1280 × 720 (490, 130, 300, h); the invite field and its button sit inside it.
- [ ] A view-size change while the panel is open re-places the panel, its × and the invite field.
- [ ] With the panel open, the invite prompts and the ready check stand at x 702 (1080) and do not overlap the panel; with it shut they are centred as before.
- [ ] T still toggles the panel under its existing rule.
- [ ] With the inventory, the character panel or both open, T and the Party icon open and close the panel in the town, a field and a run; it is drawn above them; the first Esc closes it and the second the overlay; its invite field takes typing; a press on it does nothing in the overlay underneath.
- [ ] In the town, T and the Party icon open the panel with the letter panel open, closing the letter panel; the envelope closes the panel as it opens the letter panel; opening the ESC menu closes the panel in every world.

### Edge States

- **Panel and letter panel both open (town):** no longer reachable: each closes the other as it
  opens (C9).
- **Panel and gear overlay both open:** the panel is drawn over the overlay, whichever opened
  first; Esc closes the panel first, then the overlay (C2, C8).
- **A full party of four:** the panel grows down to about y 414 and may cover the player's head at
  the view's centre; it is still a top-half panel, and the player can close it with ×, Esc, T or
  the Party icon.
- **A press on × while the invite field has focus:** the panel closes and the field hides with it.
- **In a run:** a prompt stepped right of the open panel (x 702–1002 at 1080) overlaps the
  top-right minimap (from x 854) more than it did at x 592; both stay drawn in the HUD band. Left
  to the owner's look (FS-3EBCA's browser check).

### Out of Scope

- Dragging or remembering the panel's place.
- Moving the invite prompts or the ready check themselves.
- Any change to what the panel holds or to the party protocol.

## Change: The XP bar along the bottom → FS-77DVN

## Change: Party cap 3, match size its own setting
Status: work-order
Date: 2026-11-24

Charter "Party of three", approved by the owner 2026-11-24 ("Approve, run it"). Owner: "increase
the scope of number of players for party size ... from 2 to 3, for party players. Nothing changed
for the random queue of 2 players (non party)". R8 made `PARTY_SIZE` both the party cap and the
matchmaker's match size, so raising one raised the other; this change splits them.
[ADR-0091](../adr/0091-the-party-cap-and-the-match-size-are-separate-settings.md) amends
ADR-0035's "the matchmaker's match size is the party size". R8, User Story 21 and the
`PARTY_SIZE` acceptance row are replaced by S1–S3, story S-US1 and the rows below. The text above
is not edited; where this section and it disagree, this section wins.

### Requirements

S1. **`PARTY_SIZE` is the party cap only.** Env, default **3**, a whole number from 2 to 4;
    anything else fails startup with an error that names `PARTY_SIZE`. It feeds the hub's party
    cap (`WithPartySize`), so `party_full` (R19), `size` on `party_update` (R21) and every other
    use of the cap follow it. **(charter default 1: the owner's ask, parties of three)**
S2. **`MATCH_SIZE` is the matchmaker's match size.** Env, new, default **2**, a whole number from
    2 to 4; anything else fails startup with an error that names `MATCH_SIZE`. Loaded the same way
    as `PARTY_SIZE` and passed to `NewMatchmaker` in place of the party size. The matchmaker and
    the match queue themselves do not change. **(charter default 2: the random queue keeps the
    knob it had through `PARTY_SIZE`, and stays at 2)**
S3. **The two are independent.** No startup check ties them; `MATCH_SIZE` above `PARTY_SIZE` is
    allowed and gives FS-988SM R10's split party. Both values are logged at startup.
S4. **gameserver's own default stays 2.** `defaultPartySize` in `internal/gameserver/party.go`, the
    cap when a pod is built without `WithPartySize` (tests only; production always passes the
    config value), is unchanged. **(charter default 5: production never reads it, and the tests
    that pin a cap-2 party lean on it)**
S5. **No client change.** The client takes the cap from `size` on `party_update`, never a literal,
    and its party frames are already laid out and tested at the largest cap (4). A party of three
    is checked in the browser, not built. **(charter default 6)**
S6. **A matched party stays the match's size.** A random match of 2 forms a party of 2 under a cap
    of 3; inside its run nobody can be invited (FS-NCC9J R10 `in_run`) and its members leave it
    with the run (FS-988SM, ADR-0039), so the room is never used. Nothing to build. **(charter
    default 7)**

### User Stories

S-US1. As an operator, I want the party cap and the random match size to be separate settings, so
    that parties can grow without random matches growing with them. *(Replaces story 21.)*
S-US2. As a player, I want to form a party of three, so that three friends can enter the Spire
    together.
S-US3. As a player in the random queue, I want matches to stay at two players, so that queueing
    alone plays as it did.
S-US4. As an operator, I want a mistyped `PARTY_SIZE` or `MATCH_SIZE` to stop the pod with an error
    that names it, so that a bad deploy fails loudly instead of running at a surprise size.

### Acceptance Criteria

- [ ] `PARTY_SIZE` unset gives a party cap of 3; `2`, `3`, `4` (spaces trimmed) are taken; `1`, `5`, `0`, a negative or a non-number fails startup with an error naming `PARTY_SIZE`. (S1)
- [ ] `MATCH_SIZE` unset gives a match size of 2; `2`, `3`, `4` (spaces trimmed) are taken; `1`, `5`, `0`, a negative or a non-number fails startup with an error naming `MATCH_SIZE`. (S2)
- [ ] `PARTY_SIZE` feeds the hub's party cap and `MATCH_SIZE` feeds `NewMatchmaker`; with both unset a pod caps parties at 3 and matches 2 players. (S1, S2)
- [ ] With both unset, a leader can invite two players and both can accept; a fourth invite is refused `party_full`; `party_update` carries `size` 3. (S1)
- [ ] With both unset, two solo players who queue are matched as before and their matched party has 2 members. (S2, S6)
- [ ] A party of three passes the ready check and enters the Spire together. (S1)
- [ ] No file under `internal/matchmaker/` or `internal/match_queue/` changes. (S2)
- [ ] Client (browser check): a party of three shows three frames, the panel lists three members, and no layout overlaps. (S5)

### Edge States

- **`MATCH_SIZE` above `PARTY_SIZE`** (an operator's choice): FS-988SM R10, the first ones up to
  the cap are members, the rest play outside the party. Not refused at startup (S3).
- **`PARTY_SIZE=2` set explicitly:** the old cap, with matches still at 2; the same shape as
  before this change.
- **Only one of the two set:** the other takes its own default; nothing is derived from the one
  that is set.
- **A deploy that set `PARTY_SIZE` to change the match size:** now changes only the cap; the match
  size needs `MATCH_SIZE`. No manifest in the repo sets either today.
- **A party of three with one member offline at the ready check:** as for any party size (FS-BJNYC).

### Out of Scope

- Any change inside the matchmaker or the match queue (FS-K2HKP; user-owned).
- Filling a party from the queue (ADR-0035, still deferred).
- A party cap above 4, or a hub travel margin (`HubTravelMargin`, FS-NCC9J) other than 4.
- Any wire, proto or HTTP contract change.
- Changing gameserver's test default (S4).

## Change: Destroy a bag item → FS-DQ0VV
