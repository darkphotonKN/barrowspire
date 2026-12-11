# FS-VHYYH: Quests

> Status: work-order · SPECIFICATION.md: `game-server/game-service/SPECIFICATION.md` "### Quests" → "Quests"; `game-client/SPECIFICATION.md` "### Quests" → "Quest log", "Quests accepted and turned in at an NPC"; `game-server/items-service/SPECIFICATION.md` "## Grants" → "Idempotent item grants into a character's bag"; `game-server/character-service/SPECIFICATION.md` "## Progression" → "Experience granted once per key outside a run" → this FS · Interacts with: [FS-MRZH7](MRZH7-function-npc-markers.md) (NPC markers), [FS-29KSH](29KSH-hub-world-and-delve-entry.md) and [FS-B0H2D](B0H2D-enterable-town-buildings-and-the-inn.md) R29 (NPC dialogue is client-side), [FS-3EBCA](3EBCA-hud-corner-icons.md) (the corner row), [FS-TQZ5J](TQZ5J-ui-scene.md) (UI-scene panels, the talk hold R141–R147), [FS-BDA7X](BDA7X-character-leveling.md) (experience and levels; its Out of Scope excludes experience from quests, which this FS now adds through its own entry), [FS-77AB6](77AB6-monsters-and-combat.md) §Requirements 29 (kill records), [FS-X2F2H](X2F2H-field-worlds-and-gentle-meadows.md) §Requirements 30 (a field kill credits the killer alone), [FS-GV8WN](GV8WN-settle-on-resolve.md) (the point a delver's escape is certain), [FS-HRH2J](HRH2J-gear-and-stats-overlay.md) (the bag and its cap), [FS-1GZGD](1GZGD-in-game-mailbox.md) (the stash grant this FS's bag grant is modelled on), [FS-8RZ51](8RZ51-passive-skill-tree.md) §Change: A reset at the Confessor (the command, guard and refusal pattern followed here) · Related ADRs: [ADR-0121](../adr/0121-quests-are-a-module-in-game-service-that-owns-its-own-tables.md) (a module in game-service owning its own tables), [ADR-0122](../adr/0122-gameplay-facts-leave-through-one-in-process-outlet-and-quests-only-subscribe.md) (one fact outlet; quests only subscribe), [ADR-0123](../adr/0123-a-quests-rewards-are-paid-items-first-then-under-one-derived-key-and-finished-at-the-players-next-connection.md) (reward payout), [ADR-0124](../adr/0124-owed-quest-gold-is-mailed-under-its-original-credit-key.md) (owed quest gold is mailed under its original credit key; amends ADR-0123 Decision 5 for gold), [ADR-0125](../adr/0125-a-turn-in-tries-each-keyed-reward-call-three-times-before-it-falls-back.md) (a turn-in tries each keyed reward call up to three times before it falls back; amends ADR-0124 Decision 1), ADR-0079 (the acting player is the connection's), ADR-0080 (corner icons are bronze knockouts), ADR-0084 to ADR-0086 (the UI scene) · Vocabulary: `game-server/game-service/CONTEXT.md` "### Quests", `game-client/CONTEXT.md` "## Quest terms"

Scoped 2026-12-08 to 2026-12-11 with Nick, challenged with `/challenge-me` on reward payout and on
game-service owning tables, promoted 2026-12-11.

**Lanes.** §A to §F, and the two entries in §F that live in items-service and character-service,
are server work: the human lane. §G is the client: the agent lane. §H is content.

## Summary

A character accepts a quest from an NPC, advances it by what they do in the game (killing
monsters, talking to someone, escaping the Spire), and returns to an NPC to turn it in for gold,
experience and items. A quest log, opened with J or from a corner icon, shows what they hold and
how far along each is.

v1 is the quest **engine**: every later kind of quest is a data file on it. Three sample quests
from the Warden ship with it so the engine can be played.

## Requirements

### A. Quest definitions

1. A quest definition is a data file in game-service's source tree, one file per quest, read into
   memory at startup. Nothing reads definitions from a database (ADR-0121).
2. A definition holds: an **id**; a **name** and a **description** shown to the player; the
   **quest giver**, an NPC id; the **turn-in NPC**, an NPC id, the giver when omitted;
   **prerequisites**; one or more **objectives**; **quest rewards**; and the NPC's **quest
   lines**: what the giver says offering it (required), what the turn-in NPC says when it is
   ready to turn in (required), and what the turn-in NPC says while it is still in progress
   (optional). A quest line is one passage, or several **pages** in order, shown one at a time
   (R55); the golden carries every line as its pages (R8). A line written as pages has at least
   one, and none is blank; a definition breaking this stops startup (R6). (Owner, 2026-12-11, at
   the browser check: "support multi-segment NPC dialogue".)
3. Prerequisites are any of: a list of quests that must be done; a minimum character level. A
   definition with none is open to every character.
4. An objective holds a fact kind, a filter (attribute names with the values they must equal), a
   count of 1 or more, and a **label** shown to the player beside its progress. An `npc_talked`
   objective also names its NPC in its filter and holds that NPC's **line** about the quest, one
   passage or several pages as a quest line (R2); an objective of another kind holds no line. A definition breaking this stops startup (R6).
   (Owner, 2026-12-11, at the browser check.) Every objective also holds a **note**: the quest
   log's words for it once met, its **objective note** (R49); a missing or blank note stops startup.
   (Owner, 2026-12-11, at the browser check: "every stage has a description to read in the log".)
5. Quest rewards are any of: gold (a positive amount), experience (a positive amount), items (a
   list of item template ids with quantities). A quest may give none.
6. Startup validates every definition and game-service refuses to start, naming the file and the
   fault, on: a duplicate id; an unknown NPC id; a fact kind or filter attribute outside §B; a
   filter value that names no known monster archetype, NPC or place (`spire` or a field's id;
   Owner, 2026-12-11, at the browser check); an unknown item template; a
   prerequisite naming no quest; a prerequisite cycle; no objective; a count below 1; more item
   slots than a bag holds; a missing or empty required quest line.
7. Every NPC in the hub and in a field carries a stable **NPC id** in its map data and on the
   wire, distinct from its display name and its function. Definitions name NPCs by it. Any NPC
   can give or receive a quest; giving quests does not change an NPC's function.
8. The client's copy of the definitions (id, name, description, giver, turn-in NPC, each
   objective's label and count, the quest rewards, the quest lines) is a golden file written by a Go test from the
   definitions and held by a client test, as the passive tree's is. Neither side hand-edits it.
9. A shipped quest's objectives, prerequisites and rewards are not edited; a changed quest ships
   under a new id. A held quest whose definition is gone is void: its state is ignored, it is
   absent from every list, and it counts nothing.

### B. Facts

10. Gameplay publishes **facts** to one in-process fact outlet (ADR-0122). A fact has a kind, the
    member and character it is credited to, attributes, and a count. The quest module is a
    subscriber of the outlet and has no other source of progress.
11. v1 has four fact kinds. (Owner, 2026-12-11, at the browser check: it had three, before
    `floor_passed`.)
    - `monster_killed`: attributes `monster` (the archetype), `elite`, `boss`, `champion`,
      `top_boss`, `place`. `place` is `spire` for a kill in a run, on any floor, bosses
      included, and the field's id for a kill in a field, so an objective may count any monster
      killed in one place. (Owner, 2026-12-11, at the browser check.) A kill in a run also
      carries `floor`, the floor it died on, 1 the first, in decimal; a field's kill carries
      none. An objective's `floor` filter is a whole number from 1 and matches that floor
      exactly; with `boss: "true"` it names a floor's boss. (Owner, 2026-12-11, at the browser
      check.)
    - `run_escaped`: no attributes.
    - `npc_talked`: attribute `npc` (the NPC id).
    - `floor_passed`: attribute `floor`, the floor passed. The Spire is climbed: it is published
      for each delver in play (alive, not escaped, not left behind) as the party climbs the
      stairs up from floor N to N+1, with floor N, the first time the run reaches N+1 (climbing
      back up after going down passes nothing again); and for a delver alone as they step
      through the top floor's way out, with the top floor's number, before the escape's
      `run_escaped`, which is published as ever. A delver who later dies keeps it. (Owner,
      2026-12-11, at the browser check.)
12. `monster_killed` is made from kill records by an adapter subscribed to
    `Session.SubscribeKills`. Combat is not edited. One fact is published per character credited:
    - in a run, every delver in play (alive, not escaped, not left behind) when the monster
      dies, as kill experience is shared; a kill with no player killer, or by a hired ally,
      credits no one;
    - in a field, the killer alone, as field kill experience is credited.
13. `run_escaped` is published once for a delver at the point their escape is settled. A death
    publishes nothing.
14. `npc_talked` is published when the client reports that the player spoke to an NPC about a
    quest (R56) and the server finds that NPC in the player's world within talk range of their
    body. A report that fails either check is dropped without a reply. The report is a new inbound
    message carrying the NPC id; nothing else about dialogue moves to the server.
15. A fact advances an objective when the character holds the quest in progress, the objective's
    fact kind is the fact's, every filter attribute equals the fact's, and the objective is not
    yet met. Progress rises by the fact's count and never passes the objective's count.
16. A quest's objectives all count at once, in no order. *(Owner, 2026-12-11, at the browser
    check:)* unless its definition says `in_order`: then its objectives are **steps**. Only the
    first step not yet met counts; a fact that meets it spills nothing into the next; the log
    shows the steps up to the current one, a later step appearing as the one before it is met,
    and the tracker shows the current step alone (the steps met before it are the log's); and only the current step's talk is offered and marked
    (R54, R55). Each step's objective note (R4), added to the log as it is met, says what comes next.
17. Progress is kept when the delver dies.
18. No package may import the quest package except the code that wires it at startup; a test
    fails the build otherwise.

### C. Quest state and commands

19. A character's quest state is one of **in progress**, **ready to turn in**, **paying out**,
    **done**. A quest the character never accepted, or abandoned, has no state. Quest state is the
    character's, never the account's.
20. A quest is **available** to a character when it has a definition, the character has no state
    for it, and every prerequisite holds.
21. **Accept** succeeds when the quest is available, the character's body is within talk range of
    the quest giver in the same world, and the character holds fewer than the cap of quests in
    progress, ready or paying out. The cap is a tunable, 20 at first. The quest becomes in
    progress with every objective at 0.
22. **Abandon** succeeds from anywhere for a quest in progress or ready to turn in. Its state is
    removed. A quest paying out or done cannot be abandoned.
23. A quest becomes ready to turn in the moment its last objective is met.
24. **Turn in** succeeds when the quest is ready to turn in and the character's body is within
    talk range of the turn-in NPC in the same world. What follows is §F.
25. A refused command answers on its own action with words and a reason code, as a refused
    passive reset does. Reasons: `unknown_quest`, `not_available`, `not_here` (no such NPC in
    reach), `log_full`, `not_held`, `not_ready`, `bag_full`, `try_again` (an outcome the server
    could not learn), `busy` (another quest command of this member is in flight).
26. A member's quest commands are serialised by a guard, and run off the message hub's loop.
27. A done quest is never available again in v1; every quest is once-only.

### D. What the server tells the client

28. When a character is seated in any world, and after every quest command that changes
    something, the server sends that connection the character's **quest list**: each held quest
    with its state and each objective's progress, and the ids of the quests available to the
    character.
29. When a fact advances an objective, the server sends that connection the quest, the objective
    and the new progress, and the quest's new state when it changed, on the tick it happened.
30. Quest state is never in the per-tick snapshot.
31. A quest that is not available to the character is not sent and is not shown anywhere.

### E. Counting and saving

32. The quest module keeps a **tracker** per seated character: the held quests' objectives and
    progress, loaded from the database when the character is seated in a world.
33. Progress is counted in the tracker on the world's own loop and sent (R29) before it is saved.
    Nothing on the loop waits for the database.
34. Progress is saved: periodically while it has unsaved changes, on a tunable interval of 5
    seconds at first; at once when an objective is met; and before the character leaves a world,
    is handed to another pod, or is released after a disconnect.
35. A save never lowers a stored progress and never moves a stored state backwards. A stale
    tracker on another pod cannot undo what a newer one saved.
36. Quest state and owed rewards are the only quest data in the database, in tables only the
    quest package reads and writes, created by new numbered migrations.
37. A character seated while their quest state cannot be loaded is seated without a tracker:
    their facts count nothing, quest commands answer `try_again`, and the load is tried again at
    their next seat.

### F. Quest rewards

38. Every reward call of a turn-in carries a key derived from the character id, the quest id and
    the completion number, which is 1 in v1. The key is the same on every attempt (ADR-0123).
39. **Items first.** A turn-in with item rewards grants all of them into the character's bag in
    one call before anything else changes. A definite refusal for a full bag refuses the turn-in
    with `bag_full`: nothing is given and the quest stays ready to turn in. *(Owner, 2026-12-11,
    at the browser check; ADR-0125:)* Any other failure of the grant is tried again as R44 says;
    still failing after the third try, the turn-in answers `try_again` and the quest stays ready
    to turn in. Items are never mailed.
40. The item grant is a new items-service entry: under the member's token, keyed by the caller's
    grant id, into the named character's bag, all or nothing, refused with a bag-full reason when
    the items do not all fit, answering a replayed key with the first grant's items and no new
    ones, and leaving a refused key free to be used again.
41. When the items have landed, or the quest has none, the quest becomes **paying out** and its
    remaining rewards are stored as **owed rewards**, in one transaction.
42. Gold is then credited through wallet-service's keyed credit, and experience through a new
    character-service entry: under the member's token, keyed by the caller's key and the
    character, adding the amount once per key, answering a replayed key as a success that added
    nothing, and returning the character's level and experience.
43. Each owed reward is marked as landed when its call answers that it applied or had already
    applied. When none is left owed the quest becomes **done**.
44. A reward call of unknown outcome is never sent another way. Before the quest is paying out,
    the turn-in answers `try_again` and the quest stays ready to turn in. Once it is paying out,
    the reward stays owed. *(Owner, 2026-12-11, at the browser check: gold is the exception of
    R45, mailed under its own key, which is the same call, not another way; ADR-0124.)*
    *(Owner, 2026-12-11, at the browser check; ADR-0125:)* At a turn-in, each reward call (the
    item grant, the gold credit, the experience grant) is tried up to three times, always the same
    call under the same key, stopping at the first that lands; only after the third does the
    turn-in answer `try_again` (items), mail the gold (R45) or leave the experience owed. A
    definite refusal (a full bag, a character gone, a token rejected, a call refused as malformed)
    is not tried again. Each try has its own time limit, with a short wait between tries.
45. Owed experience is tried again when the character is next seated in any world, with that
    connection's token, off the loop, once per seat. There is no other retry beyond the
    turn-in's own tries (R44). *(Owner, 2026-12-11, at the browser check; ADR-0124, ADR-0125:)*
    Owed gold is never tried again as a credit after the turn-in. When a turn-in's gold credit
    still fails or answers nothing certain after its three tries, or is refused outright, and
    whenever a seat finds gold still owed, the gold is sent
    to the member's mailbox in a letter titled "Owed for <quest name>", whose body says the
    reward for that quest could not be paid when it was turned in and is enclosed, which never
    expires in practice (9999-12-31), and whose gold carries the gold's own credit key: its claim
    credits under that key, so gold whose first credit landed is never paid twice. The letter
    request is written with the gold's move to **mailed**, in one transaction. Mailed gold no
    longer keeps the quest paying out: with nothing else owed, the quest is **done**.
46. After a quest's experience lands, the character's level and experience are updated on the
    member's records and on their live body in the hub or field, so the level shown is the new
    one without a reseat.
47. When a turn-in reaches done, or paying out, the server sends the quest list (R28) and what
    was given. *(Owner, 2026-12-11, at the browser check; ADR-0124:)* It also says what gold was
    mailed (R45), and the client's notice says that gold was sent to the mailbox; the same is sent
    when a later seat mails or pays what was owed. *(Owner, 2026-12-11, at the browser check:)* It
    says whether it is the turn-in itself (`at_turn_in`), which alone shows the quest complete
    banner (R57).

### G. Client

48. **Quest log.** A UI-scene panel (ADR-0086 D1: fixed to the screen and shared by every world),
    opened and closed with **J** in the hub, a field and a run. J is a tunable. It is refused
    while typing, under a dialogue card, and after a run's end, as the tree's key is.
49. The log lists each held quest by name with its description, each objective's label and
    progress as `n / count`, and its quest rewards. A quest ready to turn in is marked and names
    its turn-in NPC. A quest paying out says its rewards are on their way and has no controls.
    The log shows held / cap. With no quest held it says so.
    - Under the description stand the quest's **notes**: the objective note of each objective met, in
      the objectives' order, added the moment its objective is met, so the log tells the quest
      as far as the player has got. A counted objective's note shows once its count is met.
      (Owner, 2026-12-11, at the browser check.)
    - The log is split in two panes (Owner, 2026-12-11, at the browser check: "the list shows
      only quest titles; clicking one shows its progress in another panel on the right"). The
      list on the left shows each held quest's name only, with a short mark for one ready to turn
      in ("Ready") or paying out ("Paying out"), and held / cap above it; titles past what fits
      are paged at its foot. The pane on the right shows the chosen quest alone: its name, its
      ready mark naming the turn-in NPC or its paying-out line, its description, its objectives
      as `n / count`, its quest rewards, and its abandon control at the foot of its words. Text
      longer than the pane scrolls with the mouse wheel over it, with a slim scroll mark, and
      goes back to the top when another quest is chosen.
    - Clicking a title chooses it. On opening, the quest chosen last stays chosen while it is
      held, otherwise the first; when the chosen quest leaves the log, the first remaining one is
      chosen. With no quest held, the empty log's words stand in the list and the pane is blank.
      The choice is the client's alone and is never sent.
50. Each quest in progress or ready to turn in has an abandon control, behind a confirm. In the
    split log (R49) it stands in the pane, for the chosen quest, and its confirm stands in its
    place. (Owner, 2026-12-11, at the browser check.)
51. Esc closes the log in the UI scene's escape order; the log has a depth in the window band;
    opening and closing it play the panel sounds the tree uses.
52. **Corner icon.** The corner row gains a quest log icon at its left end, labelled with its
    key, a bronze knockout (ADR-0080). First choice of shape: a half-unrolled parchment showing
    lines of writing, with no wax seal or ribbon. If it reads like the "Take a Contract" page icon
    or the settlement record scroll beside them, an open book is used instead. The owner is shown
    a contact sheet of it beside those two.
53. The icon carries the corner row's ember mark while any held quest is ready to turn in.
53a. **Quest tracker.** A UI-scene HUD piece (ADR-0086 rules 1.1, 1.2) on the right of the
    screen in the hub, a field and a run: the tracked quests stacked top to bottom in a block
    standing against the right edge under the top-right column (the minimap, the floor line, the
    escaped count), every line in it flush left with no indent,
    following the column's bottom as the minimap is enlarged, put in the overlay or absent, and
    above the controls badge, so it never meets the corner row, the chat window or the ability
    bar. It is 240 wide; a long name is cut with an ellipsis, an objective's line wraps, and
    lines past the room left are dropped. Light HUD type over one faint backing. (Owner,
    2026-12-11, at the browser check.) Each quest after the first stands a little apart from the
    one above it, a thin faint rule across the gap between them. (Owner, 2026-12-11, at the
    browser check.)
53b. The player chooses which quests are **tracked**, at most three. The log's pane (R49) has a
    Track control, a box ticked while the chosen quest is tracked; with three tracked, an
    untracked quest's Track is held, faint, with a short hint. A quest newly accepted is tracked
    while fewer than three are; a quest that leaves the log stops being tracked. Tracked quests
    are the client's own, kept in the browser per character and never sent. The tracker's order
    is the log's. (Owner, 2026-12-11, at the browser check.)
53c. Each tracked quest shows its name and under it one line per objective, its label and
    `n / count`, a met one in the safe tone; a quest ready to turn in shows instead one line
    "Return to" its turn-in NPC; a quest paying out its paying-out line. A press on a quest's
    name opens the log with that quest chosen, refused as J is (R48). (Owner, 2026-12-11, at
    the browser check.)
53d. A header line, "Quests" with its fold mark at the line's far right, folds the tracker to
    the header and unfolds it;
    the fold is kept in the browser. With nothing tracked the tracker, header included, is not
    shown. Only the header and the names take a press; the rest of its rect leaves the world's
    presses alone. (Owner, 2026-12-11, at the browser check.)
54. **NPC markers.** An NPC shows an exclamation mark over it when a quest it gives is available
    to the character, and a question mark when a quest the character holds is ready to turn in
    to it, as players of the genre expect. Ready wins when both hold. A quest in progress shows
    no marker over its giver. *(Owner, 2026-12-11, at the browser check: the player had to find
    the NPC a quest sent them to unmarked.)* An NPC a held quest in progress still asks the
    player to talk to (its talk row, R55) shows the question mark too, until that talk is done;
    ready wins over it, and it wins over available. Markers are the player's own: another player sees their own. They are drawn in
    the style of the function NPC marker (FS-MRZH7), and the owner is shown them.
55. **Dialogue.** An NPC's dialogue card gains rows after the NPC's own: one per quest it gives
    that is available to the character; one per held quest ready to turn in to it; and one per
    held quest in progress whose turn-in NPC it is and whose definition has an in-progress line;
    and one per talk objective naming it, below. The NPC's own dialogue stays client data and is
    not changed.
    - An available quest's row opens a card with the giver's offer line, the name, objectives
      and quest rewards, and the choices to accept or not now. An accept that succeeds closes the
      conversation, as a turn-in does; a refused one keeps the card up with its words. (Owner,
      2026-12-11, at the browser check.)
    - A ready quest's row opens a card with the turn-in line, its quest rewards, and the choices
      to turn in or not now. A turn-in that succeeds closes the conversation. (Owner, 2026-12-11,
      at the browser check.)
    - An in-progress quest's row opens a card with the in-progress line and each objective's
      progress, and one choice to close it.
    - One per held quest in progress with an unmet `npc_talked` objective naming this NPC: its
      row opens a card with that objective's line and the quest's name, and one choice to close
      it. The card stays up after the objective is met, so the line can be read.
      (Owner, 2026-12-11, at the browser check.)
    - A refusal shows the server's words under the NPC's line and leaves the card up, as the
      Confessor's price card does.
    - A quest line of several pages (R2) is shown a page at a time, each page with the one choice
      the town folk's tellings turn a page with, "Go on"; Esc closes the card on any page. The
      quest's details and the card's choices come only on the last page, under its passage: the
      offer's name, objectives, quest rewards, Accept and Not now; the turn-in's name, quest
      rewards, Turn in and Not now; the in-progress card's objective progress and its close; the
      talk card's quest name and its close. A refusal shows under the last page's passage. A line
      of one page shows as before. (Owner, 2026-12-11, at the browser check.)
56. The client reports a talk (R14) when the player reaches the last page of a quest's talk line
    (R55): for a line of one page, as the player presses its talk row; for a longer one, as they
    go on to its last page. Once each time it is reached; a card closed before then reports
    nothing, and a redraw of the card sends nothing. In the hub and in a field; opening a dialogue
    card reports nothing. (Owner, 2026-12-11, at the browser check: opening the card used to
    report it, and the Confessor said nothing about the quest; then, the talk is reported on
    reaching the line's last page.)
57. **Notices.** A notice line shows an objective's label and new progress when it advances, that
    a quest is ready to turn in when it becomes so, and what a turn-in gave.
    - A quest notice looks the same in every world: the town's small line on its translucent
      strip, held 3.2 s, in a run too (there a little lower, where the run's notification stands,
      clear of the target and boss frames), never the run's coloured notification. Other notices
      keep their own looks. (Owner, 2026-12-11, at the browser check.)
    - A quest made ready to turn in sounds a small cue, `quest_ready` (two plucked notes, the
      turn-in chime's own voice, about 0.7 s, quieter), as its line is said; a line held behind
      the arrival card sounds as it is let go. (Owner, 2026-12-11, at the browser check.)
    - A turn-in sounds the banner's chime alone (below); the Turn in press keeps its own confirm.
      A coins sound on the reward was tried and withdrawn the same day, once the banner moved to
      the turn-in. (Owner, 2026-12-11, at the browser check.)
    - As a quest is turned in (owner, 2026-12-11, at the browser check: was as it becomes ready
      to turn in, which now shows its notice line alone), besides the turn-in's notice line, a
      banner shows at the top centre of the screen: "QUEST COMPLETE" with the quest's name under it, a chime with it
      (its own `quest_complete`, a plucked D-major arpeggio landing on a soft bell, about 2 s, at
      the notice sounds' loudness; it was the party invite's `notify_important` until the owner's
      browser check, 2026-12-11), settling in over about 0.2 s,
      standing about 2.5 s and fading. It shows in the hub, a field and a run, over the HUD and
      under every window, and takes no input. Quests made ready in quick succession show one
      after another, never overlapping. Only the turn-in itself shows it: its `quest_rewarded`
      carries `at_turn_in: true`, and owed rewards paid at a later seat carry `false` and show
      none; never the quest list sent at a seat or a reconnect, nor a quest made ready. (Owner,
      2026-12-11, at the browser check.) *(Owner, 2026-12-12: the banner now stands over the quest log and the notice
      board window too, so a turn-in made at the board shows it; still under the settlement record, the
      letter and the menu.)*
    - While the world's arrival card (a floor's or a place's) is up, the banner, its chime and
      every notice line wait; once the card has fully left they show in the order they came, the
      banner and its ready line at the same moment. With no card up nothing waits. A card that
      never leaves holds them at most 6 s, from the first one held. The card knows nothing of
      quests: the world reports that its card is up. (Owner, 2026-12-11, at the browser check.)
58. Quest state lives in a client store fed by the quest messages; the log, the icon's mark, the
    markers and the dialogue rows read it (ADR-0085 D2). The client never counts a fact itself.
59. Quest names, descriptions, labels and quest lines come from the golden file (R8).
60. The run's controls panel lists J.

### H. Sample quests (content)

61. Four quests ship: the Warden's floor quest and kill quest, the Gravedigger's story, and the
    one-conversation quest the Herbwife gives and the Cottar takes. *(Owner, 2026-12-11, at the
    browser check: seven shipped until then; the talk quest at the Confessor, the escape quest
    and the Ploughman's field kill quest were cut. Their entries below stay as the record of what
    was built; the place filter the field quest used stays in the engine.)*
    Names, text and amounts are drafts and tunables. Each has its offer and turn-in
    lines; the kill quests also have an in-progress line. None gives experience (owner, 2026-12-11), whatever the lines below say.
    - *(Cut, 2026-12-11.)* A talk quest: speak with the Confessor. Gold and experience. It also has an in-progress
      line, and the Confessor's line for its objective. (Owner, 2026-12-11.)
    - A story quest: the Gravedigger asks who rang the chapel bell in the night; speak with the
      Bellringer, who has his line for its objective, and return. Gold. It has an in-progress
      line. (Owner, 2026-12-11.) Its offer and turn-in lines run over two pages and the
      Bellringer's over three; the kill quest's offer over two (R2). (Owner, 2026-12-11, at the
      browser check.)
    - A one-conversation quest: the Herbwife asks the player to tell the Cottar his boy's fever
      broke; the Cottar is both the talk and the turn-in, his line over three pages. Gold.
      (Owner, 2026-12-11.)
    - A kill quest: kill 15 of any monster in the Spire, on any floor; a field kill does not
      count. Gold, experience and one item. (Owner, 2026-12-11, at the browser check: it named
      one archetype, the Bone Archer and then the Ghoul, but past the first levels a floor
      draws only a few kinds out of the many its tier unlocks, so no one archetype is always
      there.)
    - *(Cut, 2026-12-11.)* A field kill quest: the Ploughman asks the player to kill 6 Boars in the Gentle Meadows,
      the field the town's gate opens on. A field kill counts for the player who struck the
      killing blow. Gold. (Owner, 2026-12-11, at the browser check.) Only a boar killed in the
      Gentle Meadows counts; one on the Wayfarers' Road does not. (Owner, 2026-12-11, at the
      browser check.)
    - Each kill quest says where its monsters are: its description, shown in the quest log, ends
      with a "Where:" line. The objective's label does not name the place, so the tracker stays
      short. (Owner, 2026-12-11, at the browser check.)
    - *(Cut, 2026-12-11.)* An escape quest, requiring the kill quest done: escape the Spire once. Gold and experience.
    - A floor quest, open to every character: pass the Spire's first floor once (`floor_passed`,
      floor 1). Gold. It has an in-progress line, its offer runs over two pages, and its
      description ends with a "Where:" line. (Owner, 2026-12-11, at the browser check.)
    - *(Owner, 2026-12-11, at the browser check: a talk quest that shows the whole flow.)* The
      story's second part, requiring the story done and level 5, done in order (R16): ask the
      Pilgrim what he saw, then the Confessor whose name is written for that night (each talk's
      line over three pages), then put down 8 monsters on the Spire's first floor; each step's
      note says where next. The Bellringer, not the Gravedigger who gives it, turns it in. Gold
      and one item. Five quests ship with it.

## User Stories

1. As a player, I want an NPC with a quest for me to be marked, so that I can find quests
   without asking everyone.
2. As a player, I want to read a quest's description, objectives and rewards before I accept it,
   so that I know what I am taking on.
3. As a player, I want to decline a quest and find it still offered later, so that reading it
   costs nothing.
4. As a player, I want a kill to count toward my quest the moment the monster dies, so that the
   game feels responsive.
5. As a player, I want a line on screen when an objective advances, so that I need not open the
   log to follow it.
6. As a player in a party in the Spire, I want my teammates' kills to count for my quest, so that
   we do not fight over the last hit.
7. As a player in a field, I want to know only my own kills count, so that the rule matches the
   experience I get there.
8. As a player who dies in the Spire, I want my quest progress kept, so that a failed run still
   moved me forward.
9. As a player, I want to open my quest log with J anywhere, so that I can check progress in the
   middle of a run.
10. As a player, I want to open the log from a corner icon, so that I can use the mouse.
11. As a player, I want the corner icon marked when a quest is ready to turn in, so that I know
    to head back.
12. As a player, I want a quest ready to turn in to name who to return to, so that I do not have
    to remember.
13. As a player, I want the NPC I must return to marked differently from one offering a quest,
    so that I can tell them apart from across the square.
14. As a player, I want to turn in a quest by talking to its NPC and receive everything at once,
    so that a quest ends cleanly.
15. As a player with a full bag, I want the turn-in refused with a clear reason and nothing
    given, so that I never lose an item reward.
16. As a player, I want to see what a turn-in gave me, so that I know it landed.
17. As a player, I want my level to rise on the spot when a quest's experience takes me over,
    so that the reward is felt.
18. As a player, I want to abandon a quest I no longer want, so that it stops taking a slot.
19. As a player, I want to be asked before a quest is abandoned, so that a slip does not cost my
    progress.
20. As a player, I want to accept an abandoned quest again, so that abandoning is not final.
21. As a player, I want quests I cannot take yet kept out of sight, so that the list is only what
    I can act on.
22. As a player, I want a quest to appear at its NPC once I finish the one before it, so that
    quests can tell a story in order.
23. As a player, I want to be told when my log is full, so that I know why I cannot accept.
24. As a player whose turn-in was interrupted, I want the rest of my rewards to arrive when I
    next log in, so that I lose nothing to a crash.
25. As a player, I want a quest that is paying out shown as such, so that I am not left wondering.
26. As a player with several characters, I want each to have its own quests, so that a new
    character starts fresh.
27. As a player, I want a reward never given twice or half-given for good, so that the economy
    stays fair.
28. As a designer, I want to add a quest by adding one data file, so that content does not need
    code.
29. As a designer, I want the server to refuse to start on a broken quest file and name it, so
    that a typo is caught before players meet it.
30. As a designer, I want any NPC to be able to give a quest, so that I am not limited to special
    NPCs.
31. As a designer, I want to chain quests by prerequisite, so that I can build a storyline.
32. As a developer, I want combat, drops and dialogue to stay ignorant of quests, so that quest
    work never edits them.
33. As a developer, I want one place to publish "this happened", so that a new kind of objective
    is one line in the feature it belongs to.
34. As a developer, I want a test to fail when a package imports the quest package, so that the
    boundary cannot erode quietly.
35. As an operator, I want every stage of a turn-in logged by its key, so that a missing reward
    can be traced.
36. As a player, I want the NPC to speak to me about the quest in their own words when they
    offer it and when I return, so that a quest feels given by someone.
37. As a player returning before I am finished, I want the NPC to say something about it, so
    that the visit is not empty.
38. As a designer, I want a quest's dialogue in the quest's own file, so that adding a quest
    never means editing client code.

## Acceptance Criteria

Definitions

- [ ] game-service starts with the seven sample definitions and holds them in memory. *(Owner,
      2026-12-11, at the browser check: three at first.)*
- [ ] The Warden offers the floor sample to every character, and passing the Spire's first
      floor once makes it ready to turn in. *(Owner, 2026-12-11, at the browser check.)*
- [ ] Each fault in R6 stops startup with the file and the fault named.
- [ ] The golden file matches the definitions; the Go test rewrites it on request and the client
      test fails when it differs.
- [ ] Every hub and field NPC has an NPC id on the wire.

Facts and progress

- [ ] In a run, a monster's death advances the matching objective of every delver in play and of
      no one dead, escaped or left behind.
- [ ] In a field, a monster's death advances the killer's objective only.
- [ ] A kill by a hired ally, or with no player killer, advances nothing.
- [ ] A filter on `elite`, `boss` or `top_boss` matches only such kills.
- [ ] A run's kill fact names its floor and a field's none; a `floor` filter counts only that
      floor's kills, and with `boss: "true"` only that floor's boss. A `floor` value that is not
      a whole number from 1 stops startup. *(Owner, 2026-12-11, at the browser check.)*
- [ ] Climbing the stairs up from floor N to a floor the run has not stood on publishes
      `floor_passed` floor N for every delver in play, and the dead nothing; going down, or back
      up to a floor stood on, publishes nothing. Stepping through the way out publishes
      `floor_passed` for the top floor to that delver, and `run_escaped` as ever. *(Owner,
      2026-12-11, at the browser check.)*
- [ ] A filter on `place: spire` counts a kill on any floor of a run, of any monster, and no
      field kill; a filter naming a field counts only that field's kills. *(Owner, 2026-12-11,
      at the browser check.)*
- [ ] An escape advances a `run_escaped` objective once; a death does not.
- [ ] A reported talk within range advances an `npc_talked` objective; one out of range, or
      naming an NPC not in the player's world, does nothing and gets no reply.
- [ ] Progress stops at the objective's count.
- [ ] The client receives the new progress on the tick of the fact.
- [ ] Progress survives the delver's death.
- [ ] `internal/systems/combat.go` is unchanged by this feature.
- [ ] The import test fails when a package other than the wiring imports the quest package.

Commands

- [ ] Accept at the giver, in range, with prerequisites met, puts the quest in progress at 0.
- [ ] Accept is refused with the right reason: out of range, prerequisites unmet, already held,
      already done, log full.
- [ ] Abandon works in the hub, a field and a run, and removes the state; the quest is available
      again.
- [ ] Abandon is refused for a quest paying out or done.
- [ ] A quest becomes ready to turn in when its last objective is met, and that is saved at once.
- [ ] Turn in is refused when not ready or out of range of the turn-in NPC.
- [ ] Two quest commands of one member never run at once; the second answers `busy`.

Saving

- [ ] Progress is saved within the interval, at once on an objective met, and before leaving a
      world.
- [ ] A character seated on a second pod loads the progress the first pod counted.
- [ ] A save with a lower progress than the stored one changes nothing.
- [ ] No quest database call runs on a world's loop or the message hub's loop.
- [ ] A failed load seats the character, answers quest commands `try_again`, and loads at the
      next seat.

Rewards

- [ ] A turn-in with a full bag gives nothing and leaves the quest ready to turn in.
- [ ] A turn-in gives every item, the gold and the experience exactly once.
- [ ] Repeating a turn-in after an item grant of unknown outcome gives no second item.
- [ ] With the quest paying out and experience owed, the next seat grants it once and the quest
      becomes done.
- [ ] Gold whose credit does not land at a turn-in in its three tries, or found owed at a seat, is
      mailed once in a letter naming the quest, whose claim credits under the gold's own key; it
      is never credited again by the quest module. *(Owner, 2026-12-11, at the browser check;
      ADR-0125.)*
- [ ] At a turn-in the item grant, the gold credit and the experience grant are each tried up to
      three times under the same key, stopping at the first that lands; a definite refusal is
      tried once. *(Owner, 2026-12-11, at the browser check; ADR-0125.)*
- [ ] A reward call of unknown outcome is never followed by a different kind of call for that
      reward.
- [ ] The items-service bag grant is all or nothing, refuses a full bag with its own reason,
      answers a replayed key with the first grant, and frees a refused key.
- [ ] The character-service experience grant adds once per key and returns the level and
      experience.
- [ ] A level gained from a quest shows in the hub without a reseat.

Client

- [ ] J opens and closes the log in the hub, a field and a run; not while typing, not under a
      dialogue card.
- [ ] The log shows names, descriptions, objective progress, rewards, the ready mark with the
      turn-in NPC, the paying-out line, held / cap, and its empty state.
- [ ] The log lists titles only, with the Ready and Paying out marks; clicking a title shows that
      quest in the pane beside the list, which scrolls with the wheel when the quest is longer
      than it.
- [ ] Abandon asks first.
- [ ] Esc closes the log in order; the panel sounds play.
- [ ] The corner icon opens the log, shows its key in its label, and is marked while a quest is
      ready to turn in.
- [ ] The quest tracker stands as a left-aligned block against the right edge under the top-right column in the hub, a field and a
      run, following it as the minimap changes size, and meets no other HUD piece.
- [ ] At most three quests are tracked; Track in the log ticks one, held with its hint at three;
      a newly accepted quest is tracked while there is room; one leaving the log is dropped; the
      choice and the fold survive a reload, per character.
- [ ] A tracked quest shows its objectives as `label n / count`, "Return to" its NPC when ready,
      or its paying-out line; its name opens the log on it; the header folds and unfolds it;
      with nothing tracked nothing shows.
- [ ] An NPC shows an exclamation mark for an available quest and a question mark for a ready
      one; ready wins; a quest in progress shows none.
- [ ] A dialogue card shows a row per available and per ready quest of that NPC, and none for a
      quest not available.
- [ ] The offer line shows on an available quest's card and the turn-in line on a ready one's.
- [ ] A quest in progress with an in-progress line gets a row at its turn-in NPC showing that
      line and its progress; one without the line gets no row.
- [ ] A definition missing its offer or turn-in line stops startup.
- [ ] A quest line, or a talk objective's line, written as a list of pages loads page by page; an
      empty list or a blank page stops startup; the golden carries every line as a list of its
      pages, and the client test fails on a line that is not one.
- [ ] An `npc_talked` objective without an NPC filter or a line, or a line on another kind,
      stops startup.
- [ ] The NPC a held quest's talk objective names shows a row for it; pressing it shows the
      line, reports the talk and meets the objective; opening the card alone reports nothing.
- [ ] A quest card whose line runs over several pages shows one page at a time with "Go on"
      alone, and the details and choices (Accept / Turn in / Not now / Farewell) only on the last
      page; Esc closes it on any page; a line of one page shows as before.
- [ ] A talk line of several pages reports the talk once, as its last page is reached, not at the
      row's press nor on a page before it; closed early, it reports nothing.
- [ ] Accepting and turning in from the card work, and a refusal's words show on the card.
- [ ] Notices show on progress, on ready, and on turn-in.
- [ ] A quest made ready while an arrival card is up shows its banner, chime and ready line only
      once the card has left, together; with no card up they show at once; a stuck card holds
      them at most 6 s. *(Owner, 2026-12-11, at the browser check.)*
- [ ] A quest becoming ready shows the "QUEST COMPLETE" banner with its name at the top centre,
      with its chime, in the hub, a field and a run; several made ready at once show one after
      another; a seat's or a reconnect's quest list and a turn-in show none.
- [ ] The controls panel lists J.
- [ ] Owner check: the contact sheet of the icon beside the two existing scroll shapes, and the
      three sample quests played from accept to turn-in in the browser.

## Edge States

- **Crash after the items land, before paying out is stored.** The quest is still ready to turn
  in. The player turns in again; the item grant answers that the key was already granted; the
  flow goes on.
- **Crash while paying out, player gone.** The rewards stay owed until the character is next
  seated; then the gold is mailed and the experience granted. *(Owner, 2026-12-11, at the browser
  check.)*
- **The bag fills between the dialogue opening and the turn-in.** The grant refuses; nothing was
  given; `bag_full`.
- **A service is down at turn-in.** Each call is tried three times first (R44); a service back
  within those tries pays as usual. Still down: before paying out, `try_again`, the quest stays
  ready; while paying out, the experience stays owed and the gold is mailed after its third try
  (R45). *(Owner, 2026-12-11, at the browser check; ADR-0125.)*
- **The token is rejected during the retry at seat.** The experience stays owed; tried at the next
  seat. Gold is never retried at a seat, only mailed.
- **The gold's letter cannot be written** (the database down). The gold stays owed; the next seat
  mails it. *(Owner, 2026-12-11, at the browser check.)*
- **The gold's first credit landed though it answered nothing.** The letter still comes; its Take
  credits under the same key, which wallet-service answers as already applied: the claim succeeds
  and the balance does not move again. *(Owner, 2026-12-11, at the browser check.)*
- **The same character seated on two pods** (presence is best-effort). Both count; saves only
  raise progress; reward keys make a double turn-in give once.
- **Quest accepted or abandoned while in a run or field.** The tracker changes with the command,
  on the same pod.
- **An objective is met by the same fact that is being saved periodically.** The met objective is
  saved at once regardless.
- **Disconnect during the reconnect grace.** The tracker is kept while the body is; it is saved
  before the body is released.
- **A fact for a character with no tracker** (load failed, or not seated). It counts nothing.
- **A talk reported for an NPC id the quest does not name.** It is a fact like any other and
  matches no objective.
- **A talk reported many times.** Each counts toward a talk objective until its count; nothing
  beyond.
- **A quest held when its definition is removed.** Void (R9): it leaves the log, takes no slot,
  and its row is left in the database untouched.
- **A prerequisite quest's definition is removed.** The dependent definition fails startup (R6).
- **Level drops below a prerequisite after accept.** Cannot happen; levels do not fall.
- **The character is deleted with quests held or rewards owed.** The rows are never loaded
  again; nothing is paid.
- **The log is open when the last quest is turned in.** It shows its empty state.
- **The turn-in NPC is in a field and the player is in the hub.** No row is offered; the log
  names the NPC.
- **The dialogue card is open when the quest list changes.** The rows are redrawn from the store.
- **A quest list arrives before the client's art is loaded.** It is held with the other one-shot
  messages and applied after.
- **A member's token expires mid turn-in.** As a service down.
- **Experience lands at the level cap.** The grant succeeds; the level does not change.

## Out of Scope

- Repeatable, daily or weekly quests; assigned quests; auto-completing quests; achievements.
- Account-scoped quests.
- Facts from other services (a marketplace sale, a level-up) and an AMQP consumer in
  game-service.
- Fact kinds beyond the three: opening a container, picking up or carrying out an item, buying,
  dying, reaching a place, time limits.
- Objectives that count only on escape; optional objectives; failing a quest. (Ordered
  objectives were here until the owner's browser check, 2026-12-11: R16.)
- Prerequisites beyond quests done and level (class, race, an item held).
- A choice among rewards; reward kinds beyond gold, experience and items.
- Rewards by mail (beyond owed gold, R45), a standing worker for owed rewards, and a service
  credential.
- Sharing a quest with a party; a party-wide objective.
- Quest lines of several passages paged with "Go on"; choices within a quest line; a line said
  after a quest is done.
- An NPC's own dialogue moving to the server, dialogue trees, an NPC's memory of the player
  beyond quest state.
- Quest markers on the minimap or the town map; a tracker pinned on the HUD; a map pointer to an
  objective.
- A count on the corner icon; the dev gallery (HUD chrome is not a tracked family). The quest notices, the
  banner and the NPC marks are on the gallery (a `quests` family), and the quest sounds on the sound board
  (Owner, 2026-12-11, at the quests browser check).
- Editing quests without a restart; an editor or back office for quests.
- A main story and any quest content beyond the three samples.
- Clearing void quest rows from the database.
