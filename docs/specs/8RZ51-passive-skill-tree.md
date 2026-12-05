# FS-8RZ51: Passive skill tree

> Status: work-order · SPECIFICATION.md: `game-server/game-service/SPECIFICATION.md` "### Progression" (passive skill tree), "### Persistent world (MMO-RPG refactor)" (skill tree persistence); `game-client/SPECIFICATION.md` "### Character" (passive skill tree) → this FS · Owner of persisted allocations: **character-service** (no SPECIFICATION.md of its own; its lines are carried by game-service's "Skill tree persistence", as FS-BDA7X did) · Siblings (same scoping session, 2026-11-21): [FS-04EEA](04EEA-class-tree-abilities.md) (the tier-3 ability), [FS-E1ZDG](E1ZDG-specializations.md) (the tier-6 pick), [FS-1J1CB](1J1CB-specialization-looks.md), [FS-Q18Q3](Q18Q3-ability-bar.md) · Changes: [FS-BDA7X](BDA7X-character-leveling.md) R20 ("no skill points") via its `## Change: Passive points from levels → FS-8RZ51` stub · Touches: [FS-3EBCA](3EBCA-hud-corner-icons.md) (a sixth corner icon, §F), [FS-HRH2J](HRH2J-gear-and-stats-overlay.md) (passives on the character panel, §F R44) · Builds on: [FS-JS7C8](JS7C8-class-run-attack-walk-pointer-facing.md) (the attack slow), [FS-4R9M9](4R9M9-item-levels-affixes-and-uniques.md) (worn crit, attack speed, move speed, pierce and their caps), [FS-MAMHR](MAMHR-mercenary-class.md) (parry window, riposte), [FS-JTNPR](JTNPR-shadow-shot.md), [FS-8AY7S](8AY7S-class-resources-and-combat-hud.md) (class resource) · Related ADRs: ADR-0009 (idempotency belongs to the caller), ADR-0030 (aiming is client presentation), ADR-0064 (own-frame state), ADR-0079 (the acting player is the connection's), ADR-0080 (canvas HUD icons), ADR-0082 (passive points are spent only in town and take effect at the next seating), ADR-0083 (character-service owns passive ranks; the spend rule is one shared package), ADR-0084, ADR-0085, ADR-0086 (the UI scene: where the client pieces live, who sends the spend; integrator correction 2026-11-21 — reason: ADR-0084–0086 (UI scene) landed upstream) · Vocabulary: [`game-service/CONTEXT.md`](../../game-server/game-service/CONTEXT.md) (*HUB world*, *town*, *character in play*, *seating*); pending via `domain-model`: *passive point*, *passive tree*, *node*, *rank*, *tier gate*, *filler node*, *kicker*, *unspent points*

## Summary

Every level-up from 2 to 20 gives a character passive points (20 in all), which the player spends
in town on a class tree of six tiers. Most nodes are passives taken over two or three ranks, the
last rank of a kicker adding a small rule that changes how the class plays. One node in the
middle grants the class's tree ability (FS-04EEA), and one two-way pick at the bottom grants a
specialization (FS-E1ZDG). There is no respec: a point spent is spent for good, and a full
character cannot take everything. The tree opens with a key and a corner icon in every world, and
every node says what it gives before it is picked.

The tree is there for choice and class identity, not to make the game easier ("too easy is beside
the point"). Power is a side effect, so the v1 numbers below are small placeholders.

### Decision record

Settled by Kranti during scoping (2026-11-21): the points (1 per level-up 2..19, 2 at level 20),
saving points, spending only in town and viewing anywhere, no respec, the six-tier shape with its
gates (option A; per-class branches rejected), key 3 at level 10, tier 6 at 18 spent, the rank
curve (R1 and R2 a stat, R3 the stat again plus a kicker), kickers built only on primitives the
game already has, shared filler icons and 7 class icons per class, a tooltip on every node.

Charter defaults (approval by Kranti, 2026-11-21), marked *charter default — reason: …* where they
appear: the spend over the game socket, persistence in character-service with derived points, the
shared definition package, the effect timing, the wire, the overlay and its shortcut, the icon
build, the v1 numbers, ownership of the tier-3 and tier-6 effects, and no reset tool.

Defaults picked here where neither covers a question (the smaller v1), marked *(v1)*.

## Requirements

### A. The tree definition (game-server/common)

1. **One definition, shared** *(charter default — reason: FS-BDA7X R15's precedent; character-service
   and game-service must agree on every rule, so neither keeps its own copy)*. A package under
   `game-server/common/` (`passivetree`) holds, per class: every node's id, tier, slot, max rank,
   per-rank values, and the tier gates; the points earned at each level; and the spend rule (R9).
   Both services import it. Tuning a value is an edit to this package only.
2. **The shape** (decided). Every class tree has six tiers:

   | Tier | Gate | Nodes (max rank) |
   |---|---|---|
   | 1 | open | filler `t1a` (2), filler `t1b` (2) |
   | 2 | 4 points spent above | kicker `t2a` (3), kicker `t2b` (3) |
   | 3 | 8 points spent above | ability `t3` (1), FS-04EEA |
   | 4 | the tier-3 node taken | filler `t4a` (2), filler `t4b` (2) |
   | 5 | 13 points spent above | kicker `t5a` (3), kicker `t5b` (3) |
   | 6 | 18 points spent above | specialization `t6a` (1) **or** `t6b` (1), FS-E1ZDG |

   22 ranks for 20 points. "Spent above" counts the ranks held in every tier with a smaller number.
   Tier 4's gate is the tier-3 node alone (by then at least 9 points are spent).
3. **Node ids** are `<class>.<slot>`, e.g. `warrior.t2a`, `mercenary.t6b`: the slot, never the
   node's name *(v1 — reason: the names are placeholders and ids are permanent, R5)*. Classes are
   `warrior`, `mage`, `archer`, `mercenary`. A class's nodes are only its own.
4. **Points earned** (decided): level L has earned `L − 1` points for L < 20, and **20** at level 20
   (two arrive at level 20). Level 10 has earned 9: the 8-point gate plus the ability.
5. **Node ids are permanent once shipped.** Saved ranks point at them, and there is no respec or
   refund path, so a shipped node is never removed, renamed, re-tiered or given fewer ranks. Its
   name, copy and per-rank values may be retuned. A change that would invalidate saved ranks needs
   a refund path first (out of scope).
6. **The client is pinned to the definition by a golden** *(charter default — reason: drift fails a
   test. The golden sits beside the client's data, as the town's does, not in
   `game-server/contract-fixtures`, which holds only the contract gates' known-bad inputs)*. A Go test in the package writes
   `game-client/src/data/passiveTree.golden.json` (ids, class, tier, slot, kind, max rank, gates,
   per-rank values) and fails when the definition and the file differ; `-update` rewrites it,
   never a hand edit, as `hub_town_golden_test.go` does for the town (FS-B0H2D R19). The client
   reads the tree's structure and numbers from that file and keeps only presentation (R39), and a
   client test fails when either side has a node id the other lacks.

### B. Points and the spend rule

7. **Unspent points are derived, never stored** *(charter default — reason: one fact, one place;
   level is already persisted)*: `earned(level) − Σ ranks held`. Points may be saved
   indefinitely (decided); saving never gets round a gate or the tier-6 rule.
8. A rank is taken **one at a time, in order**: rank n of a node needs rank n − 1 of it.
9. **The spend rule** (one function in the package, R1). A spend of node N to target rank r for a
   character of class C, level L, holding ranks H, is allowed when all hold:
   - N is one of C's nodes;
   - r = H[N] + 1 and r ≤ N's max rank;
   - N's tier gate is met by H;
   - unspent(L, H) ≥ 1;
   - N is a tier-6 node and the other tier-6 node is not held, or N is not a tier-6 node.

   It answers with which rule refused it: unknown node, out of order, max rank, tier locked, no
   points, specialization taken.
10. **A target already reached is a no-op success** (ADR-0009's principle: the target rank is the
    deterministic key). A spend whose target r ≤ H[N] changes nothing and reports success with
    nothing applied, so a retried or duplicated spend never takes a second point.

### C. Persistence (character-service)

11. **character-service persists ranks per (character, node)** *(charter default — reason: it owns
    the character)*: a new table keyed by `(character_id, node_id)` with the rank (1..3) and when it
    last changed. A migration in `character-service/migrations` creates it (the Dockerfile copies
    migrations; the migrations redesign is deferred).
12. **A spend RPC** (`SpendPassivePoint`, §API surface), scoped by member like every other call:
    another member's, a deleted and an unknown character are NotFound (FS-BDA7X R1).
13. **The spend is decided again where it is written** *(v1 — reason: the owner of the data guards
    its invariants; game-service's check is for the player's answer, this one is the truth)*. In one
    transaction character-service locks the character row, reads its level and ranks, and runs the
    same spend rule (R9) on what it holds. Refused, it writes nothing and answers with the rule's
    code. Allowed, it writes the rank. A target already held (R10) answers OK with `applied = false`.
    Two concurrent spends of the same character are serialised by the row lock; at most one takes
    any given rank.
14. **The character read returns the ranks** *(charter default — reason: game-service loads them at
    entry like level and experience, FS-BDA7X R5/R7)*. `Character` gains its held ranks (nodes at
    rank ≥ 1). `GetCharacter` and `ListCharacters` carry them; the gateway's character operations
    keep their response shape (no OpenAPI change).
15. Deleting a character (soft delete) leaves its ranks; a deleted character reads and spends as
    NotFound.

### D. The spend over the game socket (game-service)

16. **The client spends with one inbound action**, `spend_passive_point`, payload
    `{ node_id, rank }` where `rank` is the target rank *(charter default — reason: the town rule
    and the seated character already live in game-service; no gateway or OpenAPI change)*. Who
    spends is the connection's player (ADR-0079); the character is their character in play.
17. game-service **refuses**, without calling character-service, a spend when:
    - the player's record names no world or any world but the HUB world ("town" in copy) *(charter
      default)*;
    - the player is queued for a run *(v1 — reason: a queued member's run is built from the
      character they queued with, and a run on another pod would never see the spend; leaving the
      queue first keeps every run's seating true without touching the matchmaker)*;
    - the spend rule (R9) refuses it against the character in play.
18. A spend whose target the character in play already holds (R10) is answered as a success with
    nothing sent and nothing called.
19. Otherwise game-service calls `SpendPassivePoint` **off the message hub's loop** (as `enter_hub`
    does: every other connection's messages pass through that loop), with a timeout.
20. **On success the character in play takes the ranks at once** *(charter default — reason: the
    player sees the spend in town straight away)*: the server-held record merges the returned ranks
    by taking the higher rank per node (ranks only rise, so two answers arriving out of order
    still leave the record right), and the player's HUB world body takes the new effects (R27).
    Nothing is sent on success: the next state shows it.
21. A refusal is answered with the existing refusal message (action + reason words, as
    `forfeit_run` is), in the words of §Edge States. A refusal code from character-service that
    game-service's own check passed (R13) is answered in the same words, except **no points**,
    which reads as a level still being recorded (§Edge States).
22. A spend is never retried by the server. The client's retry is the same message with the same
    target rank (R10 makes it safe).

### E. The wire

23. **`current_player` carries the tree in every world** *(charter default — reason: the tree can be
    viewed anywhere)*: `passive_ranks` (an object of node id → rank, nodes at rank ≥ 1 only; `{}`
    when none) and `passive_points` (unspent, R7, from the character's current level, so a level-up
    in a run raises it at once). Own frame only (ADR-0064): `other_players` carries neither (what
    others see of a specialization is FS-E1ZDG's).

### F. Effects

24. **Effects apply when a character is seated in a world** *(charter default — reason: one place,
    the seating, already builds the body from class, level and gear)*: the HUB world, a field, a
    run, the same-pod switch, the return to the HUB, a field visit and a handoff seat. A field or a
    run sees a spend from its next seating.
25. **Passive bonuses sit beside the character's own stats like worn gear does, never written into
    them**, and are summed with gear wherever gear's are read. Attack speed and move speed from the
    tree count inside the same caps as gear's (FS-4R9M9): one ceiling on the total.
26. Percent of max HP is of the character's **own** max HP at seating (class base plus level growth,
    no gear), rounded to the nearest whole point; a level-up later in the same world does not
    recompute it *(v1)*. Percent of regen is of the class's base regen and accrues below a whole
    point like regen already does, never rounded away.
27. **A spend in town changes the HUB world body at once**: its bonuses are recomputed from the new
    ranks; a max HP or max resource that rose raises its current value by the same amount (a full
    bar stays full).
28. **Filler nodes** (2 ranks, per rank; the scoping placeholders) *(charter default)*:

    | Slot | warrior | mage | archer | mercenary |
    |---|---|---|---|---|
    | t1a | +4% max HP | +4% max HP | +4% max HP | +4% max HP |
    | t1b | +10 max stamina | +15 max mana | +10 max stamina | +2 Strength |
    | t4a | +2 Strength | +2 Intelligence | +2 Agility | +2 Agility |
    | t4b | +10% stamina regen | +10% mana regen | +10% stamina regen | +4% max HP |

    The mercenary's parry charges have no max to raise and no regen, so its `t1b` and `t4b` are
    +2 Strength and +4% max HP *(charter default for `t1b`; `t4b` is v1 — reason: same gap, same
    fix)*. Its main stat in `t4a` is Agility (its growth stat; the cut scales on both).
29. **Kickers** (3 ranks: R1 and R2 add the stat, R3 adds it again **plus** the kicker rule). All
    numbers are placeholders *(charter default)*. A *kill* is FS-77AB6's kill record with this
    delver as the killer. A *refund* is a gain of the class resource, capped at its max. A *forced
    crit* is that one hit rolled at 100% crit chance.

    | Node | Name | Per rank | R3 kicker |
    |---|---|---|---|
    | warrior.t2a | Heavy Hand | +6% slash damage | a slash that hits 2 or more monsters refunds 5 stamina |
    | warrior.t2b | Thick Skin | +4% max HP | while below half max HP, damage taken is 10% less |
    | warrior.t5a | Long Wind | +10% stamina regen | a kill refunds 15 stamina |
    | warrior.t5b | Bull Rush | dash costs 3 less stamina | the warrior's first hit after a dash ends is a forced crit, if it lands within 3 s |
    | mage.t2a | Kindling | +6% fireball damage | a fireball crit refunds 5 mana |
    | mage.t2b | Deep Well | +15 max mana | +25% mana regen |
    | mage.t5a | Wide Volley | triple fireball costs 2 less mana | the volley throws 5 fireballs, not 3 |
    | mage.t5b | Searing | +8% fireball flight speed | fireballs pierce one more monster |
    | archer.t2a | Quick Draw | +4% attack speed | every 4th arrow pierces one more monster |
    | archer.t2b | Fleet Foot | +3% move speed | **Sidestep:** 10% of monster strikes on the archer miss *(integrator correction 2026-11-21 — reason: moving while shooting will not be allowed (Kranti); replaces "the archer's attacks start no attack slow")* |
    | archer.t5a | Eagle Eye | +3 crit points | every Shadow Shot is a forced crit |
    | archer.t5b | Hunter's Breath | +10% stamina regen | a kill refunds Shadow Shot's cost |
    | mercenary.t2a | Keen Edge | +6% cut damage | a cut on a monster in its wind-up is a forced crit |
    | mercenary.t2b | Practiced Guard | +0.02 s parry window | a strike parried in the first half of the window grants 2 parry charges |
    | mercenary.t5a | Bloodied Riposte | +8% riposte damage | a riposte that hits heals 5% of max HP, once per riposte |
    | mercenary.t5b | Steady Hand | cut cooldown 4% shorter | a cut that kills grants 1 parry charge |

    - "+x% <attack> damage" multiplies that attack's coefficient. "Fireball" is the left-click
      fireball for Kindling and both fireball kinds (left-click and the triple volley) for Searing.
    - Wide Volley's extra two fireballs widen the spread symmetrically, one more step either side.
    - Searing's and Quick Draw's pierce add to a worn Lantern's (FS-4R9M9 R35).
    - Quick Draw counts the archer's arrows fired in the current world; every 4th pierces.
    - Eagle Eye's R3 reads every fired Shadow Shot as fully drawn: the server holds no hold time
      (ADR-0030, FS-JTNPR R4), and a release fires only once the draw is ready (FS-JTNPR R13).
    - Hunter's Breath refunds the Shadow Shot cost the attack table holds (90 today), so a retune
      follows.
    - The parry cap (3) and the parry window's "first half" are read after Practiced Guard's bonus.
    - Sidestep *(integrator correction 2026-11-21 — reason: moving while shooting will not be
      allowed (Kranti))*: each monster strike (melee or shot) that would land on the archer rolls
      once; on a miss it is negated like a parry (no damage, no crit roll, nothing for an on-hit
      effect to reflect) but grants no parry charge and opens no stance. The archer's attacks keep
      the FS-JS7C8 attack slow.
30. **The tier-3 node's effect is "grants the class tree ability"**, owned by FS-04EEA *(charter
    default)*. This FS owns its gate, its single rank and its place in tier 4's gate. Until FS-04EEA
    ships, holding the node grants nothing.
31. **The tier-6 nodes' effects are FS-E1ZDG's** *(charter default)*: this FS owns their gate (18
    spent), their single rank and the one-of-two rule (R9). Until FS-E1ZDG ships, holding one grants
    nothing. `t6a` is the first row of FS-E1ZDG's table for the class and `t6b` the second
    (warrior Guardian / Berserker, mage Spellwarden / Pyromancer, archer Hunter / Shadow Ranger,
    mercenary Duelist / Sellsword). The package names, per class, its ability node and its two
    specialization nodes, so the sibling features read them rather than hard-coding slots.
    **The seated body carries its held ranks**, readable by the systems, so FS-04EEA's gate (the
    tier-3 node held) and FS-E1ZDG's specialization read the body, not the record.

### G. The tree overlay (game-client)

> *(integrator correction 2026-11-21 — reason: ADR-0084–0086 (UI scene) landed upstream)*: every piece of this section lives in the **UI scene** (`UIScene`, ADR-0084), never in a
> world scene. ADR-0086 places them: the overlay, the corner icon and its marker are fixed to the
> screen and shared by every world (rules 1.1, 1.2); the Passives group is part of the gear
> overlay, already there. No world scene (`HubScene`, `FieldScene`, `BarrowspireScene`) changes for
> this section, and no new request crosses the UI bridge.

32. **The tree opens with P** *(charter default reworded — reason: T is taken by the party panel in
    every world, FS-3EBCA; P is free in the HUB, fields and runs)* and with a **tree icon in the corner
    row** beside FS-3EBCA's icons, in every world. A second press closes it. *(integrator correction 2026-11-21 — reason: ADR-0084–0086 (UI scene) landed upstream)*: P is bound by the UI
    scene alone, a `keydown-P` handler on its keyboard (uncaptured, so it still types in DOM fields),
    as the party panel's T is; no world scene binds it (ADR-0084 Decision 4). It takes no key while
    the player is typing in chat (`ui.typing`). The tree icon is one more entry in the UI scene's
    corner row (`UiCornerRow`), its press toggling the UI scene's tree slot inside the scene's `act`,
    like Party.
33. **A marker on the tree icon while points are unspent** (`passive_points > 0`): a small ember
    point in the corner of the icon, drawn through the ADR-0080 renderer, no numeral. None at 0.
    *(integrator correction 2026-11-21 — reason: ADR-0084–0086 (UI scene) landed upstream)*: the row is built once per world, so the marker is set on the standing row as the points
    change, without rebuilding it.
34. **A canvas overlay in the gear and stats overlay family** (FS-HRH2J): the shared panel frame and
    title, on the game palette (ADR-0025, tokens only, ADR-0013). *(integrator correction 2026-11-21 — reason: ADR-0084–0086 (UI scene) landed upstream)*: it stands in the UI scene's
    window band (ADR-0086 Decision 4), above the gear overlay and below the party panel (between 1103
    and 1110), with an interactive ground over its rect at its own depth (`uiGround`), so a press or
    hover on it never reaches the world or the party frames under it. Its tooltips stand in the item
    tips' band (2200).
35. **It lays the tree out by tier**, top to bottom, tier 1 at the top: each tier's gate stated
    beside it ("4 spent", "needs <ability name>", …), each node an icon with its rank as `r / max`,
    the two tier-6 nodes joined by an "or". A header shows the character's class and the unspent
    points. Each node reads as one of: **held at max**, **held, more to take**, **available** (the
    rule would allow its next rank), **locked** (gate not met), **closed** (the other tier-6 node is
    held).
36. **Windows** *(v1)*: opening the tree closes Inventory and Character; opening either closes the
    tree; the party panel opens over it; opening the menu closes it (FS-3EBCA R17); Esc closes it in
    the order letter → menu → party → tree → gear. *(integrator correction 2026-11-21 — reason: ADR-0084–0086 (UI scene) landed upstream)*: the tree is refused under the gear overlay's
    refusals (the UI scene's menu slot filled, or the world's `blockers().gear`), and the run's end
    clears it with the gear (`endPopped`). Its open state is reported as a part of the UI's state
    (`reportUi({ tree })`): the bridge's `gearOpened` counts it, so every world ends an aim as the
    tree opens with no world change, and the interface sounds' window rule takes it as one more
    window, playing the character panel's open and close sounds *(v1 — reason: no new sound effect;
    FS-WDM0X owns the set)*.
37. **Every node has a hover tooltip**, before it is picked *(decided)*: its name, its kind, its
    rank (`r / max`), the effect of each rank with the ranks held marked, the R3 kicker labelled as
    the last rank's, and why it is locked when it is. A tier-3 node's tooltip names the ability and
    its key (3); a tier-6 node's names the title it grants and says the look changes. The copy for
    those three is a placeholder here; FS-04EEA and FS-E1ZDG own the words. The tooltip uses the
    gear overlay's tip ground and placement (`tipGround`, `itemTipRow`).
38. **Spending, in town only.** A click on an available node sends `spend_passive_point` for its next
    rank; there is no confirm, save on tier 6, which asks once in the panel ("Choose <name>?
    <other> is gone for good.") *(v1 — reason: tier 6 is the one spend that closes another node)*.
    While a spend is in flight its node takes no second click, until the state shows the rank, a
    refusal arrives, or 5 s pass. A refusal shows its reason in the panel. Outside town nodes do not
    take clicks and the footer says "Points are spent in town." *(integrator correction 2026-11-21 — reason: ADR-0084–0086 (UI scene) landed upstream)*: the spend is the tree's own
    command, sent **from the piece** through its own command module over the app's socket
    (ADR-0085 Decision 2, as `partyCommands(socketManager)`): composing it reads only the node and
    rank the piece already holds and the world type in the game store, never a world's fields. It
    is not a bridge request. The refusal is heard through the socket's `onError` for the action,
    registered as the party's are, as the UI scene mounts the tree, open or not: an
    error reply nobody claims reaches the session's global handler, which treats it as fatal.
39. **The client's presentation copy** (`game-client/src/data/passiveTree.ts`) is keyed by node id and
    holds only the name, the tooltip copy and the icon *(charter default)*; structure and numbers
    come from the golden (R6). Effect lines are written from the golden's per-rank values, so a
    retuned number shows without a copy edit.
40. **Icons, built in code** through the ADR-0080 renderer *(charter default)*: four filler icons
    shared by every class (health, reserve, attribute, regen; the mercenary's Strength and Agility
    use attribute, its max HP health), and seven per class (four kickers, the ability, two
    specializations), each with the line-glyph fallback the renderer needs. Fidelity bar and
    contact-sheet gate as the art rules say (build art, don't source). *(integrator correction 2026-11-21 — reason: ADR-0084–0086 (UI scene) landed upstream)*: the tier-3 node draws
    its class's tree-ability picture already built for the ability bar (`ABILITY_ICONS` in
    `abilityIcons.ts`: `earthbreaker`, `blink`, `arrow_rain`, `settle_the_debt`, picture and lines),
    so the tree adds 4 filler + 24 class pictures (six per class) and the corner icon: 29 new, 33 on
    the contact sheet with the four reused. New pictures take the same shape (`picture` and
    `lines`) and the renderer's shared inks (`BRONZE`, `GREYED`, `GREYED_ALPHA`) and `stroke()`.
41. Every state the tree reads (`passive_ranks`, `passive_points`, the class) comes from
    `current_player`; the overlay updates while open when they change. *(integrator correction 2026-11-21 — reason: ADR-0084–0086 (UI scene) landed upstream)*: it reaches the UI
    scene as the own-player state each world already hands the bridge every tick (the gear
    message `seen`, its `character`): `CharacterSource` gains `passive_ranks` and `passive_points`,
    and the UI scene hands that character to the tree slot as well as the gear. The world type is
    the game store's (`worldType`, from `world_entered`).
42. **A class the client does not know**, or a node id the copy lacks, draws the node with the
    fallback glyph and its id as its name, never a crash.
43. The sixth corner icon moves the XP bar's clearance with the row (`cornerRowLeft`, FS-77DVN).
44. **The character panel shows the tree's contributions**: a "Passives" group beside the gear's,
    one line per summed bonus from `passive_ranks` and the golden's values (e.g. "+8% max HP",
    "+2 Strength"), each R3 kicker held named on its own line. Health and resource maxima already
    come from the server, so a spend in town shows in them at once (R27). *(integrator correction 2026-11-21 — reason: ADR-0084–0086 (UI scene) landed upstream)*: the character
    panel is the UI scene's gear overlay (FS-TQZ5J § Change: Phase 3); the group reads the same
    `seen` character as R41.

## User Stories

1. As a player, I want a passive point each time I level up, so that leveling gives me a choice as
   well as stats.
2. As a player, I want two points at level 20, so that the cap pays off with my specialization and
   one last rank.
3. As a player, I want to save points, so that I can wait until I know what I want.
4. As a player, I want to open my tree with P or the corner icon in any world, so that I can plan in
   a run as well as in town.
5. As a player, I want a marker on the tree icon while I have points to spend, so that I don't
   forget them.
6. As a player, I want to see every tier and what opens it, so that I can plan my path to the ability
   and the specialization.
7. As a player, I want each node's tooltip to show every rank and the last rank's kicker before I
   pick it, so that I know what a point buys.
8. As a player, I want the last rank of a kicker to be the best one, so that it is worth finishing a
   node.
9. As a player, I want to spend a point with one click in town, so that spending is quick.
10. As a player, I want the tier-6 pick to ask me once, so that I don't lose a specialization to a
    misclick.
11. As a player, I want a spend refused with a reason I can act on, so that I know what to do next.
12. As a player in a run, I want to see that points spend in town only, so that I'm not left
    clicking a dead node.
13. As a player, I want a point spent in town to show on my character panel at once, so that I see
    what I bought.
14. As a player, I want my spends to apply in my next field or run, so that the tree matters in
    combat.
15. As a player, I want my tree to follow my character to any browser and pod, so that progress is
    never lost.
16. As a player, I want the tree ability at level 10 if I spend as I earn, so that the middle of the
    climb has a milestone.
17. As a player, I want to choose one of two specializations knowing my kickers, so that my
    character is mine.
18. As a player, I want not to be able to take everything, so that two characters of one class can
    differ.
19. As a warrior, I want kickers about slashing crowds, toughness, stamina and the dash, so that the
    tree deepens how the warrior already plays.
20. As a mage, I want kickers about fireball crits, mana, the volley and pierce, so that my build
    changes how I cast.
21. As an archer, I want kickers about attack speed, moving, crits and Shadow Shot, so that I can
    build around crit or around Shadow Shot.
22. As a mercenary, I want kickers about wind-up punishes, parries and ripostes, so that the parry
    rhythm gets richer.
23. As a mercenary, I want my tree not to offer max charges or charge regen that do nothing, so that
    no point is wasted.
24. As a player with a slow connection, I want a retried spend never to take a second point, so that
    a lag spike costs me nothing.
25. As a player who just levelled in a run, I want to spend the new point when I'm back in town, so
    that a run's level-up pays off at once.
26. As a player, I want the tree drawn in the game's own style, with a picture per class node, so
    that it feels part of the world.
27. As a developer, I want one definition of the tree shared by both services, so that the rule that
    allows a spend is the rule that saves it.
28. As a developer, I want the client's tree held to the server's by a golden, so that a node added
    or retuned on one side fails a test until both agree.
29. As a developer, I want node ids to be slots, never names, so that renaming a kicker never
    strands a saved rank.
30. As an operator, I want each spend to be one small idempotent write, so that a character's whole
    life costs about 20 writes.

## Acceptance Criteria

Points and rules (common)
- [ ] `earned(1) = 0`, `earned(2) = 1`, `earned(10) = 9`, `earned(19) = 18`, `earned(20) = 20`.
- [ ] Every class's tree matches R2's table: 11 nodes, max ranks 2/2/3/3/1/2/2/3/3/1/1, the gates as
      listed; a test pins every row.
- [ ] The spend rule refuses, each with its own code: another class's node; an unknown id; rank 2
      with rank 0 held; rank 3 of a 2-rank filler; a tier-2 node with 3 spent above; a tier-4 node
      without `t3`; a tier-5 node with 12 spent above; a tier-6 node with 17 spent above; `t6b` with
      `t6a` held; any node at 0 unspent. It allows each of those one step later.
- [ ] A target rank already held is reported as a no-op, not a refusal.
- [ ] The golden test fails when the definition changes and the golden does not; `-update` rewrites
      it.

Persistence (character-service)
- [ ] `SpendPassivePoint` writes one rank; a repeat of the same call answers OK, `applied = false`,
      and writes nothing.
- [ ] Two concurrent spends that together exceed the unspent points: one lands, the other is refused
      with no points.
- [ ] A spend for another member's, a deleted or an unknown character is NotFound; nothing written.
- [ ] A refused spend writes nothing and carries the rule's code (FailedPrecondition + ErrorInfo).
- [ ] `GetCharacter` and `ListCharacters` return the held ranks; a character with none returns none.
- [ ] The gateway's character responses and `openapi.yaml` are unchanged.

Spend over the socket (game-service)
- [ ] In the HUB world with a point to spend, `spend_passive_point {node_id, rank}` persists the rank
      and the next `current_player` carries it, with `passive_points` one lower.
- [ ] In a field or a run the spend is refused "Points are spent in town." and character-service is
      not called.
- [ ] While queued, refused "Leave the queue to spend points."; not called.
- [ ] A rule refusal answers in its words and does not call character-service.
- [ ] A repeat of a spend already applied sends nothing and calls nothing.
- [ ] character-service unreachable or timing out: refused "Could not save the point. Try again.",
      character in play unchanged.
- [ ] The spend runs off the message hub's loop: a slow character-service does not delay another
      connection's messages (test with a blocking fake).
- [ ] After a run that raised the level, a spend that character-service refuses with no points (its
      grant not yet consumed) answers "Your new level is still being recorded. Try again in a
      moment."
- [ ] Entering the HUB loads the character's ranks into the character in play; a handoff seat and a
      same-pod switch into a run carry them.

Wire
- [ ] `current_player` carries `passive_ranks` and `passive_points` in the HUB world, a field and a
      run; `other_players` carries neither.
- [ ] A level-up in a run raises `passive_points` in the same tick's state.

Effects (game-service)
- [ ] Seated with `t1a` at 2, a warrior's max HP is own max HP × 1.08 (rounded), gear on top.
- [ ] Each filler in R28 changes exactly its stat for each class, per rank.
- [ ] Attack speed and move speed from the tree plus gear never exceed the gear caps.
- [ ] A spend in town of `t1a` raises the HUB body's max and current HP by the same amount at once.
- [ ] A spend in town does not change a body in a field or run; the next seating there has it.
- [ ] Each kicker's per-rank stat applies at R1 and R2, and its R3 rule only at R3, one test per
      kicker row of R29.
- [ ] A refund never takes the resource above its max; Practiced Guard's 2 charges never pass the
      cap.
- [ ] Fleet Foot at R3 (Sidestep): with the roll forced to miss, a monster strike on the archer deals
      no damage, rolls no crit and leaves the class resource and parry state unchanged; forced to
      land, it resolves as today; at R2 no strike is ever negated; the archer's casts still start
      the attack slow *(integrator correction 2026-11-21 — reason: moving while shooting will not be
      allowed (Kranti))*.
- [ ] Holding `t3`, `t6a` or `t6b` changes no stat in this FS.

Client
- [ ] P and the tree corner icon open and close the overlay in the HUB, a field and a run; the icon
      names itself "Tree (P)" under the pointer.
- [ ] The marker shows at `passive_points > 0` and not at 0.
- [ ] Every node of the player's class is drawn in its tier with `r / max` and one of the five
      states of R35.
- [ ] Hovering any node shows its tooltip with every rank's effect, the R3 kicker and, when locked,
      why.
- [ ] In town a click on an available node sends one `spend_passive_point` for its next rank; a
      second click before the state answers sends nothing.
- [ ] A tier-6 click asks once; "no" sends nothing.
- [ ] A refusal's reason shows in the panel.
- [ ] Outside town no node takes a click and the footer says "Points are spent in town."
- [ ] The client test fails when the golden has a node id the presentation copy lacks, or the reverse.
- [ ] Inventory, Character, party panel, menu and Esc follow R36.
- [ ] The character panel's "Passives" group lists the summed bonuses and the R3 kickers held.
- [ ] Every node icon and the corner icon are drawn through `Knockout` with a line-glyph fallback;
      a contact sheet of all 33 pictures (29 new, the four tree-ability pictures reused from
      `ABILITY_ICONS`) is approved before the icon slices close. *(integrator correction 2026-11-21 — reason: ADR-0084–0086 (UI scene) landed upstream)*
- [ ] The overlay, the corner icon and the marker are the UI scene's: no world scene binds P or
      draws them; a press on the overlay never reaches the world or a party frame under it; the
      spend goes from the tree's command module, not through a bridge request. *(integrator correction 2026-11-21 — reason: ADR-0084–0086 (UI scene) landed upstream)*
- [ ] The XP bar keeps clear of the six-icon corner row.

## Edge States

- **No points to spend:** every node that is not held at max reads locked or available-but-greyed;
  clicking sends nothing; header reads "0 points".
- **Level 1:** the tree shows, every tier-1 node greyed with "Reach level 2 for your first point."
- **Points earned in a run:** `passive_points` rises in the run; the nodes take no click there; the
  marker shows; the point spends once back in town.
- **Not in town:** "Points are spent in town." (server refusal and client footer alike).
- **Queued for a run:** "Leave the queue to spend points."
- **Tier locked:** "Spend N more points above to open this tier." / tier 4: "Take <ability name>
  first."
- **Max rank:** "Already at its highest rank."
- **Out of order** (a target more than one above the held rank, a modded or stale client): "Take the
  ranks one at a time."
- **Unknown node or another class's node:** "Unknown node."
- **No points:** "No points to spend."
- **The other specialization held:** "You chose <name>." (the closed node's tooltip says the same).
- **character-service down or slow:** "Could not save the point. Try again." Nothing changes; the
  client's retry is the same target rank and is safe.
- **Level not yet recorded** (the run's grant still in flight, FS-BDA7X R25): "Your new level is
  still being recorded. Try again in a moment."
- **Duplicate or retried spend:** a no-op; nothing sent, nothing written, no second point.
- **Two tabs spending at once:** character-service's row lock serialises them; the record merges by
  higher rank; at most one takes a given rank.
- **Disconnect mid-spend:** the write either landed or not; the next entry reads the truth from
  character-service.
- **Character deleted mid-session:** the spend is NotFound and refused "Could not save the point.
  Try again."; the entry path handles the rest as today.
- **Character switch:** the new character's ranks come with its read; nothing carries over.
- **Sidestep and a parry-like negation:** a strike Sidestep negates is gone; nothing else (an
  on-hit effect, a teammate's parry) sees it. The roll is per strike, so a burst of strikes rolls
  each one *(integrator correction 2026-11-21 — reason: moving while shooting will not be allowed
  (Kranti))*.
- **A level-up mid-run** does not recompute a percent-of-max-HP bonus until the next seating (R26).
- **A Sellsword holding Bloodied Riposte** (FS-E1ZDG turns the riposte off) keeps a node that does
  nothing; accepted (decided), the spec pick comes last.
- **A shipped node retuned:** saved ranks keep their meaning by slot; the golden and the client move
  together (R5, R6).
- **Unknown class or node id on the client:** drawn with the fallback glyph and the id (R42).
- **Renderer fallback:** a picture that cannot draw shows its line glyph (ADR-0080).

## API surface

No HTTP endpoint changes (the gateway's character responses keep their shape). Two RPC-level
surfaces change; shapes only, meanings in §Requirements.

| Op | Surface | Request | Response | Errors |
|---|---|---|---|---|
| spend-passive-point | gRPC `CharacterService.SpendPassivePoint` (new) | `member_id`, `character_id`, `node_id` (string), `rank` (int32, target) | `applied` (bool), `passive_ranks` (repeated `PassiveRank`) | `NOT_FOUND` · NotFound (character); `VALIDATION_FAILED` · InvalidArgument (malformed ids, rank < 1); `PASSIVE_UNKNOWN_NODE`, `PASSIVE_RANK_OUT_OF_ORDER`, `PASSIVE_MAX_RANK`, `PASSIVE_TIER_LOCKED`, `PASSIVE_NO_POINTS`, `PASSIVE_SPECIALIZATION_TAKEN` · FailedPrecondition (errcode.Refusal); Unavailable (database) |
| character read | gRPC `Character` message (additive) | — | gains `passive_ranks` (repeated `PassiveRank { node_id, rank }`) on Get/List/Create | unchanged |
| spend | WS inbound `spend_passive_point` (new) | `{ node_id: string, rank: int }` | none on success (next state); refusal message `{action, reason}` | the words of §Edge States |
| own state | WS `current_player` (additive) | — | `passive_ranks: {[node_id]: rank}`, `passive_points: int` | — |

The six refusal codes are added to `common/errcode` (adding a code is non-breaking). The `.proto`
is edited and regenerated with `make gen`, never hand-edited.

## Out of Scope

- **Respec, refunds and a reset tool** *(charter default)*. Node ids are permanent (R5).
- The tier-3 ability itself (FS-04EEA) and the tier-6 specializations, titles and looks (FS-E1ZDG,
  FS-1J1CB).
- The ability bar and key 3 (FS-Q18Q3).
- Showing ranks or unspent points on the character list, the gateway, or other players.
- Tooltip comparisons between nodes, a build planner, or previewing a full path.
- Manual attribute points (FS-BDA7X deferred them).
- Balancing: every number here is a placeholder tuned later under `Tunes FS-8RZ51`.
- Re-applying a spend to a body already in a field or a run (R24).
- Rebindable keys.

## Change: Tree v2: a traversal graph with locked sides
Status: work-order
Date: 2026-11-22

> Charter approved by Kranti, 2026-11-22. Every decision below is a *charter default*, with its
> reason where the charter or this promotion gave one; the charter's own words are quoted where it
> settled the point. Kranti's ask, in his words: the tier-6 nodes don't say what they do ("your look
> changes" isn't the point, it's a note); the icons should be whiter and higher contrast, and a lit
> node should light the whole plate; there are too many points: "single point of basic passives
> that give everyone the same amount... 1 point here, 1 point there, with the tree side you didn't
> choose [unreachable]... We want some that you can't reach at all... Add some links in between
> where if you choose that side, you can't get the other side, and that it checks out." The
> specialization tree will grow, so this is built for extension.
>
> **What this changes in the work order above:** R2 (the six-tier shape), R5 (one refund path, V20),
> R9 (the spend rule), R28 (fillers retired), R31's gate ("18 spent" and the one-of-two rule), R35
> (the layout and the five states), R37 (the tier-3 and tier-6 words), R40 (the filler pictures, the
> picture count, the ink), R44 (how the Passives group sums), and the "Points and rules", "Effects"
> and "Client" acceptance rows that name tiers, fillers or the 11-node shape. **Unchanged:** R1, R3,
> R4, R6–R8, R10–R27, R29, R30's effect, R32–R34, R36, R38 (save the ask, V27), R39, R41–R43, the
> API surface's RPC and socket shapes, and every kicker, ability and specialization rule.
>
> **Lanes:** every slice is agent-authored; the server slices are named in the charter, so this is
> not server work taken on by inference. **Vocabulary** folded into `game-service/CONTEXT.md` by
> `domain-model` (2026-11-22): *traversal node*, *link*, *reachable*, *exclusive group*, *side*,
> *locked side*; *tree tier*, *tier gate* and *filler node* retired.

### Summary

The tree stops being six tiers of gated rows and becomes a **graph**: a node can be ranked once any
node it links from is held. Most nodes are now one-rank **traversal** nodes (Vitality, Might, Haste,
Fleetness), the same for every class, which carry a character from the root to the kickers, the
ability and the specialization. The upper and lower halves each split into two **sides**, and
taking any node on one side **locks** the other side for good, as the specialization pair already
did. The cheapest path to a specialization costs 10 of the 20 points, so a character can never fill
even the sides it chose, and the sides it didn't choose are out of reach.

The overlay draws the graph: its links, node sizes by kind, a locked side under a lock mark. Every
node now says what it does, the specialization in plain words with its numbers. The pictures are
drawn in near-white ink, and a lit node lights its whole plate. Existing spends are void: one
migration clears every character's ranks, a one-time full refund (alpha, very few players).

### Requirements

Numbered 1–30 below and cited as **V1–V30**, apart from the work order's R1–R44.

#### §V-A. The graph (game-server/common/passivetree)

1. **The node, as the package and the golden carry it** *(charter default — reason: the gates
   become links, so tier and gate leave the node)*: `id`, `class`, `slot`, `kind`, `maxRank`,
   `requires` (node ids, **any of**, empty for the root), `minLevel` (0 when none), `exclusive`
   (`{group, side}`, absent when the node is on no side), `perRank`, `kicker`. `tier` and `gate`
   are gone from the node and the golden. The golden also gains a top-level `primaryAttributes`
   (V14). Golden node order is the definition's: trunk, upper side a, upper side b, middle, lower
   side a, lower side b, end, the specializations.
2. **The shape, the same for every class** *(charter default)*. Slots, kinds, ranks, links, gates
   and sides:

   | Slot | Kind | Max rank | Requires (any of) | Min level | Exclusive | Per rank |
   |---|---|---|---|---|---|---|
   | `r1` | traversal | 1 | (root) | | | Vitality |
   | `r2` | traversal | 1 | r1 | | | Might |
   | `ua1` | traversal | 1 | r2 | | upper:a | Haste |
   | `t2a` | kicker | 3 | ua1 | | upper:a | unchanged (R29) |
   | `ua2` | traversal | 1 | t2a | | upper:a | Vitality |
   | `ua3` | traversal | 1 | ua2 | | upper:a | Might |
   | `ua4` | traversal | 1 | ua3 | | upper:a | Haste |
   | `ub1` | traversal | 1 | r2 | | upper:b | Fleetness |
   | `t2b` | kicker | 3 | ub1 | | upper:b | unchanged (R29) |
   | `ub2` | traversal | 1 | t2b | | upper:b | Vitality |
   | `ub3` | traversal | 1 | ub2 | | upper:b | Might |
   | `ub4` | traversal | 1 | ub3 | | upper:b | Fleetness |
   | `m1` | traversal | 1 | ua1, ub1 | | | Vitality |
   | `m2` | traversal | 1 | m1 | | | Might |
   | `t3` | ability | 1 | m2 | 10 | | none (R30) |
   | `m3` | traversal | 1 | t3 | | | Vitality |
   | `la1` | traversal | 1 | m3 | | lower:a | Haste |
   | `t5a` | kicker | 3 | la1 | | lower:a | unchanged (R29) |
   | `la2` | traversal | 1 | t5a | | lower:a | Vitality |
   | `la3` | traversal | 1 | la2 | | lower:a | Might |
   | `la4` | traversal | 1 | la3 | | lower:a | Haste |
   | `lb1` | traversal | 1 | m3 | | lower:b | Fleetness |
   | `t5b` | kicker | 3 | lb1 | | lower:b | unchanged (R29) |
   | `lb2` | traversal | 1 | t5b | | lower:b | Vitality |
   | `lb3` | traversal | 1 | lb2 | | lower:b | Might |
   | `la5` | traversal | 1 | la4 | | lower:a | Vitality |
   | `lb4` | traversal | 1 | lb3 | | lower:b | Fleetness |
   | `m4` | traversal | 1 | la1, lb1 | | | Vitality |
   | `lb5` | traversal | 1 | lb4 | | lower:b | Vitality |
   | `t6a` | specialization | 1 | m4 | 20 | spec:a | none (R31) |
   | `t6b` | specialization | 1 | m4 | 20 | spec:b | none (R31) |

   31 nodes and 39 ranks per class. *(charter default (coordinator), 2026-11-22 — reason: removes the level-19 trap)*: there is no `m5`; the specializations require `m4`
   directly, and each lower side ends in a fifth single node (`la5`, `lb5`, Vitality). `m1` and `m4` link from either side's first node, so a kicker
   is never required. Requires are written as full ids (`warrior.r1`).
3. **Ids stay permanent** (R5). The kicker, ability and specialization ids (`t2a`, `t2b`, `t3`,
   `t5a`, `t5b`, `t6a`, `t6b`) keep their ids, rules and per-rank stats. The fillers `t1a`, `t1b`,
   `t4a` and `t4b` are **retired**: no class defines them, and those slots are never used again.
   Kind `filler` goes with them. This change's one-time refund (V20) is the refund path R5 asks
   for. It is used once, here.
4. **Points earned are unchanged** (R4): 1 per level-up from 2 to 19, 2 at level 20, 20 in all. No
   respec.
5. **The spend rule** (replaces R9; still one function, `CheckSpend`). A spend of node N to target
   rank r for a character of class C, level L, holding H, answers in this order:
   - N not one of C's nodes: **unknown node**;
   - r ≤ H[N]: **already held**, a no-op success (R10, unchanged);
   - r ≠ H[N] + 1: **out of order**; r > N's max rank: **max rank**;
   - N has an `exclusive {group, side}` and any node of **another side of that group** is held at
     rank ≥ 1: **side taken** (`PASSIVE_SIDE_TAKEN`);
   - N has requires and none of them is held at rank ≥ 1, or L < N's `minLevel`: **not reachable**
     (`PASSIVE_TIER_LOCKED`, the same code, V7);
   - unspent(L, H) < 1: **no points**;
   - otherwise **allowed**.

   *(charter default — reason for the order: a locked side is for good, so it is the more useful
   answer than "not connected", which it usually also is.)* The per-tier "points spent above"
   gates are gone.
6. **Locked sides.** A side is *taken* when any of its nodes is held at rank ≥ 1. Taking one side
   of a group locks every node of every other side of it, permanently. Groups and sides are data:
   a group may have any number of sides, and a node on no side belongs to no group *(charter
   default — reason: future specialization sub-trees, e.g. three sides under one spec)*. Each class
   has `upper` (a/b), `lower` (a/b) and `spec` (a/b). The specialization pair is the `spec` group,
   so `otherSpecializationHeld` goes. `SpecializationOf` still reads `t6a`/`t6b` (FS-E1ZDG §B R7).
7. **Refusal codes.** `PASSIVE_SIDE_TAKEN` is added to `common/errcode` and registered as a
   refusal. `PASSIVE_TIER_LOCKED` now means "not reachable yet": not linked, or the level is too
   low. The six existing codes stay registered (removing one would break a reader).
   `PASSIVE_SPECIALIZATION_TAKEN` is no longer answered by the rule, because the spec pair refuses
   with `PASSIVE_SIDE_TAKEN`. Its constant stays.
8. **Unspent counts only nodes the definition knows**, each at most its max rank. A retired or
   otherwise unknown id costs nothing *(charter default — reason: R42's "unknown ids are ignored",
   applied to the points as well; a stray row never reads as points short)*.
9. **The package names what the sides need.** Per class: `AbilityNode` and `SpecializationNodes`
   (unchanged), the primary attributes (V14), and a read of which side of a group is taken, if any,
   so game-service's words (V18) never restate the rule.
10. **The math, pinned by a test per class** *(charter default — the charter: "must be stated and
    pinned by a test")*:
    - the cheapest path to either specialization is **10** points (r1, r2, ua1 or ub1, m1, m2, t3,
      m3, la1 or lb1, m4, t6), leaving **10** of 20 *(charter default (coordinator), 2026-11-22 — reason: removes the level-19 trap)*;
    - the chosen sides hold **13** more ranks (upper: a kicker at 3 and three singles; lower: a
      kicker at 3 and four singles), more than 10, so at least 3 always stay unfilled;
    - the unchosen sides (**15** ranks) and the other specialization can never be taken;
    - **no trap** *(charter default (coordinator), 2026-11-22 — reason: removes the level-19 trap)*: everything above the lower fork holds at most **13** ranks (r1, r2, one
      upper side's 7, m1, m2, t3, m3), so any character with 18 spent holds `la1` or `lb1`, and at
      level 20 its 2 new points always reach `m4` and a specialization;
    - the ability's cheapest path is **6** points (reachable by level 7), but it waits for level 10.

    The test computes these from the definition (a cheapest-path walk over `requires`), never from
    constants. A shape change that breaks one fails it.
11. **Built for extension.** The rule, the math walk and the client layout read only `requires`,
    `minLevel` and `exclusive`, never a slot name. A fixture tree with nodes past a specialization
    and a three-sided group is ruled on and laid out with no code change (V-E's test).
12. **The golden is rewritten** with `-update` (R6). The client test still fails when either side
    has an id the other lacks.

#### §V-B. Traversal nodes

13. **Kind `traversal`**: 1 rank, the same four in every class, named in the client copy: Vitality,
    Might, Haste, Fleetness *(charter default)*.
14. **Their values** *(charter default; all placeholders, tuned later under `Tunes FS-8RZ51`)*:

    | Node | Per rank (stat, amount, unit) | Reads |
    |---|---|---|
    | Vitality | `max_hp`, 5, flat | +5 max HP |
    | Might | `primary_attribute`, 2, flat | +2 to the class's attribute |
    | Haste | `attack_speed`, 2, percent | +2% attack speed |
    | Fleetness | `move_speed`, 2, percent | +2% move speed |

    - **Vitality's 5:** about 4% of the median class base max HP. game-service's class config has
      warrior 150, mage 100, archer 100, mercenary 130, so the median is 115, 4% of that is 4.6,
      and the whole number is **5**.
    - **`primary_attribute`** is a new stat. The package names each class's primary attributes:
      warrior `[strength]`, mage `[intelligence]`, archer `[agility]`, mercenary
      `[strength, agility]`. Each one named gets the full amount, so a mercenary's Might is +2
      Strength **and** +2 Agility, because the cut scales on their average. The golden carries
      the table as `primaryAttributes`.
    - Haste and Fleetness sum with gear inside gear's caps (R25).
15. **Placement** is V2's table: the same in every class.

#### §V-C. Effects (game-service)

16. **`sumPassives` reads `max_hp`'s unit.** Percent is of own max HP at seating (R26; Thick Skin
    keeps it). Flat adds whole points (Vitality). Both sum into the one max HP bonus.
    `primary_attribute` adds its amount to each attribute the class names. A spend in town raises
    the HUB body's max and current HP together (R27, unchanged).
17. **The retired fillers' references go.** Stats no node names any more lose their constant and
    their `sumPassives` row: `max_stamina`, `mana_regen`, and the bare `strength`, `intelligence`
    and `agility` rows, now reached only through `primary_attribute`. Dead code is deleted, never
    kept (docs/specs/README.md *Removal*). Tests that seated or spent `t1a`, `t1b`, `t4a` or `t4b`
    move to live ids.
18. **The refusal words** (game-service, §Edge States):
    - not reachable, not linked: "Not reachable yet: take a node linked to it first.";
    - not reachable, level too low: "Not reachable yet: reach level N.";
    - side taken in the `spec` group: "You chose <specialization name>." (the words used today);
    - side taken in any other group: "Locked: you chose the other side."

    game-service holds no kicker names (they are the client's), so its words name only the spec.
    The tooltip names the kicker (V25). A `PASSIVE_TIER_LOCKED` from character-service that
    game-service's own check passed reads as a level still being recorded, the same as
    `PASSIVE_NO_POINTS` does today (R21), because level is the only input the two can disagree on.
    A `PASSIVE_SIDE_TAKEN` from character-service (a race, see §Edge States) answers in the
    side-taken words.
19. **The gRPC client maps `PASSIVE_SIDE_TAKEN`** to the rule's refusal, as it maps the six today.

#### §V-D. Persistence (character-service)

20. **Existing spends are void.** One migration, `000005`, clears `passive_ranks`
    (`DELETE FROM passive_ranks`). It runs once and is a **one-time full refund** of every
    character's points, the tier-3 ability and the specialization included. Every character reads
    back `earned(level)` unspent and no specialization. The down migration is a no-op: the refund
    cannot be undone. *(charter default — reason: alpha, a very small player base; mapping old
    ranks onto the new shape would invent choices the player never made.)* It rolls out with a
    redeploy of game-service, so no seated body keeps its old ranks. The table, its key and its
    rank check (1..3) are unchanged.
21. **Unknown ids are still ignored** everywhere: the rule (V8), `sumPassives` (it walks the
    class's nodes), the client (R42). A spend naming one is refused as an unknown node.
22. **No `.proto`, gateway or OpenAPI change.** `PassiveRank`, the character read and
    `SpendPassivePoint` keep their shape. Only the refusal set gains one code.

#### §V-E. The overlay draws a graph (game-client)

23. **The layout comes from the node data, not from per-class placement** (replaces R35's rows)
    *(charter default)*:
    - **Depth** runs left to right, the root at the left. A node's depth is 0 for the root, else 1
      more than the smallest depth among its requires. *(Reason: today's shape is 13 deep, which
      does not fit 720 px tall with rank labels; a 1280×720 screen has width to spare.)*
    - **Lane** is a node's `exclusive {group, side}`, or the trunk for a node on no side. The trunk
      is the middle row. Sides `a` stand above it, and `b` and later sides below it, alternating
      outward when a group has more than two.
    - **Rows.** A lane takes the free row on its side nearest the trunk across every depth it
      spans. Lanes are placed in order of their first depth, deepest first, so the end of the tree
      sits nearest the trunk. Ties go by group order in the definition, then side order.
    - **Today's shape** therefore lays out on 13 columns (depth 0–12) and 5 rows *(charter default (coordinator), 2026-11-22 — reason: removes the level-19 trap)*. The
      trunk is row 0. `spec:a` and `spec:b` take rows −1 and +1 at depth 9. `lower:a` and `lower:b`
      take −2 and +2 at depths 7–12. `upper:a` and `upper:b` take −1 and +1 at depths 2–6.
    - **Starting sizes:** columns 64 px apart, rows 72 px apart. Plates are 24 px and round for
      traversal, 32 px for a kicker, 40 px for the ability and a specialization. These are tuned
      at the browser check.
    - The panel is centred, as now, and fits a 1280×720 view and up, clear of the corner row. It
      keeps its title, its header with the class and the unspent points, and its footer.
24. **Links.** One link per `requires` edge: a straight line from plate edge to plate edge, under
    the plates. It is **lit** (bright brass) when both ends are held, faint otherwise, and dimmed
    with the node when its far end is locked. No link passes through a plate other than its two
    ends (tested on today's shape).
25. **Node states** (replace R35's five):
    - **max** and **held**: as before;
    - **available**: reachable, its side not taken;
    - **closed**: not reachable yet, because none of its requires is held or the level is too low.
      Greyed, no lock mark. Its tooltip says what it needs;
    - **locked**: another side of its group is taken. Dimmed, with a small **lock mark** on the
      plate. This is for good. Its tooltip reads "Locked: you chose <name>.", where the name is the
      held side's headline node: its kicker, else its specialization, else "the other side" for a
      side with neither (a future sub-tree).

    The words "closed" and "locked" swap meaning against R35: "locked" is now only the permanent
    case.
26. **Tooltips** (replace R37's tier-3 and tier-6 words; copy stays in
    `game-client/src/data/passiveTree.ts`, keyed by id) *(charter default)*:
    - **every node:** its name, its kind (Passive, Kicker, Ability, Specialization), `Rank r / max`,
      then the lines below, then why it cannot be taken, if it cannot. No tier line;
    - **traversal:** one line, "<Name>: <effect>", e.g. "Vitality: +5 max HP", "Might: +2
      Strength" (mercenary: "Might: +2 Strength, +2 Agility"), written from the golden's value and
      `primaryAttributes`, so a retune shows without a copy edit;
    - **kicker:** unchanged (each rank, the R3 kicker);
    - **ability:** its name, one plain line of what it does (FS-04EEA), and "Cast with 3." The
      lines:
      - Earthbreaker: "Slam the ground: hit and stun everything within 90 px for 1 s (0.5 s on a
        boss)."
      - Blink: "Teleport up to 180 px toward the cursor; walls stop you."
      - Arrow Rain: "Five volleys of arrows fall on a 70 px circle over 1.5 s."
      - Settle the Debt: "A flurry all round you that spends every parry charge, harder for each
        one."
    - **specialization:** its title, then **what it does** in plain words, numbers included (the
      FS-E1ZDG effect), then the reason line if any, and last a separate, faint note, "Your look
      changes." That note is never the main line. The lines:
      - Guardian: "Last Stand: once per floor, a hit that would kill you leaves you at 1 HP and
        refills your stamina."
      - Berserker: "Blood price: 33% less max HP for +25% attack speed and +10% damage; each slash
        that hits heals 1.5% of max HP."
      - Spellwarden: "Arcane Ward: a quarter of each hit's damage comes off your mana first, and
        magic hits deal 10% less."
      - Pyromancer: "Combustion: a fireball crit explodes for half its damage on every other monster
        within 60 px."
      - Hunter: "Split Shot: an arrow crit splits off a 60% arrow at the nearest other monster
        within 220 px."
      - Shadow Ranger: "Shadow Shot pierces every target in its line; each monster it hits refunds
        8 stamina."
      - Duelist: "Quick riposte: your cut ripostes at 2 parry charges and spends only 2."
      - Sellsword: "Five parry charges and no riposte; each charge held gives +5% cut damage and +5%
        attack speed."

      The ability and specialization numbers are FS-04EEA's and FS-E1ZDG's, copied into the
      words. A retune there is a copy edit here, because those numbers are not in the golden.
    - **reasons:** closed, not linked: "Not reachable yet: take <requires' names, joined by 'or'>
      first."; closed by level: "Not reachable yet: reach level N."; locked: V25's words; no points
      and level 1: as today.
27. **The ask covers every spend that locks a side** (extends R38) *(charter default — reason: R38
    asked only on tier 6 because it was "the one spend that closes another node"; now the first
    node of any side does that too)*:
    - the first node of a side, when no side of its group is taken, asks once: "Take <name>?
      <other side's headline>'s side is gone for good.";
    - a specialization keeps its words: "Choose <name>? <other> is gone for good.";
    - "no" sends nothing.
28. **The client's rule is the server's, restated for the answer only** (as R9 was): reachability,
    `minLevel` and sides from the golden. The server decides every spend again.
29. **Icons** *(charter default)*:
    - **Ink.** Every tree node picture is drawn in near-white ink: the canvas palette's lightest
      vellum token, `palette.hudText` (`BARROW_HEX.vellum`), as a new tree ink beside `BRONZE` in
      `knockout.ts`. Never raw hex (ADR-0013). Greyed stays `GREYED`, plainly dimmer. The ability
      bar's icons keep `BRONZE` and are untouched.
    - **Lit plate.** A lit node (available and spendable, held, max) lights its **whole plate
      fill**, not only its edge: the plate fills with its edge's token over the panel ground. The
      mix starts at 0.35 and is tuned at the contact sheet. The near-white picture stays readable
      on it.
    - **Four new pictures, built in code** (ADR-0080 renderer, `picture` and `lines`), each distinct
      from every kicker picture:
      - **Vitality:** a heart with a pulse line cut across it;
      - **Might:** a clenched fist, knuckles parted by cuts (not Steady Hand's open palm);
      - **Haste:** a gust, three swept wind strokes (not an hourglass, which is Practiced Guard's);
      - **Fleetness:** a bare foot in stride trailing three speed lines (not a winged foot: Fleet
        Foot's picture is already a winged boot).

      The charter asked for "an hourglass-or-wind mark" and "a winged foot". The hourglass and the
      winged foot would repeat Practiced Guard's and Fleet Foot's pictures, so the distinctness
      rule wins.
    - **The lock mark** is a small padlock drawn in code from palette tokens.
    - **Retired pictures.** The four filler pictures (`health`, `reserve`, `attribute`, `regen`)
      are deleted with the fillers.
    - **The gate** is a contact sheet of the four new pictures and the lock mark, plus every tree
      picture in the new ink, lit and greyed, approved before the icon slice closes.
30. **The character panel's Passives group** (R44) keeps working:
    - it sums per stat **and unit**, so a flat and a percent max HP are two lines ("+10 max HP",
      "+4% max HP");
    - `primary_attribute` sums into the class's attribute lines ("+4 Intelligence"; a mercenary
      "+4 Strength" and "+4 Agility");
    - the kickers-held lines are unchanged.

### User Stories

1. As a player, I want most of my points to go into small nodes that walk me across the tree, so
   that every point is a step toward something I want.
2. As a player, I want taking one side of my tree to lock the other, so that my build is a real
   choice and two characters of one class differ.
3. As a player, I want a locked side drawn locked with the name of what I chose, so that I know why
   I can't take it.
4. As a player, I want to be asked once before a spend locks a side, so that a misclick never costs
   me half a tree.
5. As a player, I want a node I can't reach yet to say what it needs, so that I can plan the next
   points.
6. As a player, I want to see the links between nodes, lit along my path, so that the tree reads as
   a route.
7. As a player, I want to see big nodes as big plates, so that I can tell a kicker, my ability and
   my specialization from a small step.
8. As a player, I want the specialization's tooltip to say what it does, with its numbers, so that
   I pick it for its play and not its look.
9. As a player, I want the look change as a small note, so that it does not hide the effect.
10. As a player, I want the ability's tooltip to say what it does and that it casts with 3, so that
    I know what level 10 brings.
11. As a player, I want the tree's pictures bright and clear, and a lit node lit across its plate,
    so that I can read the tree at a glance.
12. As a player, I want the four small nodes to have pictures of their own, so that I never mistake
    a step for a kicker.
13. As a player whose old spends were voided, I want all my points back at once, so that I can
    rebuild on the new tree.
14. As a player at level 19 with every point spent, I want the tree to show what level 20 opens and
    what it still needs, so that I'm not surprised.
15. As a player with two tabs open, I want a spend on one side to block the other side's spend in
    the other tab, so that I never hold both sides.
16. As a mercenary, I want Might to raise both Strength and Agility, so that it helps my cut, which
    scales on both.
17. As a player, I want the character panel to show my Vitality and Might bonuses, so that I see
    what my steps bought.
18. As a developer, I want the sides and the links to be data, so that a specialization sub-tree
    with three sides needs no new rule code.
19. As a developer, I want the tree's math pinned by a test computed from the definition, so that a
    shape change that lets a character fill everything fails.
20. As a developer, I want the layout computed from the links and sides, so that a new node lays
    itself out without per-class placement.
21. As an operator, I want the refund to be one migration that runs once, so that the reset is
    simple and auditable.

### Acceptance Criteria

Graph and rule (common)
- [ ] Every class's tree matches V2's table: 31 nodes, 39 ranks, each node's kind, max rank,
      requires, min level, side and per-rank value pinned by a test.
- [ ] No class defines `t1a`, `t1b`, `t4a` or `t4b`, and no node is of kind `filler`.
- [ ] The rule allows `r1` at level 2 with nothing held, and refuses `r2` with `r1` unheld
      (not reachable).
- [ ] `m1` is allowed with only `ua1` held, and with only `ub1` held.
- [ ] With `ua1` held, `ub1`, `t2b` and `ub2` are refused side taken. With `la1` held, every
      `lower:b` node is refused side taken. With `t6a` held, `t6b` is refused side taken.
- [ ] `t3` with `m2` held is refused not reachable at level 9 and allowed at level 10. `t6a` with
      `m4` held is refused not reachable at 19 and allowed at 20.
- [ ] The refusal order is V5's: a node both side-taken and unlinked answers side taken. A
      side-taken node at 0 unspent answers side taken.
- [ ] A target already held is a no-op, not a refusal (R10, unchanged).
- [ ] `Unspent` ignores a retired id (`warrior.t1a: 2` costs nothing) and caps a rank at its max.
- [ ] The math test (V10), per class and computed from the definition: cheapest spec path 10, the
      own sides' remaining 13 > 10, the unchosen 15 ranks plus the other spec unreachable from any
      chosen state, the ability's path 6 with level 10.
- [ ] The no-trap test (V10), per class: the most ranks holdable without `la1` or `lb1` is 13, so
      every state with 18 spent holds one; from every such state at level 20, 2 points reach `m4`
      and a specialization. *(charter default (coordinator), 2026-11-22 — reason: removes the level-19 trap)*
- [ ] A fixture tree with a three-sided group and nodes past a specialization is ruled on
      correctly by `CheckSpend` with no code change.
- [ ] `PASSIVE_SIDE_TAKEN` is a registered refusal. All six existing codes are still registered.
- [ ] The golden carries `requires`, `minLevel`, `exclusive` and `primaryAttributes`, and no
      `tier` or `gate`. It fails when the definition differs, and `-update` rewrites it.

Persistence (character-service)
- [ ] Migration `000005` empties `passive_ranks`. After it, every character reads no ranks and no
      specialization, and `passive_points` = `earned(level)`. The down migration changes nothing.
- [ ] Two concurrent spends of `ua1` and `ub1` for one character: exactly one lands, and the other
      is refused `PASSIVE_SIDE_TAKEN` and writes nothing (DB test, the row lock).
- [ ] A spend of a retired id is refused `PASSIVE_UNKNOWN_NODE`.

Effects and words (game-service)
- [ ] A body holding `r1`, `m1` and `m3` has +15 max HP flat, current raised with it. With Thick
      Skin at 2 as well, it also has 8% of own max HP, both summed.
- [ ] Might adds +2 Strength (warrior), +2 Intelligence (mage), +2 Agility (archer), and +2
      Strength and +2 Agility (mercenary).
- [ ] Haste and Fleetness add 2% each inside gear's caps. The tree plus gear never exceeds the cap.
- [ ] A body holding a retired id seats with nothing from it.
- [ ] No `sumPassives` row or stat constant names a stat no node uses. No test seats or spends a
      retired id.
- [ ] The refusal words of V18, one test each, including a character-service `PASSIVE_TIER_LOCKED`
      that game-service passed reading as the level still being recorded.

Client
- [ ] Every node of the class is drawn at its derived depth and lane. On today's shape the
      expected placement is V23's (13 columns, 5 rows). No two plates overlap. No link passes
      through a plate other than its ends. The panel fits 1280×720 clear of the corner row.
- [ ] The fixture tree of the rule test lays out with no layout code change.
- [ ] Plate sizes by kind: traversal small and round, kicker larger, ability and specialization
      largest.
- [ ] A link is lit only when both its ends are held.
- [ ] After `ua1`, every `upper:b` node draws locked with the lock mark, and its tooltip reads
      "Locked: you chose Heavy Hand." (warrior). After `t6a`, `t6b` reads "Locked: you chose
      Guardian."
- [ ] A closed node's tooltip says what it needs: the linked nodes' names, or the level.
- [ ] Every traversal tooltip reads "<Name>: <effect>" from the golden. Every specialization
      tooltip's first line after the title is its V26 effect line, and "Your look changes." is the
      last line, in the faint tone. Every ability tooltip names the ability, its V26 line and
      "Cast with 3."
- [ ] The first spend on a side asks once, and "no" sends nothing. A spend on a side already taken
      by this character does not ask.
- [ ] Tree pictures draw in the vellum ink token. A lit node's plate fill is lit. A greyed one is
      plainly dimmer. The ability bar's icons are unchanged.
- [ ] Four traversal pictures and the lock mark exist with line fallbacks. The filler pictures are
      gone. A contact sheet is approved before the icon slice closes.
- [ ] The Passives group shows flat and percent max HP as separate lines, and Might under the
      class's attributes.
- [ ] The golden ↔ copy id test still holds both ways.

### Edge States

- **A body holding a retired id** (a record loaded before the wipe on a pod that outlived it, or a
  row an old character-service wrote mid-rollout): it gives nothing at seating, costs no point
  (V8), is required by nothing, sits on no side, and is drawn nowhere. The Passives group ignores
  it. A spend naming it is "Unknown node." It is never deleted by game-service. The next entry
  reads the truth from character-service.
- **Two clients racing to spend on opposite sides** (two tabs, `ua1` and `ub1`): both may pass
  game-service's check against a record that holds neither. character-service decides each under
  the same `SELECT … FOR UPDATE` on the character row: the first writes its rank. The second
  reads that rank under the lock and is refused `PASSIVE_SIDE_TAKEN`, writing nothing. Its client
  hears "Locked: you chose the other side." The idempotency key is still the target rank: a retry
  of the landed spend is a no-op, and a retry of the refused one is refused again. The record
  merges the landed answer by higher rank (R20), so it never holds both sides.
- **Level 19 with all points spent** *(charter default (coordinator), 2026-11-22 — reason: removes the level-19 trap)*: 18 are held, so by V10's no-trap guarantee
  `la1` or `lb1` is among them (at most 13 ranks fit above the lower fork). The specializations
  draw closed with "Not reachable yet: reach level 20." (plus "take Vitality first" when `m4` is
  not held), and the header reads "0 points". At level 20 the two new points always reach `m4` and
  a specialization, or the specialization and one more rank when `m4` is held. No character can
  spend itself out of a specialization.
- **The ability reachable before level 10:** at level 7 the path to `t3` can be held. `t3` draws
  closed, "Not reachable yet: reach level 10."
- **Level 1:** `r1` draws available-but-greyed, "Reach level 2 for your first point." Everything
  else is closed.
- **The first node of a side:** the ask (V27). Confirmed, the other side locks at once in the
  drawing, and the server's next state confirms it.
- **A spend refused side taken** while the client still drew the side open (a stale state):
  "Locked: you chose the other side." The next state draws the lock.
- **Level not yet recorded** at level 10 or 20 (the run's grant still in flight): character-service
  answers `PASSIVE_TIER_LOCKED` where game-service passed. The words are "Your new level is still
  being recorded. Try again in a moment."
- **The wipe while online:** the redeploy drops every session. The next entry reads no ranks and
  full points, and the marker shows.
- **A specialization lost to the wipe:** the title and look go (FS-E1ZDG derives them from the
  ranks). The pick is taken again at level 20 under the new rule.
- **A Sellsword holding Bloodied Riposte:** unchanged (accepted in the work order).
- **Unknown class or node id on the client:** fallback glyph and id (R42). A link to an id the
  golden lacks is not drawn.
- **A future group with three sides:** the layout alternates its sides outward. The lock reads
  "Locked: you chose the other side." when the held side has no kicker or spec.

### API surface

No HTTP endpoint, `.proto` or OpenAPI change. The shapes in the work order's table are unchanged.
What changes:

| Op | Surface | Change |
|---|---|---|
| spend-passive-point | gRPC `CharacterService.SpendPassivePoint` | Errors gain `PASSIVE_SIDE_TAKEN` · FailedPrecondition (errcode.Refusal). `PASSIVE_TIER_LOCKED` now means "not reachable yet". `PASSIVE_SPECIALIZATION_TAKEN` stays registered and is no longer answered. |
| spend | WS inbound `spend_passive_point` | Payload unchanged. The refusal words gain V18's lines. |
| tree definition | `game-client/src/data/passiveTree.golden.json` (the client's contract with `common/passivetree`, R6) | Nodes lose `tier` and `gate` and gain `requires`, `minLevel` and `exclusive`. Top-level `primaryAttributes` is added. Kind `traversal` is added and `filler` removed. Stat `primary_attribute` is added. `max_hp` may be `flat`. |

### Out of Scope

- Respec, refunds beyond this one, and a reset tool.
- New kickers, new specializations, specialization sub-trees (built for, not built), and any
  change to a kicker, ability or specialization rule or number.
- A build planner, a path preview, or a warning that a spend leaves too few points for a
  specialization.
- Mapping old ranks onto the new shape.
- The ability bar's icons and FS-E1ZDG's or FS-04EEA's own text (their "18 spent" wording is
  superseded here, since the pick's gate is this FS's, FS-E1ZDG §A R3).
- Balancing: every number is a placeholder, tuned later under `Tunes FS-8RZ51`.

## Change: A lit node glows in its own colour
Status: work-order
Date: 2026-11-23

> Charter "天賦點亮上色", approved by Kranti, 2026-11-23. Every decision below is a *charter
> default* the owner approved, with its reason. His ask, in his words: 「介面ui的tree天賦點亮後
> 內容icon要跟著變亮 顏色可以根據內容是什麼加一些色彩 例如 法師第一個是Hardened Frame 是愛心 點亮後 愛心會是紅色的
> 顏色配色可以模仿徽章的古銅質感有漸層 你再看看其他徽章適合搭配什麼顏色」, and on the charter: 「ok
> 重點是激活後裡面要是有active發亮的」. ("Hardened Frame" is tree v1's name; in tree v2 the heart is
> Vitality.) Decision: [ADR-0089](../adr/0089-a-lit-passive-tree-node-draws-its-picture-in-its-own-hue-with-a-glow.md),
> amending ADR-0080 for the tree's pictures only.
>
> **Owner change, 2026-11-23** (same day, before any code drew it), asked whether open nodes should
> go bronze: 「我說的是激活天賦後的圖示目前是暗的 要變成有顏色 但不是白一點 是要有圖案適合的配色 不是全部都用古銅色」. So
> an open (rank-0) node keeps V29's near-white `TREE_INK` exactly as today, and charter default T1's
> "open is plain bronze" is withdrawn; a lit node takes a colour that suits its picture, read as that
> colour, not whiter and not bronze for everything, so its bronze mix drops from 35% to a light touch
> (10%, within 10–15%). L1, L3, L7, L12 and the criteria below are edited in place for it.
>
> **Coordinator note, 2026-11-23** (the owner wants each lit colour to suit its picture, not greyish; set
> while building the review page, I-8RZ51-23): mana and speed take tree-only bases with more chroma, so
> a held Deep Well, Blink or Spellwarden reads a clear arcane blue-teal and a held Haste, Quick Draw or
> Arrow Rain a clearer pale sky blue. Mana gets a new base, `teal` `#3aa0b0`, in place of reusing
> `necrotic`; the mana bar keeps `necrotic` unchanged. Speed's `frost` moves from `#8cc4d0` to `#8ac2e6`,
> still pale and cold, never neon cyan. The duel's `silver` cools a touch, `#c4cad0` to `#c2c8d0`, so the
> bronze mix leaves it a neutral metal rather than a warm grey. The ten stay distinct and off amber and
> arcane green. These are starting points: the owner tunes them at the Tree colours page (L13). L4's
> table, its count of new bases and the Hues criterion are edited in place for it.
>
> **Review note, 2026-11-23** (code review of I-8RZ51-22, L11's "never in amber or the edge's
> brass", now held by a measured distance: every hue at least 0.06 OKLab from `frame`, `frameBright`,
> `interactable` and `interactableBright`): refund's pale gold from bright brass alone, `#cbb074`,
> stood 0.047 from a max plate's bright-brass edge, so it turns a fifth of the way to the tree's teal,
> `#aead80` (0.061 off), the least shift among derivations from existing tokens that stays clear of
> amber, vellum and arcane green. Still no new base; the owner may retune it at L13. L4's refund row
> is edited in place for it, and L4's pointer to the review page corrected to L13.
>
> **What this changes in § Change: Tree v2:** V29's **Ink** clause (one near-white ink for every
> picture that is not greyed), for lit nodes only. **Unchanged:** V25's states and which of them are greyed, V29's ink on open nodes, V29's lit
> plate, its pictures and its lock mark, V24's links, every plate's shape, edge and fill, the hover
> ring, the rank labels, the tooltips, and everything outside the overlay.
>
> **Lane:** game-client only, agent-authored. No server, wire or golden change.

### Summary

A node the character holds now looks switched on. Its picture takes a colour of its own, by what
the node gives (a held Vitality's heart is red, a held Searing's flame ember), with a light touch of the
badges' bronze and lit from above like them, and a soft halo of that colour glows behind it. A node
open to take keeps today's near-white; a closed or locked node stays greyed. So a glance tells what
is held, what can be taken, and what each held node is for.

### Requirements

Numbered 1–14 below and cited as **L1–L14**.

#### §L-A. Which ink a picture takes

1. **Three inks, by the node's state** *(charter default T1, as the owner corrected it the same day —
   reason: 「點亮後 內容icon要跟著變亮」; 「是要有圖案適合的配色 不是全部都用古銅色」)*:
   - **greyed** (closed, locked, or available with no point to spend, as `greyed()` rules today):
     `GREYED`, unchanged;
   - **open** (available and spendable, rank 0): V29's near-white `TREE_INK` (`palette.hudText`,
     flat, alpha 1), exactly as today;
   - **lit** (held or max, so rank > 0): the node's own hue (L4–L6), at full alpha. It reads more
     alive than open by its colour, its lifted top and its glow, not by being lighter: vellum is the
     canvas's lightest tone, and the owner asked for colour, 「不是白一點」.

   A node `passiveTreeModel` draws locked keeps the greyed ink whatever its rank: locked wins, as
   V25 already rules (`passiveTreeModel.ts` decides `locked` before `held`).
2. **Every rank above 0 wears the same colour** *(charter default T3 — reason: a smaller v1)*. A
   kicker at 1/3 and at 3/3 look alike; the edge and the rank label still tell max from held (V25).
3. **V29's near-white `TREE_INK` stays, for open nodes only.** No lit picture is drawn in it; the
   constant is kept.

#### §L-B. The hues

4. **Ten hues, each a palette token** *(charter defaults T4 and T5 — reason: colour by what the
   node gives; tokens only, ADR-0013)*. The charter's list named "nine" and gave ten; all ten are
   kept. Starting values, retuned at the review page (L13):

   | Hue | Meaning | Token (`palette.treeHue.*`) | Resolves from | Starting value | Nodes |
   |---|---|---|---|---|---|
   | crimson | health | `health` | `BARROW_HEX.oxbloodText` (reused: health's own colour, the HP bar's) | `#c96b5e` | Vitality, Bloodied Riposte, Berserker |
   | copper | power | `power` | new `BARROW_HEX.copper` | `#d49274` | Might, Heavy Hand, Earthbreaker |
   | ember | fire | `fire` | `BARROW_HEX.ember` (reused: the shared torch-and-fire token, not one of fire's own three) | `#c2611f` | Kindling, Wide Volley, Searing, Pyromancer |
   | steel blue | defence | `defence` | new `BARROW_HEX.steelBlue` | `#5f82b8` | Thick Skin, Practiced Guard, Guardian |
   | mana blue-teal | mana | `mana` | new `BARROW_HEX.teal` (the tree's own; the mana bar keeps `necrotic`) | `#3aa0b0` | Deep Well, Blink, Spellwarden |
   | frost | speed | `speed` | new `BARROW_HEX.frost` | `#8ac2e6` | Haste, Quick Draw, Arrow Rain |
   | verdigris | movement, evasion | `movement` | new `BARROW_HEX.verdigris` | `#5fa88a` | Fleetness, Fleet Foot, Hunter |
   | amethyst | crit | `crit` | new `BARROW_HEX.amethyst` | `#a088cc` | Bull Rush, Eagle Eye, Keen Edge, Shadow Ranger |
   | pale gold | resource refund | `refund` | derived, `mix(tint(BARROW_HEX.brassBright, 0.5), BARROW_HEX.teal, 0.2)`, no new base | `#aead80` | Long Wind, Hunter's Breath, Steady Hand, Sellsword |
   | silver | the duel | `steel` | new `BARROW_HEX.silver` | `#c2c8d0` | Duelist, Settle the Debt |

   The seven new bases go into `BARROW` and `BARROW_HEX` (`src/utils/theme.ts`) and the guideline's
   palette table, in that order (ADR-0013). `palette.treeHue` in `canvasPalette.ts` names them by
   meaning. Nothing outside the tree's pictures reads them.
5. **Which hue a node wears is presentation copy**, keyed by node id beside its name and icon
   (`PassiveNodeCopy.hue` in `src/data/passiveTree.ts`, R39). The traversal four carry theirs in
   `TRAVERSAL`, so every class's slots share them. `NodeView` carries the hue to the overlay. A node
   the copy lacks has no hue and draws the fallback glyph as today (R42). A test pins the table
   above: every node of every class has the hue listed, and every hue listed is used.
6. **Never amber, never arcane green** *(charter default T5 — reason: amber means interactable,
   arcane green allies and healing)*. No `palette.treeHue` value is, or resolves from, `amber`,
   `amberBright`, `arcane` or `arcaneDeep`, and none is a fire-only token (`fireCore`, `fireHot`,
   `fireDeep`; `theme.test.ts` already keeps those out of `palette`). Tests hold both.

#### §L-C. The lit ink

7. **A light touch of bronze, lit from above** *(charter default T2, as the owner corrected it —
   reason: 「模仿徽章的古銅質感有漸層」, and 「不是全部都用古銅色」)*. A lit ink's tint is its hue mixed toward
   `BRONZE`'s idle tint by `TREE_BRONZE_MIX`, 0.10 (tunable within 0.10–0.15: the bronze is an orange
   and greys the cool hues, so the low end), and it is drawn through the renderer's own top-lit
   gradient (`topLit`), not flat, on the same drop shadow. The gradient carries the metal's feel;
   the mix only keeps the hue in its family.
8. **A brighter highlight.** A lit ink lifts its top further than bronze's 0.25 (starting at 0.4),
   and toward its hue's own light end, `tint(hue, 0.5)`, not toward the amber bronze lifts to, so a
   hue stays itself at the top. `KnockoutInk` gains the optional fields that say this (how far, and
   toward what); `topLit` reads them and keeps today's lift where an ink does not set them, so every
   other icon draws exactly as before.
9. **Hover does not change a picture** (V29). The tree marks hover with its ring; the lit inks'
   `hover` equals their `idle` (as `TREE_INK`'s already does), and the overlay never redraws a
   picture under the pointer.

#### §L-D. The glow

10. **A lit picture glows** *(charter default T9 — reason: 「重點是激活後裡面要是有active發亮的」)*: a soft
    halo in its hue stands behind the picture.
    - **Where:** on the overlay's plate graphics, drawn after the plate's fill and edge and under
      the picture (`PICTURE_DEPTH`), centred on the plate, inside it: its outer radius stops short of
      the plate's edge line, so it never covers the edge that carries the state.
    - **How:** a few stacked discs in the hue, each smaller and adding a little alpha, so it is
      brightest at the centre and fades out (starting at 4 discs, from the plate's inner radius
      down to 0.4 of it, about 0.45 alpha at the centre). Round on a round plate and on a square one.
    - **Static:** drawn once with the plate, rebuilt only when the overlay rebuilds (R41). No
      animation, no per-frame redraw, no Phaser filter (Phaser 4's Glow filter is a framebuffer pass
      on every render, ADR-0089).
    - **With the fallback:** because the halo is on the plate's graphics and not in the knockout's
      texture, it shows the same where the scene makes no texture and the picture is drawn in lines.
11. **It never reads as another state.** The halo shows only on a lit node, in that node's own hue
    and never in amber or the edge's brass; the open and greyed states have none. A held node and a
    max node glow alike; their edges and rank labels tell them apart (V25).

#### §L-E. The fallback, the review page, the guideline

12. **The line fallback is inked the same.** Where the knockout cannot stand, `drawIconLines`
    draws in the state's ink: the lit ink's mixed tint at full alpha, the open near-white as today,
    the greyed faint, as today. A slot is never empty (ADR-0080).
13. **A review page for the owner** *(charter default T7 — reason: the owner retunes single colours
    there, inside the charter)*. A dev gallery family (FS-1819Q, `families.ts`), **Tree colours**:
    - every class's nodes, each in its three states (greyed, open, lit) on its real plate, drawn by
      the overlay's own plate and picture code, so what is approved is what ships;
    - a render-scale switch, 1 and 2, the knockouts rebuilt at each;
    - each hue's token name and current value beside its nodes, and a colour input per hue that
      previews a retune live on the sheet. A preview is never saved: a retune the owner settles on is
      written into `theme.ts` (or the derivation in `canvasPalette.ts`) as an ordinary edit under
      this section;
    - `TREE_BRONZE_MIX`, the lit lift and the halo's alpha shown with their values.
14. **The guideline follows** (`game-client/docs/design-guideline.md`):
    - the HUD icons rule names the exception: a lit passive-tree picture wears its own hue and glows
      (ADR-0089); every other HUD icon stays bronze;
    - the palette table lists the seven new bases;
    - two narrow notes, tree pictures only: **frost** is a pale, desaturated cold tone, not the
      forbidden neon cyan; **amethyst** marks crit in the tree and is not umbra, which stays the
      Shadow Shot's and the Shadow Ranger's gloom.

### User Stories

1. As a player, I want a node I hold to look lit, so that I can see my build at a glance.
2. As a player, I want a held node's picture coloured by what it gives, so that I can tell my
   health nodes from my crit nodes without reading tooltips.
3. As a mage, I want my held Vitality's heart red, so that it reads as health, like my HP bar.
4. As a player, I want a held node to glow from inside its plate, so that "active" is unmistakable.
5. As a player, I want a node I could take now to keep its plain near-white, so that I never mistake
   an offer for something I hold.
6. As a player, I want closed and locked nodes to stay grey, so that what I cannot take still reads
   as out of reach.
7. As a player, I want each held node's colour to read as its own colour, lit from above like the
   badges' metal, so that the tree keeps the game's old-metal look without turning everything bronze
   or plastic.
8. As a player, I want no held node to look amber or ally-green, so that colour keeps meaning what
   it means elsewhere in the game.
9. As a player, I want a held kicker to look the same at every rank, with its edge telling max, so
   that the tree stays calm.
10. As a player on a small screen, I want each colour to read at render scale 1, so that I can tell
    them apart without zooming.
11. As a player in a browser that cannot draw the knockout textures, I want the line pictures and
    the glow coloured the same, so that nothing is lost.
12. As a player, I want hovering a node to keep its ring and leave its picture alone, so that hover
    never looks like a state.
13. As the owner, I want a page with every class's nodes in all three states at scale 1 and 2, so
    that I can judge the colours where they will be seen.
14. As the owner, I want to try a different colour for one hue on that page, so that I can retune
    it without a round trip.
15. As a developer, I want every hue to be a named palette token, so that the fence keeps raw hex
    out and a retune is one edit.
16. As a developer, I want the corner row, the ability bar and every other HUD icon untouched, so
    that the exception stays the tree's alone.

### Acceptance Criteria

Inks
- [ ] A held and a max node draw their picture in their hue's lit ink: the hue mixed toward
      `BRONZE`'s tint by `TREE_BRONZE_MIX`, alpha 1, through the top-lit gradient with the lit lift
      (test on the `Knockout` deps and the tints set).
- [ ] An available, spendable node at rank 0 draws in `TREE_INK`, as today. Closed, locked and
      available-without-points nodes draw `GREYED` (test, one per state).
- [ ] A locked node holding a rank (inconsistent data) draws greyed with its lock mark.
- [ ] A kicker at 1/3 and at 3/3 draws the same ink.
- [ ] No lit picture is drawn in `TREE_INK`; open pictures still are, and the constant stays.
- [ ] Hovering a node changes no picture's tint or alpha; the ring shows as today.

Hues
- [ ] Every node of every class has the hue L4's table gives it (test over the golden's ids and
      `PASSIVE_COPY`); every hue is used.
- [ ] Every `palette.treeHue` value resolves from `BARROW_HEX`; none is amber, amberBright, arcane,
      arcaneDeep or a fire-only token (test).
- [ ] The seven new bases are in `BARROW`, `BARROW_HEX` and the guideline's palette table.
- [ ] `npm run lint:fence` passes: no raw hex outside `theme.ts`.

Glow
- [ ] A lit node's plate graphics draw the halo's discs in its hue, after the plate's fill and edge,
      inside the plate's edge line; an open or greyed node draws none (test on the graphics' calls).
- [ ] With the knockout unable to stand, the lit node still draws its halo, and its lines in the lit
      tint (test with a stand-in scene that makes no textures).
- [ ] Nothing in the overlay redraws per frame: the halo and pictures are drawn only on a rebuild
      (the R41 key test still holds), and no filter is added to any tree object.

Untouched
- [ ] The ability bar's icons and the corner row's Tree icon still draw `BRONZE` (test).
- [ ] Plates, links, the lock mark, rank labels and tooltips draw as before (the overlay's existing
      tests pass unchanged).

Review and check
- [ ] The Tree colours gallery family shows every class's nodes in the three states at render scale
      1 and 2, each hue named with its value, a live preview per hue. Kranti approves it (HITL).
- [ ] Browser check (HITL): in town, the tree shows open nodes near-white as today, held nodes
      coloured and glowing, a spend turning a node from near-white to its colour at once.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence` and `npx tsc --noEmit` green.

### Edge States

- **A node the copy lacks** (R42): no picture, no hue, no halo; the fallback glyph as today.
- **A spend in flight:** the node keeps its old ink until the state shows the new rank (R41,
  `TreeSpend`); the spend's answer rebuilds the overlay, and the node turns from near-white to its
  hue in one redraw.
- **A refused spend:** nothing was held, so nothing lights.
- **No points left:** an open node with no point becomes greyed (as today), so the tree's near-white
  disappears and only held nodes keep colour.
- **A render-scale change** while open: the knockouts rebuild at the new scale (ADR-0080); the
  halo, on the plate graphics, is unaffected.
- **The scene cannot make textures:** lines in the state's ink and the halo on the plate (L10, L12).
- **Outside town:** viewing only (R38); the inks and glow are the same.

### Out of Scope

- Any change to an open node's ink (it stays V29's near-white).
- New pictures or any change to a picture's shape, the plates, links, lock mark, hover ring, rank
  labels or tooltips.
- A colour per rank, an animated or pulsing glow, a glow on hover, a glow on the corner row's Tree
  icon or its marker.
- The ability bar's icons, the corner row and every other HUD icon: bronze under ADR-0080.
- Any server, wire, golden or tree-rule change.
- Saving a retune from the review page: it previews only.

## Change: The specialization name replaces the class name → FS-E1ZDG

## Change: A reset at the Confessor
Status: work-order
Date: 2026-11-24 · Amended: 2026-12-02 (the charge) · Amended: 2026-12-02 (review) · Amended: 2026-12-02 (§ Change: Reset price by points spent)

> Charter "牧師重置天賦", approved by the owner 2026-11-24 and amended by him 2026-12-02 (the
> charge, C1–C6). Every decision below is the owner's (quoted, or a **Tn** / **Cn** he approved) or
> a **(charter default)** with its reason. His asks, in his words: 「跟教堂牧師說話可以選擇重置天賦」
> 「預留未來要費用的空間 所以先設定目前是0元」「根據等級來算費用 但目前都只要顯示0元 按牧師提供的重置選項後牧師會再說這次的費用
> 然後再提供選項要跟不要」「0元在下面獨立一行 神父只說要費用」.
>
> **This reverses "no respec".** The work order above says a spent point is spent for good, and
> this Change takes that back: a character may now unlearn its whole tree at the Confessor. The
> superseded text stays as it was written (append-only); from this Change on, these no longer
> hold:
> - the Summary's "There is no respec: a point spent is spent for good";
> - the Decision record's "no respec" among the points settled by Kranti during scoping
>   (2026-11-21), and "no reset tool" among the charter defaults;
> - R5's "there is no respec or refund path" (the rest of R5 stands: node ids stay permanent,
>   because saved ranks still point at them);
> - the Out of Scope line "Respec, refunds and a reset tool";
> - § Change: Tree v2's V4 "No respec" and its Out of Scope "Respec, refunds beyond this one, and
>   a reset tool";
> - R20's "ranks only rise" as the reason the record merges by higher rank: they now fall at a
>   reset, and U28 says how the record stays right;
> - in the siblings: FS-E1ZDG's Summary "The pick is for good", its user story 2 and its Out of
>   Scope "A respec, or changing a specialization after the pick"; FS-04EEA's Out of Scope "a
>   respec that removes one". FS-E1ZDG gets a stub pointing here;
> - [FS-R4MYX](R4MYX-the-chapel-and-the-graveyard.md) put "The talent reset, the Confessor as a
>   function NPC, his marker" out of scope as later work, and its R25 gives him "no marker". This
>   Change is that later work. So FS-R4MYX R25 (for the Confessor only), [FS-B0H2D](B0H2D-enterable-town-buildings-and-the-inn.md)
>   R16 ("function `""`") and R21 (fixed residents get no sigil), each for him alone, and their
>   matching criteria are superseded. Each of those FSs gets a stub pointing here.
>
> **The charge (C1–C6, 2026-12-02) replaces the earlier charge design.** An earlier pass of this
> Change was paused with a TCC wallet-hold design (a place-hold, a commit-hold, a renamed holds
> table and a ledger entry). The owner dropped all of it: there is **no hold**, no new wallet RPC,
> no ledger entry, and `wallet_holds` is untouched. A paid reset is one reset id carried through
> wallet-service's existing idempotent **Debit**, character-service's reset (idempotent by the same
> id) and, if the reset fails after the debit, wallet-service's existing idempotent **Credit**
> under the same id (§U-C). It follows the in-run purchase: [ADR-0093](../adr/0093-an-in-run-purchase-debits-the-wallet-over-grpc-at-the-moment-of-sale-off-the-tick-idempotent-per-purchase.md)
> (an idempotent debit over gRPC, keyed per purchase), [ADR-0096](../adr/0096-an-in-run-purchase-whose-debit-outcome-is-unknown-is-released-and-logged-not-re-driven.md)
> (an unknown debit outcome is logged, not re-driven by the server) and [ADR-0104](../adr/0104-an-in-run-purchase-spends-the-pouch-first-and-debits-the-wallet-only-for-the-rest.md)
> (a part with nothing to debit makes no wallet call). The rate is 0, so **today no gold moves and
> no wallet call is made** (U14); the charge path is built and tested behind a non-zero price.
>
> **ADRs.** [ADR-0083](../adr/0083-character-service-owns-passive-ranks-and-the-spend-rule-is-one-shared-package.md)
> says "there is no respec to undo one" and "nothing can refund a point", and its Consequences rest
> the record's higher-rank merge on ranks only rising. The reset keeps its Decision
> (character-service owns the ranks, one shared package, the row lock, the target rank as the
> spend's key), but those two facts change. **[ADR-0110](../adr/0110-passive-ranks-fall-at-a-reset-and-game-service-serialises-a-members-passive-writes.md) amends ADR-0083's Consequences**:
> ranks fall at a reset, and game-service
> serialises a member's passive writes (U28). **ADR candidate, not written here (C6):** "an instant
> trade is one caller-minted id through an idempotent debit, the goods applied idempotently under
> that id, and an idempotent credit under that id if the goods fail after the debit; no hold, no
> ledger entry until wallet emits every balance change". The owner means this shape for every
> later instant trade (an NPC's buy and sell, repairs). **The log format is part of that pattern**
> (owner, 2026-12-02): every stage of a trade writes one line in the wandering merchant's format,
> keyed by the trade's id (U20), so a trade can be traced with no ledger. Record it when the second
> trade adopts it, or before, if the owner asks.
>
> **Lanes.** The charter names every server piece, so none of it is taken on by inference:
> `common/passivetree` (the price), `common/api/proto/character` (a new RPC, `make gen`),
> character-service (the reset, and one new migration for its idempotency record, U6),
> game-service (the socket action, the price in the hub state, the orchestration, and its own
> wallet client gaining a `Credit` call). **Not touched:** wallet-service (its `Debit` and `Credit`
> already do all this needs: each is idempotent per caller key, the two keys are namespaced apart
> in `processed_activities`, `debit:` and `credit:`, so one id can key both; a refused debit leaves
> its key unused), the ledger, the marketplace, the api-gateway, any HTTP endpoint or OpenAPI.
>
> **Vocabulary** pending via `domain-model`: *reset* (unlearning the whole tree, "Unlearn my path"
> in copy), *reset price*, *reset id*, *refund* (the credit that undoes a reset's debit).
> `game-service/CONTEXT.md` says "No respec" under *Passive tree* and calls the Confessor ambient
> with no marker ("A later FS makes him a function NPC"). *Fixed resident* widens to "function
> `""`, but for the Confessor". *Purse* keeps its meaning (banked account gold, FS-T60CR).
>
> **Review amendments (2026-12-02).** The code review of this Change found a stale-record refund
> that, once failed, could never be retried, and a record left stale by a reset whose outcome is
> unknown. U2, U7, U15, U16, U20, U23, U24, U25, U30, the matching criteria, edge states and the
> API surface are corrected in place; each says *(Amended 2026-12-02, review …)*. In short: a
> known reset id answers the `cleared` it was recorded with; at a price above 0 game-service
> decides nothing held only from character-service's answer, so the same id re-sent retries a
> failed refund; an unknown reset outcome re-reads the ranks; the price on the wire and the price
> checked come from one function at one level; every refusal names the reset id it answers.
> **Deploy order:** character-service before game-service. A game-service on this code against
> an older character-service reads `Unimplemented` as an unknown outcome (nothing refunded, the
> ranks re-read) and, worse, would read an old known-id answer's `cleared = false` as "nothing was
> cleared" and refund a reset that landed.
>
> **Price amendment (2026-12-02).** [§ Change: Reset price by points spent](#change-reset-price-by-points-spent)
> (P1–P17) replaces the price rule: the price is the points spent × a per-point rate of 1 gold,
> not the level × a rate of 0, so gold now moves on a reset. Every send is priced afresh from the
> points held, and a refund is what that send debited. U1, U2, U12, U14, U15, U16, U19, U20, U23,
> U24, U33 and U36, and the criteria, edge states and out-of-scope lines that rest on them, carry
> a note *(Amended 2026-12-02, § Change: Reset price by points spent …)*; where a note and the
> text disagree, the note and that section hold. "The rate is 0, so today no gold moves" above no
> longer holds.

### Summary

The Confessor in the chapel becomes a function NPC: an amber nameplate and the function sigil,
and a card offering "Unlearn my path". Picking it turns the card. He says only that it has a
price, the price stands on its own line below, and Yes or No answers it. Yes takes the price from
the player's purse and gives every passive point back at once: every rank goes, the tree ability
and the specialization (and its title) with them, and the tree, the stats and the nameplate follow
from the next state. The price is the character's level times a rate that is 0 today, so the card
reads "Price: 0 gold" and nothing is taken. When the rate rises, the same flow charges: the gold is
taken once, the tree is reset once, and a reset that fails after the gold was taken gives it back.
*(Amended 2026-12-02, § Change: Reset price by points spent: the price is the points spent, one
gold each, and gold is taken today.)*

### Requirements

Numbered 1–37 below and cited as **U1–U38**, apart from the work order's R1–R44.

#### §U-A. The price (common/passivetree)

1. **One price function, in the shared package** *(T1)*: `ResetPrice(level)` = level ×
   `ResetGoldPerLevel`, in whole gold, the rate a named constant in `passivetree`. **The rate is
   0**, so every level's price is 0 today. Raising it is a one-constant change with no new flow.
   (The earlier "a test pins rate 0 so raising it fails until charging exists" is dropped: charging
   now exists.)
   *(Amended 2026-12-02, § Change: Reset price by points spent, P1–P3: the price is
   `ResetPrice(held)` = the points spent × `ResetGoldPerPoint`, which is 1. `ResetPrice(level)` and
   `ResetGoldPerLevel` are removed; the level no longer enters the price.)*
2. **The price is the server's** *(T1)*. game-service works out the player's price from the
   character's level (its record's, which the HUB body shares) and sends it (U23). The client only shows it and never computes it.
   game-service reads the price through a function it is built with, `passivetree.ResetPrice` in
   production, so its tests can charge a non-zero price while the rate stays 0 *(charter default —
   reason: the charge path must be tested while it cannot be reached live)*.
   *(Amended 2026-12-02, review, N2: the level is the HUB world body's (`systems.Level`), the
   level the frame shows the price at, not the record's, which a run's grant can move past the
   body's while the member stands in town. The one price function is read both by the reset's
   check and by every world's serializer for `passive_reset_price` (U23), so the price shown is
   the price checked; a test's non-zero price shows on the wire too.)*
   *(Amended 2026-12-02, § Change: Reset price by points spent, P4: the price function takes the
   ranks held, and both readers price the HUB world body's ranks. The level is read for the log
   line only.)*

#### §U-B. The reset (character-service)

3. **A reset RPC, `ResetPassiveRanks`** (§API surface), carrying the member, the character and a
   **reset id** (a UUID, U10). Scoped by member like every other call: another member's, a deleted
   and an unknown character are NotFound (FS-BDA7X R1; R12's rule). A malformed id of any of the
   three is InvalidArgument.
4. **One transaction under the row lock** *(T7 — reason: a spend racing a reset must serialise)*:
   character-service locks the character row with the same `SELECT … FOR UPDATE` the spend takes
   (`repository.SpendPassivePoint`), records the reset id (U6), deletes every `passive_ranks` row of
   that character, and commits. A spend and a reset of one character are therefore decided one
   after the other, each on what the other left.
5. **Full reset** *(T2 — reason: a partial reset needs rules of its own)*: every rank of every node
   goes, the tier-3 tree ability (`t3`, FS-04EEA) and the specialization (`t6a`/`t6b`, FS-E1ZDG)
   with them. Points are derived from level (R7), so no points column changes. `GetCharacter` and
   `ListCharacters` then return no ranks, so the roster shows no specialization.
6. **Idempotent by the reset id** *(C1)*. A new migration (never an edit of an old one) adds
   `passive_resets`: `character_id` (FK to `characters`, cascading on a hard delete), `reset_id`,
   `cleared` (whether ranks were held), `reset_at`, keyed by (`character_id`, `reset_id`), as
   `experience_grants` keys a run's grant. The row is written in U4's transaction. *(charter
   default — reason: the charter allows a migration only if idempotency needs a record, and it
   does: without one, the same id sent again after the reset landed and the player spent again
   would wipe those ranks, and with a price it would be a second reset for one payment.)*
7. **A known reset id** answers OK with `applied = false`, deletes nothing, and answers the ranks
   the character holds now. A re-sent reset therefore never undoes a spend made after it.
   *(Amended 2026-12-02, review, S1: it answers `cleared` as it was recorded with the id
   (`passive_resets.cleared`), never worked out again from the ranks held now, so a re-send tells
   a reset of nothing (refunded, U15) from one that cleared ranks (charged) however the ranks moved
   since.)*
8. **Nothing held**: the id is still recorded (so it can never be replayed into a later wipe), and
   the answer is OK, `applied = true`, `cleared = false`, with no ranks. A reset that removed ranks
   answers `cleared = true` and no ranks.

#### §U-C. The charge (game-service orchestrates)

9. **game-service orchestrates** *(C2, charter default — reason: the precedent, ADR-0093, has the
   merchant in game-service debit the wallet through its own consumer-side interface and its
   `grpc/wallet` client, and the reset fits it on every count)*:
   - wallet-service's `Debit` and `Credit` take the member from the **forwarded bearer token** and
     name no account. game-service already holds each connected member's latest token on their
     record (`connectPlayer`, renewed by `renew_token.go`) and calls as them (`asMember`).
     character-service holds no token and would have to be handed one through its own RPC.
   - character-service has no wallet dependency today. Orchestrating there adds an outbound edge
     and makes the rank owner a payment coordinator; ADR-0083 keeps it the owner of ranks only.
   - game-service already makes the town and queue checks (U24), holds the price's input (the
     record's level) and answers the player, so the order "check, debit, reset, refund" is decided
     in one place.
10. **The reset id** *(C1; charter default — reason: C3's "re-send the same id" needs an id that
    outlives one server answer, and only the client holds the offer across a second press of
    [Yes])*: the client mints a UUID when the price card opens (U33) and sends it with every [Yes]
    of that card. game-service never mints one and refuses a malformed one. Its wallet key is
    `passive-reset:<character id>:<reset id>`, the character being the one in play, never the
    client's word. So the key is stable across every re-send of one reset (ADR-0009's load-bearing
    risk), and one member can never land on another's key in wallet-service's shared key space.
11. **The order** *(C1)*. After the refusals of U24 and the price check (U12), game-service:
    1. debits the price with that key, when the price is above 0 (U14);
    2. calls `ResetPassiveRanks` with the reset id;
    3. credits the price back with the same key when the reset failed definitely after a debit
       (U16).

    Nothing is reset before the debit succeeds. Each step is one call, never retried by the server
    (U17).
12. **The client's price is checked** *(C5)*. The action carries the price the client showed. If it
    differs from `ResetPrice` of the record's level, the reset is refused "The price has changed."
    and nothing is called.
    *(Amended 2026-12-02, § Change: Reset price by points spent, P4, P8, P9: it is checked
    against `ResetPrice` of the HUB body's ranks as that send finds them, on a first send and on a
    re-send alike.)*
13. **The debit's answers** (the outcomes of ADR-0096, read through the same error kinds the
    purchase uses):
    - success, `applied` true or false (a key already debited is a success): go on to the reset;
    - not enough available gold (FailedPrecondition, the key left unused): refused "Your purse is
      too light for this penance." Nothing changes;
    - no wallet, a refused call (Unauthenticated, InvalidArgument), or no wallet configured: a
      definite non-debit, refused "Could not reset. Try again." Nothing changes;
    - anything else (Unavailable, DeadlineExceeded, Aborted, Internal, the budget running out): the
      outcome is unknown. Nothing is reset, nothing is credited, the Warn "outcome unknown" line
      is written (U20), and the refusal is "Your purse did not answer. Try
      again." It never says nothing was taken (ADR-0096). A retry from the same card re-sends the
      same id, so a debit that did land is not taken twice (U16).
14. **Price 0 makes no wallet call** *(C1)*: no debit and no credit, only the reset. This is every
    reset today.
    *(Amended 2026-12-02, § Change: Reset price by points spent, P6, P7: no longer every reset.
    At rate 1 a price of 0 means no counted point is held: no rank at all is refused "Nothing to
    unlearn." before any call, and ranks under unknown ids alone reset free with no wallet call.)*
15. **The reset's answers after a debit**:
    - `applied`, `cleared`: the reset landed (U26);
    - `applied = false` (a re-send of a reset that already landed): a success, never refunded; the
      record takes the ranks answered (U26);
    - `applied`, `cleared = false` (character-service held nothing, a stale record): refunded (U16),
      the record emptied, and refused "Nothing to unlearn.";
    - NotFound or InvalidArgument: a definite failure, refunded (U16);
    - anything else (Unavailable, DeadlineExceeded, Internal): the outcome is unknown. **Not
      refunded** (a refund of a reset that did land would be a free reset); the Warn "outcome
      unknown" line is written (U20), and the refusal is "Could not reset. Try
      again." The same card's retry completes it: the debit is found already taken, and the reset
      lands or is found already landed.
    *(Amended 2026-12-02, review, S1/S2: `cleared = false` is refunded whether `applied` is true
    or false, since a known id answers the `cleared` it was recorded with (U7); `applied = false`
    with `cleared = true` is the success above. A NotFound or InvalidArgument is read as a
    definite failure, `types.ErrResetRefused`, not as the character not found. An unknown outcome,
    at any price, also re-syncs: one best-effort `GetCharacter` of the character's ranks, on a
    context of its own (3 s, detached, as the refund's), and the record and the HUB world body
    take what it answers, replaced (U26); unanswered, the Warn "Reset re-sync failed" line is
    written and they stay as they were until the next entry.)*
    *(Amended 2026-12-02, § Change: Reset price by points spent, P10, P11: after a debit, a
    stale record (`cleared = false`) is emptied only once its refund has landed. A reset of
    unknown outcome whose re-read answers no rank held is answered as landed: a success, nothing
    sent, nothing credited; only a re-read that answers ranks, or none that answers, is refused
    "Could not reset. Try again.")*
16. **The refund** *(C1)*: wallet-service's `Credit` of the price under the same key, as the
    member, on a context of its own (U27) so a spent budget never skips it. Landed (`applied` true
    or false), the refusal is "Could not reset. Your gold is returned." (or "Nothing to unlearn."
    for U15's stale record). Failed, the Warn "charged but not reset" line is written (U20), and
    the refusal is "Could not reset. Try again.": the same card's retry
    re-sends the id, the debit is found already taken, the reset fails the same way, and the credit
    is tried again. Every re-send of one id converges: charged at most once, refunded at most once,
    reset at most once.
    *(Amended 2026-12-02, review, S1: so that the stale record's refund converges too, at a price
    above 0 game-service refuses nothing as "Nothing to unlearn." before calling out (U24): a
    re-send runs the debit (found taken), the reset (found recorded, `cleared` as recorded) and,
    while `cleared` is false, the credit under the same key again. A re-send after a failed refund
    therefore retries the credit even though the record emptied, and a re-send after a spend in
    another tab still refunds a reset that cleared nothing. A known id that cleared ranks is never
    refunded.)*
    *(Amended 2026-12-02, § Change: Reset price by points spent, P6, P8–P10, P12: the credit is
    the amount that same send debited, never priced again. "Nothing to unlearn." is again refused
    before calling out at every price; a failed refund stays retryable because a stale record is
    left as it was until its refund lands, so the re-send is priced the same. A point spent
    between the two sends changes the price and the re-send is refused "The price has changed.":
    the refund is then not retried, an accepted gap (P12), so "a re-send after a spend in another
    tab still refunds" no longer holds.)*
17. **No server retries; the re-send is the retry** *(C3)*. game-service never retries a debit, a
    reset or a refund. v1 relies on the player re-sending the same id from the same card, both
    sides being idempotent. **Deferred, out of scope:** a pending-reset record and a polling
    worker that completes a reset whose debit landed while game-service crashed or the card closed
    before an answer (U19's gap).
18. **No hold, no ledger, wallet untouched** *(C4)*. No hold is placed, no ledger entry is written
    (a later charter has wallet emit every balance change to the ledger), and `wallet_holds` and
    wallet-service are not changed. game-service's own `grpc/wallet` client gains `Credit` (it has
    `Debit` only), with the same error kinds as its `Debit`. The reset reaches the two calls through
    a consumer-owned interface beside `PassiveResetter` (for example `ResetPurse`: `Debit`,
    `Credit`), which the same client implements.
19. **The accepted gap** *(C3)*: a debit that lands while the reset never runs (game-service
    restarts between the two, or the player closes the card or loses the page after an unknown
    answer) has taken gold for nothing. It is logged by its reset id (U13, U15, U20), as ADR-0093's gap is,
    for support to make good, until the deferred worker (U17) closes it. Today the price is 0, so
    the gap cannot open.
    *(Amended 2026-12-02, § Change: Reset price by points spent, P7, P12: the price is no longer
    0, so the gap can open live, and P12 adds the cases the owner accepted with it.)*

20. **Every stage of a priced reset writes one log line** *(owner, 2026-12-02 — reason: with no
    ledger entry (C4), the log is the only trace of a trade, and support must be able to follow one
    by its id and make it good)*. In the wandering merchant's format (`purchase.logged`,
    `game-service/internal/game/purchase.go`): one helper puts the same fields first on every line,
    `session_id` (the HUB world), `member_id`, `reset_id` (the key; the wallet key is derived from
    it, U10), `character_id`, `level`, `price`, then `stage` and the line's own fields. Never the
    bearer token. The stages:
    - Info "Reset charged" (`stage: charged`): the debit landed (`applied` true). There is no hold,
      so there is no separate reserved stage;
    - Info "Reset applied" (`stage: applied`): the reset landed, with `cleared`;
    - Info "Reset refused" (`stage: refused`, `reason`: U25's code, `error` when there is one), for
      every refusal of a priced reset, after U24's checks or after a wallet or reset answer;
    - Info "Reset re-sent with the same id" (`stage: resent`, `step`: `debit` or `reset`): the
      debit or the reset answered `applied = false`. This is the owner's "debit retried": the
      server never retries (U17), so the player's re-send of the same id is the retry, and it is
      seen here;
    - Info "Reset refunded" (`stage: refunded`, `applied` of the credit);
    - Warn "Reset outcome unknown" (`stage: outcome_unknown`, `step`: `debit` or `reset`, `error`):
      the gold may have been taken (U13) or the reset may have landed after the gold was taken
      (U15). Support checks the wallet's `debit:`-prefixed key and `passive_resets` for the id;
    - Warn "Reset charged but not reset" (`stage: charged_not_reset`, `why`, `error`): the debit
      landed, the reset failed for certain, and the refund did not land (U16). Support credits the
      price to the member, or the player re-sends the id from the same card.

    A reset at price 0 writes "Reset applied" and "Reset refused" with the same fields at Debug, as
    the spend logs its own, and no money stage.
    *(Amended 2026-12-02, review, N3/S2: "priced" is the server's price, never the client's word:
    a line is Info only when the server's price is above 0, and `price` is the server's price
    once it is known (from the character in play on; before, on a refusal out of town, the
    client's word, at Debug). Two stages join: Info "Reset re-synced" (`stage: resynced`, `ranks`)
    and Warn "Reset re-sync failed" (`stage: resync_failed`, `error`), for U15's re-read, at any
    price; "Reset re-sent with the same id" at `step: reset` carries `cleared`.)*
    *(Amended 2026-12-02, § Change: Reset price by points spent, P11, P13: every line also
    carries `points` after `stage`; "Reset applied" carries `resynced: true` when a re-read found
    the reset landed. At rate 1 every reset of a character holding points is priced, so Info.)*

#### §U-D. The reset over the game socket (game-service)

21. **The client resets with one inbound action, `reset_passive_tree`**, payload
    `{ reset_id, price }` *(T6, T10, C1, C5)*. Who resets is the connection's player (ADR-0079), and
    the character is their character in play. Only the Confessor's card sends it (U32). There is no
    other way in.
22. **Malformed payload** (a `reset_id` that is not a UUID, a `price` that is not a whole number
    of 0 or more): refused "Could not reset. Try again." with reason `failed`, nothing called.
23. **The price on the wire** *(T1)*: in the HUB world, `current_player` carries
    `passive_reset_price` (whole gold, U1) beside `passive_ranks` and `passive_points`. It is in the
    own frame only (ADR-0064), never on `other_players`, and left out in a field and a run, where
    nothing can be reset.
    *(Amended 2026-12-02, review, N2: from the server's price function, at the HUB world body's
    level, as the check reads it (U2).)*
    *(Amended 2026-12-02, § Change: Reset price by points spent, P4, P5: from the HUB world body's
    ranks, the `passive_ranks` of the same frame, not its level; it moves with every spend and is
    0 after a reset.)*
24. **Refusals, with nothing called** (as R17), in this order:
    - the record names no world, or a world other than the HUB world: "Paths are unlearned in
      town." (only a stale or modded client gets here; the Confessor stands in town);
    - the player is queued for a run *(T5 — reason: as the spend's R17, a queued run is built from
      the character queued)*: "Leave the queue to reset." In a party but not queued, the reset is
      allowed, and so it is while a party ready check is open, as a spend is. The queue unreadable:
      "Could not reset. Try again.";
    - the character in play holds no rank *(T4's server side)*: "Nothing to unlearn.";
    - the price differs (U12): "The price has changed."
    *(Amended 2026-12-02, review, S1: "Nothing to unlearn." is decided here at price 0 only, where
    no wallet is involved; at a price above 0 it is decided from character-service's answer
    (U15, U16). A record naming the HUB world with no body there to price it is refused "Could not
    reset. Try again." (`failed`).)*
    *(Amended 2026-12-02, § Change: Reset price by points spent, P6: "Nothing to unlearn." is
    again decided here at every price, on every send.)*
25. **Every refusal carries a reason code** beside its words, as a field refusal does
    (`payload: { message, reason }`), so the client knows whether a retry is the same reset (U34):
    `not_in_town`, `queued`, `nothing_held`, `price_changed`, `not_enough_gold`,
    `purse_unanswered` (U13's unknown outcome), `refunded` (U16's landed refund), `failed` (every
    "Could not reset. Try again.").
    *(Amended 2026-12-02, review, the wire contract: every refusal's payload also carries
    `reset_id`, the id it answers, beside `message` and `reason`:
    `{ action: "reset_passive_tree", error, payload: { reset_id, message, reason } }`, so the
    client matches a refusal to the card that sent it. A malformed payload whose id cannot be read
    carries an empty `reset_id`; one whose id reads but whose price does not carries that id.)*
26. **On success the reset takes effect at once** *(T6 — reason: as a spend, R20)*. Nothing is
    sent: the next state shows it.
    - **The record:** every copy of the member's record still playing that character
      (`everyRecordOf`, as `takePassiveRanks` walks them) takes the ranks character-service
      answered (empty for a fresh reset, U8; what is held now for a re-send, U7). They are
      **replaced**, never merged by higher rank (merging would keep every rank).
    - **The HUB world body:** the passive ranks component is replaced with the same ranks and
      `ApplyPassiveBonus` is run again, so every bonus the tree added comes off (R25–R27, V16). A
      maximum that falls caps its current value at the new maximum and never lowers it further, so a
      full bar stays full and nobody is wounded by a reset. HP never goes below 1. A Berserker's
      price is given back: max HP rises by it, and current HP is not raised (FS-E1ZDG §D R15–R17
      run backwards).
    - **The specialization's one-off changes are undone** (the inverse of `gainedSpecialization`,
      FS-E1ZDG §B R8): a Sellsword's parry-charge max goes back to the mercenary's 3, its charges
      capped there (§J R34). Every other specialization and the tree ability are read from the
      ranks cast by cast, so they go with the ranks.
    - A body in a field or a run is not touched (R24). Only the town reaches the Confessor.
27. **Off the loop, with budgets** *(charter default — reason: as the spend's R19, and a refund
    must never be cut short by the step before it)*: the reset runs off the message hub's loop. The
    queue read, the debit and the reset share one budget, `passiveResetTimeout`, **6 s**. The refund
    runs on its own **3 s** context, detached from the first. The client's wait (U34) is longer
    than both together.
28. **A member's passive writes run one at a time in game-service** (amends R20's merge; the ADR
    above). On one pod, a spend and a reset of the same member never overlap: each holds a
    per-member guard from reading the character in play to taking the answer, the reset's debit and
    refund included. Waiting for the guard counts against the waiter's own budget. So the record
    applies answers in the order character-service committed them, and a spend's answer decided
    before a reset can never put its ranks back after it. Two spends keep R20's higher-rank merge.
29. **The words are game-service's**, beside the spend's (`passive_spend.go`): "Paths are unlearned
    in town.", "Leave the queue to reset.", "Nothing to unlearn.", "The price has changed.", "Your
    purse is too light for this penance.", "Your purse did not answer. Try again.", "Could not
    reset. Your gold is returned.", "Could not reset. Try again." The action is added to the action
    metrics' known set (`components/metrics/prom.go`) and to `common/constants`, as
    `spend_passive_point` is.

#### §U-E. The Confessor (game-service map, game-client)

30. **The Confessor becomes a function NPC** *(T8 — reason: the established way to reach a hub
    function, FS-MRZH7)*. A new function, `confessor`, is added to `NPCFunction` and to the client's
    `NPCState["function"]`. He stays a fixed resident where he stands (in front of the chapel's
    dais, as placed by FS-R4MYX's latest Change), in his `confessor` look, his place, facing and
    telling unchanged. The fixed-resident map entry gains a function, his alone set. The town golden
    carries name and place only, so it does not change; the server test that holds fixed residents
    to function `""` excepts him by name. He takes FS-MRZH7's marker: the amber nameplate
    (`palette.markerFunction`) at 13 px and the existing generic sigil. There is no new baked art,
    and `folkLook` draws `folk_confessor` for function `confessor` (`FUNCTION_NPC_SHEETS`). Like the
    Quartermaster's (B0H2D R21), his marker shows over the chapel's roof while his body hides under
    it. FS-MRZH7 R9's clearance (no ambient quarter within a function NPC's talk range plus margin)
    holds for him, and its test covers every NPC with a function, fixed or not.
    *(Amended 2026-12-02, review: accepted that, as a function NPC with no glyph of his own, he
    also shows [FS-P0HSP](P0HSP-town-and-field-minimap.md) §C.14's lozenge on the town minimap
    (owner informed).)*
31. **His first card** *(T9)*: name "Confessor", role "Keeper of the chapel" (as now), and the
    line:

    > "The Spire wrote a path into you. I can unwrite it.\nKneel, and forget what you have learned."

    The choices are **[Unlearn my path]** (actionable) and **[Farewell]** (cancel). There is no
    [Listen] choice (the owner said no). It is an `NPC_DIALOGUE` entry keyed `confessor`, so his talk
    opens this card and no longer his four-passage telling (FS-R4MYX R34). Those passages stay in
    `townLines.ts` untouched *(T9: "his existing ambient lines are kept")*.
32. **Nothing spent** *(T4)*: with `passive_ranks` empty at the card's opening, [Unlearn my path]
    shows but is disabled. So it is when `passive_reset_price` is absent (a server that cannot
    reset).
33. **The second card** *(T3 — reason: the owner's words)*: [Unlearn my path] turns the page
    (`next`) to the Confessor saying only that it has a price, with the price on its own line below,
    apart from his words (a blank line between):

    > "Every path unlearned has its price."
    >
    > Price: 0 gold

    The figure is `passive_reset_price` as the card opens, written "Price: N gold". His line gives no
    warning about losing points or the specialization. The choices are **[Yes]** (actionable, the
    confirm sound, FS-WDM0X M12) and **[No]** (cancel register), and [No] turns back to his first
    card. **Opening this card mints the reset id** (U10); turning back and opening it again mints a
    new one.
    *(Amended 2026-12-02, § Change: Reset price by points spent, P14, P15: N is the points spent
    × 1, no longer 0. The card keeps the price it opened at with its reset id, and every [Yes] of
    it sends both.)*
34. **[Yes] sends one `reset_passive_tree`** with the card's reset id and the price it shows, and
    the card stays up, with [Yes] disabled while the reset waits (as `start_solo` waits, `stays` and
    `enabled`). A second press sends nothing. The wait ends on the first of:
    - a state whose `current_player.passive_ranks` is empty: the card closes and a notice reads
      **"Your points are returned."** *(T6)*;
    - a refusal on `reset_passive_tree`: the Confessor's second card is redrawn with the server's
      words under his line. For reason `failed` or `purse_unanswered`, [Yes] is enabled again and a
      press re-sends **the same reset id** (U17). For every other reason, [Yes] stays disabled and
      the player answers [No]. With the card closed, the words show as a notice;
      *(Amended 2026-12-02, owner check: `queued` and `not_in_town` also enable [Yes] for the same
      reset id. Both are refused before any debit, so the id is still unspent, and the queue panel's
      [Leave] sits outside the card: a player who leaves the queue as told must not find [Yes]
      held.)*
    - **10 s** with neither *(charter default — reason: a wait never sticks, and U27's budgets end
      first)*: the card closes with no notice and its reset id is dropped. The tree shows the truth
      from the state.
35. **A reset refusal is always claimed**: it never reaches the session's global error handler,
    which treats an unclaimed error as fatal (as the tree claims the spend's, `passiveTreeCommands`).
36. **Nothing else changes on success**: the tree overlay (R41), the character panel's Passives
    group (R44), `passive_points`, the ability bar's key 3 (`tree_ability_cost` absent, FS-Q18Q3),
    the nameplate title (FS-E1ZDG §K.41, `NameplateTitle.show` takes it down), the spec look and
    aura (FS-1J1CB, `SpecLooks.see` re-dresses to the base class sheet) all follow from the next
    state. The live loss of a specialization has never happened before (the V20 wipe came with a
    redeploy), so each of those gets a test that the loss shows from one state to the next.
    *(Amended 2026-12-02, § Change: Reset price by points spent, P16: one thing more does
    change: the gear overlay's gold line is read again when the reset lands.)*
37. **The tree overlay gets no reset button** *(T10)*. Only the Confessor resets.
38. **Copy lives with the client's other copy**: the Confessor's two cards in `HubScene.ts`'s
    `NPC_DIALOGUE` (or a module beside `townLines.ts`), the notice beside them. The refusal words are
    the server's (U29). Every new line is listed in U29, U31, U33 and U34.

### User Stories

1. As a player who regrets a build, I want to unlearn my whole tree at the Confessor, so that a bad
   choice is not for good.
2. As a player, I want the Confessor to stand out as someone who does something, so that I find the
   reset without being told.
3. As a player, I want to see what the reset costs before I agree, so that I'm never charged
   unawares.
4. As a player, I want the price on its own line, apart from his words, so that I can read it at a
   glance.
5. As a player, I want to say no and go back, so that opening the offer commits me to nothing.
6. As a player with nothing spent, I want the reset greyed out, so that I don't pay for nothing.
7. As a player, I want my points back the moment I agree, so that I can spend them again on the
   spot.
8. As a player, I want my specialization, its title and its look to go with the reset, so that I
   can pick again at level 20.
9. As a player, I want my stats and bars to drop without wounding me, so that a reset is safe.
10. As a queued player, I want to be told to leave the queue first, so that my run isn't built from
    a character I've just changed.
11. As a party member in town, I want to reset without leaving my party, so that I can rebuild
    between runs.
12. As a party member, I want to see a friend's title change when they reset, so that the party
    reads true.
13. As a player on a slow connection, I want one press of Yes to reset once, so that a double click
    does nothing more.
14. As a player, I want a failed reset to say so and leave me as I was, so that I can try again.
15. As a player who reset, I want the tree to show every point unspent when I open it, so that I can
    rebuild straight away.
16. As a player who spends and resets in quick succession, I want the result to be what the server
    saved, so that my tree never shows ranks I don't hold.
17. As a player, I want to be charged the price I was shown and no other, so that a price that
    moved under me is refused rather than taken.
18. As a player with too little gold, I want to be told so and keep my tree, so that nothing
    happens by halves.
19. As a player whose reset failed after the gold was taken, I want the gold back, so that I never
    pay for nothing.
20. As a player whose purse did not answer, I want pressing Yes again to finish the same reset, so
    that I am never charged twice for one reset.
21. As the owner, I want the price worked out from level, so that a fee can come later without a new
    flow.
22. As the owner, I want a paid reset built on the existing debit and credit, with no hold, so that
    the same shape serves every later instant trade.
23. As a developer, I want the reset under the same row lock as the spend, so that the two never
    interleave.
24. As a developer, I want the price in the shared package and on the wire, so that the client never
    computes it.
25. As a developer, I want every re-send of one reset id to converge, so that a lost answer is safe
    to retry.
26. As support, I want every reset whose outcome is unknown logged with its key, so that I can make
    a lost payment good.

### Acceptance Criteria

Price (common)
- [ ] `ResetPrice(level)` is level × `ResetGoldPerLevel` for levels 1, 10 and 20, and
      `ResetGoldPerLevel` is 0.
      *(Amended 2026-12-02, § Change: Reset price by points spent: replaced by that section's
      "Price (common)" criteria.)*

Persistence (character-service)
- [ ] A new numbered up/down migration creates `passive_resets`; no existing migration is edited.
- [ ] `ResetPassiveRanks` records the reset id and deletes every `passive_ranks` row of the
      character in one transaction under `SELECT … FOR UPDATE` on the character row. After it,
      `GetCharacter` returns no ranks and no specialization, and `passive_points` = `earned(level)`
      (DB test). It answers `applied = true`, `cleared = true`.
- [ ] The same reset id again, after a spend: `applied = false`, the spend's rank kept and answered,
      nothing deleted (DB test).
- [ ] *(Amended 2026-12-02, review)* A known reset id answers `cleared` as recorded: `false` for
      one recorded over nothing even after ranks were spent since, `true` for one that cleared
      ranks even with nothing held now (DB test).
- [ ] Nothing held: `applied = true`, `cleared = false`, the id recorded, nothing deleted; the same
      id again is `applied = false`.
- [ ] Another member's, a deleted or an unknown character is NotFound, with nothing recorded or
      deleted. A malformed reset id is InvalidArgument.
- [ ] A spend and a reset of one character run concurrently (DB test): the end state is one of the
      two orders, never both or neither half-applied.
- [ ] The `.proto` is edited and regenerated with `make gen`; the gowrap tracing decorator is
      regenerated, not hand-edited. No gateway or `openapi.yaml` change.

Socket and charge (game-service)
- [ ] In the HUB world with ranks held and price 0, `reset_passive_tree { reset_id, price: 0 }`
      calls character-service once and the wallet never. The next `current_player` carries
      `passive_ranks: {}` and `passive_points` = `earned(level)`, and the next `other_players` entry
      for them carries no `specialization`.
- [ ] Queued: refused "Leave the queue to reset." (`queued`), nothing called. In a party and not
      queued: allowed.
- [ ] In a field or a run: refused "Paths are unlearned in town." (`not_in_town`), nothing called.
- [ ] Nothing held at price 0: refused "Nothing to unlearn." (`nothing_held`), nothing called.
      *(Amended 2026-12-02, review: at a price above 0 it is not refused before calling out, U24.)*
      *(Amended 2026-12-02, § Change: Reset price by points spent, P6: refused before any call at
      every price.)*
- [ ] A malformed `reset_id` or `price`: refused "Could not reset. Try again." (`failed`), nothing
      called.
- [ ] A price differing from `ResetPrice(level)`: refused "The price has changed."
      (`price_changed`), nothing called.
      *(Amended 2026-12-02, § Change: Reset price by points spent: differing from `ResetPrice` of
      the ranks held.)*
- [ ] With a non-zero price (test price function), the debit is made once, as the member (their
      bearer token outgoing), keyed `passive-reset:<character id>:<reset id>`, before the reset; the
      reset only after it succeeds.
- [ ] Debit refused for gold: "Your purse is too light for this penance." (`not_enough_gold`), no
      reset, no credit.
- [ ] Debit refused definitely (no wallet, Unauthenticated, InvalidArgument, none configured):
      "Could not reset. Try again." (`failed`), no reset, no credit.
- [ ] Debit outcome unknown (Unavailable, DeadlineExceeded, Internal): "Your purse did not answer.
      Try again." (`purse_unanswered`), no reset, no credit, the Warn "outcome unknown" line.
- [ ] Debit answered `applied = false` (already taken): the reset goes ahead.
- [ ] Reset NotFound after a debit: credit under the same key, refused "Could not reset. Your gold is
      returned." (`refunded`). The credit failing: the Warn "charged but not reset" line, refused "Could not
      reset. Try again." (`failed`).
- [ ] Reset `cleared = false` after a debit: credited, record emptied, refused "Nothing to unlearn."
      *(Amended 2026-12-02, § Change: Reset price by points spent, P10: the record is emptied
      once the credit has landed.)*
- [ ] Reset outcome unknown after a debit: no credit, the Warn "outcome unknown" line, refused "Could not
      reset. Try again." (`failed`).
      *(Amended 2026-12-02, § Change: Reset price by points spent, P11: but a success when the
      re-read answers no rank held.)*
- [ ] *(Amended 2026-12-02, review)* A stale-record refund that failed is retried by the same id
      re-sent: the credit lands on the re-send, even with the record emptied; a re-send after the
      record gained ranks (a spend in another tab) still refunds; a known id answered
      `cleared = true` is never refunded. Charged once, refunded once.
      *(Amended 2026-12-02, § Change: Reset price by points spent, P10, P12: replaced by that
      section's "Priced per send" criteria. The credit lands on the re-send because the record
      was not emptied; a re-send after a spend is refused "The price has changed.")*
- [ ] *(Amended 2026-12-02, review)* A reset whose outcome is unknown, at any price, re-reads the
      ranks from character-service on its own 3 s context and the record and the HUB body take
      them; a re-read that fails writes the Warn "Reset re-sync failed" line and leaves them as
      they were.
- [ ] Reset `applied = false` after a debit: a success with no credit; the record takes the ranks
      answered. *(Amended 2026-12-02, review: with `cleared = true` as recorded; with
      `cleared = false` it is refunded, as above.)*
- [ ] The same reset id sent twice, the first answer lost after each step in turn (debit, reset,
      credit), ends charged at most once, reset at most once, refunded at most once (fakes holding
      their own dedup).
- [ ] Every stage of a priced reset writes U20's line, its fields first in the merchant's order
      (`session_id`, `member_id`, `reset_id`, `character_id`, `level`, `price`, `stage`): charged,
      applied, refused with its reason, re-sent, refunded, and the two Warns. A test reads the
      captured log of one priced reset end to end and finds every line by its `reset_id`; no line
      carries the bearer token.
- [ ] The refund runs on its own context: a reset that used up the 6 s budget is still refunded.
- [ ] The reset runs off the loop: a slow character-service or wallet does not delay another
      connection's messages (blocking fake, as the spend's test).
- [ ] The record's ranks are replaced, not merged: a record holding `r1`, `r2` and `ua1` holds none
      after.
- [ ] The HUB body: with Vitality ×3 (+15 max HP) at full HP, max and current both fall by 15; at
      10 HP of 165, it stays at 10 of 150; HP never ends below 1. A Berserker's max HP rises by its
      price, with current unchanged. A Sellsword's parry max returns to 3, charges capped.
- [ ] A spend whose call is in flight when a reset arrives: the reset waits for it (U28), and the
      record ends equal to what character-service holds (test with a gated fake).
- [ ] In the HUB world `current_player.passive_reset_price` is `ResetPrice(level)`. It is absent in
      a field and a run, and never on `other_players`.
      *(Amended 2026-12-02, § Change: Reset price by points spent: `ResetPrice` of the frame's
      `passive_ranks`.)*
- [ ] *(Amended 2026-12-02, review)* With a non-zero test price, the wire shows it, and the price
      shown is accepted even after the record's level has moved past the HUB body's (one price
      function, one level).
      *(Amended 2026-12-02, § Change: Reset price by points spent: one price function, one set of
      ranks, the HUB body's; a level that moves does not move the price.)*
- [ ] *(Amended 2026-12-02, review)* A line's level and `price` are the server's price: a claimed
      price above a server price of 0 logs at Debug with `price=0`; a claimed 0 under a price
      above 0 logs at Info with the server's price.
- [ ] *(Amended 2026-12-02, review)* Every `reset_passive_tree` refusal's payload carries
      `reset_id`, the id it answers; an id that cannot be read is answered empty.
- [ ] `reset_passive_tree` is a known action in the action metrics.
- [ ] wallet-service, the ledger, the marketplace and the gateway have no change in the diff.

Confessor (game-service map)
- [ ] The Confessor's NPC carries function `confessor` and appearance `confessor`, at his current
      place. Every other fixed resident's function is still `""`. The town golden is unchanged.
- [ ] FS-MRZH7's clearance test covers him (every NPC with a function).

Client
- [ ] He draws with the amber function nameplate and the generic sigil, in `folk_confessor`. His
      marker shows over the chapel's closed roof.
- [ ] Talking to him opens U31's card: his role, his line, [Unlearn my path] and [Farewell], and no
      [Listen].
- [ ] With `passive_ranks` empty, or `passive_reset_price` absent, [Unlearn my path] is disabled.
- [ ] [Unlearn my path] turns to U33's card: his line, then "Price: 0 gold" on its own line, then
      [Yes] [No]. [No] turns back to the first card. Each opening of it mints a new reset id.
- [ ] [Yes] sends one `reset_passive_tree { reset_id, price }` with the price shown, and a second
      press sends nothing. A state with empty ranks closes the card and shows "Your points are
      returned." A refusal shows its words; after `failed`, `purse_unanswered`, `queued` or
      `not_in_town` [Yes] re-sends the same reset id, after any other reason it stays disabled. After 10 s with neither, the card
      closes.
- [ ] A refused reset never reaches the global fatal handler.
- [ ] From one state to the next after a reset: the tree overlay (open or reopened) shows no ranks
      and every point unspent, the Passives group empties, key 3's slot goes, and the nameplate
      title, spec look and aura go on the player and on how others see them.
- [ ] The tree overlay has no reset control.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence` and `npx tsc --noEmit` green.
- [ ] Browser check (HITL, the owner): in town, talk to the Confessor, reset a character holding a
      specialization, and watch the tree, the stats, the title and the look; a second browser in
      the party sees the title go.
      *(Amended 2026-12-02, § Change: Reset price by points spent: the price read, the gold taken
      and the gold line are checked in that section's browser check.)*

### Edge States

- **Reset while queued:** "Leave the queue to reset." Nothing called. Leaving the queue and asking
  again works.
- **Mid-spend race** (a spend from the tree and a reset in quick succession, or two tabs):
  game-service runs them one at a time per member (U28), and character-service's row lock orders
  them across pods (U4). Whichever is second is decided on what the first left: a spend after the
  reset is checked against empty ranks (usually allowed for `r1`, otherwise "Not reachable yet"). A
  spend answered before the reset never lands back in the record after it. The record ends equal
  to character-service's truth. A spend that waits out a paid reset's debit can run out of its own
  3 s and be refused "Could not save the point. Try again."
- **Nothing spent:** [Unlearn my path] disabled (U32). A stale or modded client that sends it
  anyway hears "Nothing to unlearn." If game-service's record held ranks but character-service had
  none (a stale record), the reset answers `cleared = false`, any debit is refunded, and the record
  empties.
- **character-service down or slow:** "Could not reset. Try again." within the 6 s budget. With a
  price, the debit has been taken and is not refunded (the reset may have landed); [Yes] re-sends the
  same id and finishes it. *(Amended 2026-12-02, review: at any price the ranks are re-read once,
  on their own 3 s, so a reset that did land shows; unanswered, the Warn "Reset re-sync failed"
  line, and the record stays until the next entry.)*
- **wallet-service down or slow (price above 0):** "Your purse did not answer. Try again." Nothing
  reset. [Yes] re-sends the same id: the debit is taken at most once.
- **Not enough gold:** "Your purse is too light for this penance." Nothing changes. [Yes] stays
  disabled; [No] and a later offer start afresh.
- **The refund fails:** the Warn "charged but not reset" line (U20); "Could not reset. Try again." A re-send
  tries the credit again under the same key, so it is refunded at most once. *(Amended
  2026-12-02, review: this holds for the stale record too, the record emptied or gained ranks
  since, since at a price above 0 nothing is refused as "Nothing to unlearn." before the calls.)*
  *(Amended 2026-12-02, § Change: Reset price by points spent, P10, P12: it holds for the stale
  record because that record is left as it was until the refund lands; it does not hold once a
  point was spent in between.)*
- **Double Yes press:** the second press sends nothing while the first waits (U34). A duplicate that
  reaches the server anyway carries the same id: the debit is found taken, and the reset is found
  landed (`applied = false`, the ranks answered), so nothing is charged or wiped twice. It never
  wipes a spend made after it (U7, U28).
  *(Amended 2026-12-02, § Change: Reset price by points spent: the first send having landed, the
  duplicate finds no rank held and is refused "Nothing to unlearn." with nothing called.)*
- **A modded client replays an old reset id later:** its debit is found already taken (nothing
  charged), and its reset is found already applied (nothing wiped). It cannot borrow another
  member's key, since the key is built from the character in play (U10).
- **A reset, then the tree opened at once:** the card closes only on the state that shows no ranks,
  so the tree opened after it draws every point unspent. Opened during the wait (P), it draws the
  old ranks until that state, then redraws live (R41).
- **A party member watching:** on the next state, their `other_players` entry drops
  `specialization`. The title line comes down, the spec look re-dresses to the base class sheet
  (the base is resident, ADR-0059) and the aura goes. The party panel is untouched (it shows no
  spec, FS-E1ZDG N7).
- **A reset during a party ready check:** allowed (U24). The run seats from the record as it stands
  when the run is built.
- **The Sellsword at 5 charges:** max back to 3, charges capped at 3.
- **Low HP at the reset:** current HP is capped at the new max, never lowered further and never
  below 1 (U26).
- **Reset at level 1:** nothing can be held, so [Unlearn my path] is disabled.
- **Disconnect while waiting:** the reset either landed or not. The next entry reads the truth from
  character-service, and the card is gone with the scene, its reset id with it. A debit that landed
  without its reset is U19's gap, logged.
- **game-service restarts between the debit and the reset:** U19's gap, logged by nobody on that
  pod; the deferred worker (U17) is what closes it. Cannot happen at price 0.
  *(Amended 2026-12-02, § Change: Reset price by points spent: it can happen now, the price
  being above 0.)*
- **Character deleted mid-session:** NotFound, answered "Could not reset. Try again." (price 0), or
  refunded and "Could not reset. Your gold is returned." (price above 0).
- **The Confessor's card open when a spend lands elsewhere** (another tab): the card is not rebuilt
  while up (FS-NSV3D's rule). [Yes] still resets everything held at the time it is decided.
- **The price changes while the card is open** (a run's level grant landing in town; a retune needs
  a redeploy): the card shows the price as it opened, [Yes] is refused "The price has changed.", and
  [No] then [Unlearn my path] shows the new price. With the rate at 0, nothing differs.
  *(Amended 2026-12-02, § Change: Reset price by points spent: the price changes with a point
  spent, not with a level.)*

### API surface

No HTTP endpoint, gateway or OpenAPI change, and no wallet-service change. Shapes only; meanings are
in § Requirements.

| Op | Surface | Request | Response | Errors |
|---|---|---|---|---|
| reset-passive-ranks | gRPC `CharacterService.ResetPassiveRanks` (new) | `member_id`, `character_id`, `reset_id` (UUID) | `applied` (bool: false for a reset id already recorded), `cleared` (bool: false when nothing was held; for a known id, as recorded *(Amended 2026-12-02, review)*), `passive_ranks` (repeated `PassiveRank`: held after) | NotFound (character, scoped by member); InvalidArgument (malformed ids); Unavailable (database) |
| debit | gRPC `WalletService.Debit` (existing, unchanged) | `amount` = the price, `idempotency_key` = `passive-reset:<character id>:<reset id>`; member from the forwarded token | `applied` | FailedPrecondition (not enough available gold, key unused); NotFound (no wallet); as ADR-0093 |
| refund | gRPC `WalletService.Credit` (existing, unchanged) | the same amount and key; member from the forwarded token | `applied` | as ADR-0044 |
| reset | WS inbound `reset_passive_tree` (new) | `{ reset_id: string (UUID), price: int (gold, ≥ 0) }` | none on success (next state); refusal `{ action, error, payload: { reset_id, message, reason } }` (`reset_id` *Amended 2026-12-02, review*: the id answered, empty when unreadable) | the words of U24, U13, U15, U16 and U22; `reason` ∈ U25's codes |
| own state | WS `current_player` (additive, HUB world only) | — | `passive_reset_price: int` (gold) | — |
| NPC | WS `NPCState.function` (additive value) | — | gains `confessor` | — |

The `.proto` is edited and regenerated with `make gen` in `game-server/common`, never hand-edited.

### Out of Scope

- A partial reset (one node, one side, or the specialization alone), and a cost per node.
  *(Amended 2026-12-02, § Change: Reset price by points spent: a price per point spent is now
  in scope; a price that differs by node is not.)*
- A reset button on the tree overlay, or a reset anywhere but the Confessor.
- A wallet hold, any new wallet RPC, any wallet-service or `wallet_holds` change, and a ledger
  entry (C4).
- A pending-reset record and a polling completion worker for a debit that landed without its reset
  (C3, deferred; U17, U19).
- Server-side retries of the debit, the reset or the refund (U17).
- Carrying an unanswered reset id across a closed card, a reconnect or a reload.
- The instant-trade ADR (C6): named as a candidate, not written here.
- Raising the rate above 0: a later tuning change.
  *(Amended 2026-12-02, § Change: Reset price by points spent: done there, with the rule
  changed from per level to per point.)*
- New baked art, a bespoke sigil, or a new Confessor look.
- A warning on the card about losing points or the specialization.
- A cooldown or limit on resets.
- Any HTTP, gateway, OpenAPI, marketplace or ledger change.
- Any change to the spend rule, the tree's shape, node ids or numbers.
- Any change to the Confessor's place, facing, look or telling text, or to any other NPC.

## Change: Reset price by points spent
Status: shipped
Date: 2026-12-02

> Charter "重置費用依已點天賦", approved by the owner 2026-12-02. Every decision below is the
> owner's (quoted, or dated), a **(charter default, Dn)** with its reason, or a **(promotion
> default)** this promotion had to settle to make a charter default testable, with its reason. His
> asks, in his words: 「現在就規劃重置的費用吧根據已點的天賦增加費用 先象徵性的每點1元有金錢流程」 and
> 「專精也是點數」; and on the two questions the promotion raised, 2026-12-02: 「好 A 金幣也一起更新」
> (game-service remembers no amount between sends, P8–P12; the gear panel's gold is read again
> when a reset lands, P16).
>
> **What this changes in § Change: A reset at the Confessor.** U1 and U2 (the price is no longer
> level × a rate of 0), U12 and U23 (what the price is worked out from), U14 ("this is every reset
> today"), U15 (when a stale record empties, and what a re-read that finds no rank means), U16
> (how a failed refund is tried again), U19 (the gap can now open), U20 (one more field), U24
> (when "Nothing to unlearn." is decided), U33 (the figure), U36 (the gold line), and the
> criteria, edge states and out-of-scope lines that rest on them. Each carries a note
> *(Amended 2026-12-02, § Change: Reset price by points spent …)*; the text it amends stays as
> written. **Unchanged:** the reset itself (U3–U8, character-service, `passive_resets`), who
> orchestrates (U9), the reset id and the wallet key (U10), the order debit → reset → credit (U11),
> the debit's answers and words (U13), no server retries (U17), no hold and no ledger (U18), the
> socket action and its payload (U21, U22), the reason codes (U25), what a landed reset does (U26),
> the budgets (U27), the guard (U28), the words (U29), the Confessor and both cards' copy
> (U30–U35, U37, U38).
>
> **ADR.** [ADR-0112](../adr/0112-a-resets-price-is-the-points-held-priced-afresh-on-every-send.md)
> amends [ADR-0110](../adr/0110-passive-ranks-fall-at-a-reset-and-game-service-serialises-a-members-passive-writes.md)
> Decision 4 (the price is computed from the points held, not the level) and Decision 3's refund
> clause (the credit is the amount that same send debited).
>
> **Lanes.** The charter names every server piece, so none of it is taken on by inference:
> `game-server/common/passivetree` (the price), game-service (the reset's pricing and flow, the
> serializer). The client's part is the Confessor's card and the gear panel's gold line
> ([FS-7TGZ3](7TGZ3-gold-in-the-gear-overlay.md), which gets a stub pointing here). **Not
> touched:** wallet-service, character-service, any `.proto`, any migration or table, the
> api-gateway, OpenAPI, the ledger. No completion worker.
>
> **Vocabulary** pending via `domain-model`: *reset price* is redefined (points spent × a per-point
> rate; `game-service/CONTEXT.md` still says level × `ResetGoldPerLevel`), and *points spent*
> joins *unspent points*.

### Summary

Unlearning the tree now costs one gold for every point spent in it: a character holding 12 points
reads "Price: 12 gold" on the Confessor's card, and [Yes] takes 12 gold from the purse. Every rank
of every node is one point, the tree ability and the specialization included. Level no longer
enters the price. The money flow is the one already built (debit, reset, credit back if the reset
certainly failed), now live for the first time because the price is no longer 0. Every send is
priced afresh from the points held then, and a refund is the amount that same send debited. When
the reset lands, the gold under the bag is read again.

### Facts this change rests on

Verified 2026-12-02 on `feat/hub-reset-price-by-points` (cut from main 706e411e). Paths are from
the repo root.

- **The price today.** `game-server/common/passivetree/reset.go:6` is
  `const ResetGoldPerLevel int64 = 0`, and `:11-13` is `ResetPrice(level int32) int64`, level ×
  that rate. Its test (`reset_test.go`) pins the rate at 0.
- **How points are counted.** `common/passivetree/spend.go:12-24`: `Unspent` takes from
  `Earned(level)`, for each held node the definition knows, `min(rank, MaxRank)`; an unknown or
  retired id costs nothing. There is no function that answers the points spent on their own.
- **Where a reset is priced.** `game-server/game-service/internal/gameserver/passive_reset.go:65-83`:
  `resetPricing` holds a `func(level int32) int64`; `server.go:223` builds it with
  `passivetree.ResetPrice`. `passive_reset.go:276-280` prices at the HUB world body's level
  (`townLevelOf` → `Session.SeatedLevel`, `internal/game/session.go:1912-1925`). `:299-302` refuses
  a shown price that differs. `:296-298` is the price-0 branch: "Nothing to unlearn." is decided
  before any call only when the price is 0.
- **The charge reads one price per send.** `passive_reset.go:193-195` `walletKey` is
  `passive-reset:<character id>:<reset id>`. `:404-424` `chargeReset` debits `reset.price`.
  `:436-450` `refundReset` credits `reset.price`, and returns without a call when it is 0
  (`:437-439`). `reset.price` is set once, at `:280`, before the debit; nothing sets it again in
  the send, and nothing carries an amount from one send to the next.
- **The stale record is emptied before its refund.** `passive_reset.go:309-316`: on
  `cleared = false` the record takes the ranks answered (`takeResetRanks`, none) and only then is
  the credit tried. If that credit fails, the record holds no rank.
- **The unknown outcome.** `passive_reset.go:354-359` and `:380-395`: a reset of unknown outcome
  re-reads the ranks once, the record and the HUB body take them, and the send is refused "Could
  not reset. Try again." whatever was read.
- **The price on the wire.** `game-service/internal/serializer/state_serializer.go:28`, `:39-51`
  (`PricingResets`, `resetPriceAt(level)`) and `:1181-1189` (`passiveState`): in the HUB world the
  own frame's `passive_reset_price` is the price function at the body's level. The same function
  already has the body's ranks in hand (`ranks := systems.PassiveRanks(entity)`, `:1182`), which it
  sends as `passive_ranks`. `server.go:302` hands every world's serializer `s.resetPrice.at`.
  `internal/types/messages.go:234-238` is the field.
- **The record and the body hold the same ranks.** A spend merges into the record and then the
  HUB body (`takePassiveRanks`, `passive_spend.go`); a reset replaces both (`takeResetRanks`,
  `passive_reset.go:459-474`).
- **The card.** `game-client/src/scenes/HubScene.ts:2482-2491` (`seePassives`) reads
  `passive_reset_price` from every own state, and is where a landed reset is seen (the card
  closed, "Your points are returned."); `:2498-2502` (`offerReset`) opens the price card at the
  price the last state said. `game-client/src/ui/passiveResetCommands.ts:83` and `:108-110`: an
  offer fixes its reset id and its price together as the card opens; `:116-122` every [Yes] of
  that card sends that id and that price. `game-client/src/scenes/confessorCards.ts:21` writes
  "Price: N gold" for any N. `game-client/src/types/gameState.ts:256-261` is the field.
- **The gold line.** `game-client/src/ui/purse.ts:72-93`: `PurseReader.refresh()` is the one read,
  `GET /api/wallet/account`, drawn on the gear overlay's shelf. `game-client/src/ui/HubGear.ts:384`
  reads it on every open, and `:407-409` `refreshPurse()` reads it again open or closed.
  `game-client/src/ui/gearPieces.ts:52-55` calls that after a mailbox Take that carried gold, by
  watching a counter in the mailbox store (FS-7TGZ3 R9). Nothing reads it after a reset.
- **What wallet does with a known key and another amount.**
  `game-server/wallet-service/internal/account/usecase/debit_usecase.go:78-87`: a key already
  marked answers `applied = false` and moves nothing; the amount of the call is not compared with
  anything. `internal/account/repository/processed_activity_repository.go:22-26`: only the key is
  stored, never the amount. `credit_usecase.go:85-94` is the same for a credit. An amount of 0 or
  less is refused before the key is marked (`debit_usecase.go:66-68`, `credit_usecase.go:73-75`).
  game-service's adapter passes the amount and key through and returns `applied`
  (`game-service/grpc/wallet/client.go:64-73`, `:85-94`). So the first debit's amount stands, and
  nothing outside the send that made it can say what it was.

### Requirements

Numbered 1–17 below and cited as **P1–P17**, apart from the work order's R, and the earlier
Changes' V, L and U.

#### §P-A. The price (common/passivetree)

1. **Points spent** *(owner: 「根據已點的天賦增加費用」, 「專精也是點數」)*. `passivetree.Spent(held)`
   is the points a character has put into the tree: every rank of every node the definition knows
   counts one point, a node counting at most its max rank. It is the same count `Unspent` takes
   from the points earned (R7, V8), so a retired or unknown id counts nothing. The tree ability
   (FS-04EEA) and the specialization pick (FS-E1ZDG) are nodes like any other and count their one
   point each.
2. **The price is points spent × a per-point rate** *(owner: 「先象徵性的每點1元」)*.
   `passivetree.ResetPrice(held)` = `Spent(held)` × `ResetGoldPerPoint`, in whole gold.
   `ResetGoldPerPoint` is one named constant in `passivetree`, **1**. This FS names it as the
   tunable: a later change of its value alone is `Tunes FS-8RZ51` (but see P12 before raising it).
3. **Level leaves the price** *(charter default, D2 — reason: two rules for one price would be
   pointless)*. `ResetGoldPerLevel` and `ResetPrice(level)` are removed, not kept beside the new
   rule. Nothing reads the level to price a reset.

#### §P-B. Pricing a reset (game-service)

4. **One function, one set of ranks** (U2's and U23's rule, kept). game-service is built with a
   price function that takes the ranks held, `passivetree.ResetPrice` in production, and both the
   reset's check and every world's serializer read it, so its tests can swap another in. Both price
   the **HUB world body's ranks**, the ranks the frame sends as `passive_ranks`, so the price shown
   is the price checked. The body's level is still read for the log line (U20), never for the
   price.
5. **The price on the wire follows the points held, live** *(charter default, D7 — reason: the
   price is a function of the ranks, and the frame already carries the ranks)*. In the HUB world
   `current_player.passive_reset_price` is `ResetPrice` of the body's ranks in that same frame:
   the first state after a spend lands in town carries the higher price, and the first state after
   a reset carries 0. It stays the own frame's alone, absent in a field and a run (U23).
6. **Nothing spent is refused before any call** *(charter default, D3 — reason: as today, and with
   the price worked out from the ranks a price above 0 can no longer meet an empty record)*. A
   reset of a character in play that holds no rank is refused "Nothing to unlearn."
   (`nothing_held`) with no wallet call and no reset call, on every send, whatever the rate. This
   withdraws U24's amendment "at a price above 0 it is decided from character-service's answer";
   P10 is what keeps a failed refund retryable without it. Ranks held that count no point (only
   ids the definition no longer knows) are not "nothing": the reset goes ahead at price 0 with no
   wallet call (U14).
7. **The money flow is the one already built, unchanged** *(owner: 「有金錢流程」; D4)*. U11's order
   (idempotent debit keyed `passive-reset:<character id>:<reset id>` when the price is above 0 →
   `ResetPassiveRanks` under the reset id → credit under the same key only after the reset failed
   for certain or cleared nothing), U13's debit answers, U17's no server retries, U18's no hold and
   no ledger entry, U27's budgets and U28's guard all stand as written. Not enough gold is U13's
   refusal, "Your purse is too light for this penance." (`not_enough_gold`), nothing debited and
   nothing reset *(charter default, D6)*. What changes is that the price is no longer 0: **gold
   now moves on every reset of a character holding points**, and U19's accepted gap can open.
   *(Amended 2026-12-02, review, S1: a reset **refused for certain** (`ErrResetRefused`) is
   credited only when **this send's own debit answered `applied = true`**. When the debit
   answered `applied = false` (the key was taken by an earlier send) and the reset is refused,
   nothing is credited: the send is refused "Could not reset. Try again." (`failed`), words that
   stay true since this send took nothing, and one Warn line is written in the reset's format,
   "Reset refused on a re-sent id, not refunded", stage `refused_not_refunded`, with `why` and
   `reset_error`. Without this rule a credit could be paid with no debit behind it (P12). The
   stale record's credit (`cleared = false`, P10) is not under this rule: it is what the re-send
   exists to retry, and it can only ever give back a debit whose reset cleared nothing.)*

#### §P-C. Priced per send (game-service)

8. **A send is priced once, and its refund is what it debited** *(charter default, D5 — reason:
   after a reset the points are 0, so a price worked out again would refund 0)*. A send works its
   price out once, under the member's guard, before the debit. That one figure is what the shown
   price is checked against (U12), what the debit carries and what a credit in the same send
   carries. Nothing between the debit and the credit prices the reset again, whatever happened to
   the record or the HUB body in between. game-service keeps nothing about a reset id from one
   send to the next *(owner, 2026-12-02)*.
9. **A re-send is priced afresh from the points held now** *(owner, 2026-12-02; D8)*. The same
   reset id sent again is a send like any other: town, queue, nothing held, then the price of the
   ranks held now against the price shown. It converges because the points say what the reset
   did:

   | What the earlier send left | Points now | The re-send |
   |---|---|---|
   | the debit's outcome unknown, nothing reset | as they were | Same price. The debit is found taken, or taken now (once either way), then the reset. |
   | the reset failed for certain, the refund landed or failed | as they were | Same price. The debit is found taken, the reset fails the same way, and the credit is found given or given now: refunded once. *(Amended 2026-12-02, review, S1: the re-send's debit answers `applied = false`, so its refused reset is not credited (P7). A refund that landed stays landed; one that failed is not tried again and stays out, logged: P12.)* |
   | a stale record, the refund failed (P10) | as they were | Same price. The debit is found taken, the reset is found recorded `cleared = false`, the credit is given now and the record empties: "Nothing to unlearn." |
   | the reset's outcome unknown, the re-read failed or still found ranks | as they were | Same price. The debit is found taken; the reset lands, or is found landed (`applied = false`, `cleared = true`): a success. |
   | the reset landed (answered, or found landed by the re-read, P11) | none | "Nothing to unlearn." (`nothing_held`) before any call. Nothing is charged or wiped twice. |
   | any of the first four, and a point was spent since | more | P12: "The price has changed." (`price_changed`), nothing called. |
10. **A stale record is emptied only once its refund has landed** *(promotion default — reason:
    with no amount remembered, the record's ranks are the only thing that prices the re-send; if
    they were emptied first, as today, a failed refund could never be tried again, which is the
    fault the review's S1 amendment closed)*. When character-service answers `cleared = false`
    after a debit, game-service credits first. Landed: the record and the HUB body take the ranks
    answered, and the refusal is "Nothing to unlearn." (U15). Failed: the record and the body are
    left as they were, the Warn "charged but not reset" line is written, and the refusal is "Could
    not reset. Try again." (U16); the same id re-sent is priced the same, reaches the credit again
    and then empties the record. At price 0 nothing is owed and the record empties at once.
    *(Amended 2026-12-02, review, S1: this credit is paid whether this send's debit answered
    `applied` true or false; P7's rule for a refused reset does not reach it. Checked: under one
    wallet key the credit lands once, and character-service answers `cleared = false` for an id
    only when that id's reset cleared nothing, so the one credit only ever gives back a debit
    that bought nothing. A player alone cannot reach a credit here with no debit behind it; the
    amount can differ from the amount debited only after a wallet failure and a spend, which is
    P12's modded-client gap.)*
11. **A reset of unknown outcome whose re-read finds no rank has landed** *(charter default, D9 —
    reason: today the card says "Could not reset. Try again." and the retry then says "Nothing to
    unlearn." for a reset that did clear the tree, `passive_reset.go:296-298`; with the price from
    points that would be every paid reset whose answer was lost)*. After U15's re-read:
    - it answers **no rank held**: the send is answered as a reset that landed. Nothing is sent;
      the record and the HUB body are empty, the next state closes the card with "Your points are
      returned.", and nothing is credited. Ranks only fall at a reset (ADR-0110 Decision 1) and
      the record held some when the send was priced, so a reset took them. "Reset applied" carries
      `resynced: true`, after the Warn "outcome unknown" line, which stays;
    - it answers **ranks held**, or **does not answer**: as U15 says, refused "Could not reset.
      Try again." (`failed`), and the same id re-sent converges by P9.

    So after a landed-but-unanswered reset no card is left saying "Try again" over an empty tree,
    and "Nothing to unlearn." is only ever heard by a send that arrives after the reset was
    answered as landed (a duplicate), which is true. This needs nothing remembered. The one case
    it reads wrongly is a stale record whose reset is also unanswered: the tree was already empty
    at character-service, the debit is kept and nothing says so to the player. It is logged (the
    Warn line, with the price) and belongs to P12's accepted gaps.
12. **The accepted gaps** *(owner, 2026-12-02: accepted at 1 gold a point; storing the amount
    beside the reset id is the fix when the rate is raised)*. Wallet keeps a key, never its amount
    (Facts), and game-service remembers nothing, so:
    - **Honest client.** A debit landed, its reset failed or is unknown and no refund landed (it
      failed, or the outcome was unknown so none was tried), and the player spends more points
      before pressing [Yes] again. The re-send is refused "The price has changed."; the player
      takes a new card and a new id and is debited again, at the new price. The first debit stays
      out: U19's gap, logged by its reset id with its amount (U20), for support to make good.
    - **Modded client.** The same old id re-sent at the new shown price passes the price check;
      wallet answers the known key `applied = false` whatever the amount, so the reset clears the
      larger tree for the first amount. If that reset then fails for certain, the credit is the
      new amount, not the one debited.
    - **Stale and unanswered** (P11): a debit kept for a tree character-service already held
      empty.

    None can be caused by the player alone: each needs a wallet or character-service failure
    first. At 1 gold a point the most any of them moves is the points a character can hold.

    *(Amended 2026-12-02, review, S1: the sentence above was wrong as first built. A player
    alone could turn an old reset id whose reset had landed and been paid for into a credit with
    no debit behind it: spend points again, soft-delete the character over REST while its body
    is still seated in town (character-service then answers the reset NotFound, a certain
    refusal, and the HUB body keeps its ranks), and re-send the old id at the price now shown.
    The debit answered `applied = false`, the reset was refused, and the price was credited;
    once for each old landed id. P7's amendment closes it: a refused reset is credited only on
    this send's own `applied = true` debit. With that rule the sentence holds. The rule adds one
    accepted gap (coordinator, 2026-12-02):*
    - ***Refused, the refund failed, re-sent.*** *A debit landed, the reset was refused for
      certain, the credit failed, and the same id is re-sent: its debit answers `applied = false`,
      so the refused reset is not credited again. The gold stays out, logged by the Warn
      "charged but not reset" line of the first send and the "refused on a re-sent id, not
      refunded" line of each re-send, for support to make good. It needs a character that is
      not found and a wallet failure together.)*
13. **The log says what the price was worked out from** *(promotion default — reason: support
    reads a reset's lines to make a payment good, U20, and the price no longer follows from the
    level on the line)*. U20's leading fields stand, in the same order. Every line also carries
    `points`, the points counted on the HUB body at that send, after `stage`. At rate 1 every
    reset of a character holding points is a priced reset, so its lines are Info.

#### §P-D. The card and the gold line (game-client)

14. **The card shows the price the state says as it opens** (U33, kept). The figure on "Price: N
    gold" is `passive_reset_price` of the last state as the price card opens, so a point spent in
    town and then [Unlearn my path] shows the higher price *(charter default, D7)*. The client
    never works a price out.
15. **One card, one reset id, one price** *(promotion default — reason: a card is not rebuilt
    while up, FS-NSV3D's rule, and a re-send that is to find its debit already taken must carry
    the price that debit carried)*. An open price card keeps the price it opened at, though the
    state's price moves under it: every [Yes] of that card sends the same reset id and the same
    price. A card whose price went stale is refused "The price has changed." (P9, P12), and [No]
    then [Unlearn my path] shows the new price under a new id.
16. **The gold line is read again when a reset lands** *(owner, 2026-12-02: 「金幣也一起更新」)*.
    On the state that ends a waiting reset as landed (the one that closes the card with "Your
    points are returned.", U34), the hub's gear overlay reads its purse line again, open or
    closed, as it does after a mailbox Take that carried gold (FS-7TGZ3 R9): the same read,
    `GET /api/wallet/account` through the overlay's purse reader (`HubGear.refreshPurse`). No new
    endpoint, no new socket message, and the reset card shows no gold itself. A read that fails
    shows "—" as any other (FS-7TGZ3 R12). A refusal reads nothing again: a refund puts the total
    back where the line already has it.
17. **Nothing else changes on the client.** The copy (U31, U33, U34), the reasons a retry re-sends
    the same id for (U34), the 10 s wait, the claim of every refusal (U35) and [Unlearn my path]
    being disabled with no rank held or no price on the wire (U32) stand as written.

### User Stories

1. As a player, I want the reset to cost more the more I have put into the tree, so that the
   price fits what I am taking back.
2. As a player, I want to read the exact price before I agree, so that I know what [Yes] takes.
3. As a player who just spent a point, I want the Confessor's price to include it, so that the
   card never shows a price the server will refuse.
4. As a player with too little gold, I want to be told so and keep both my gold and my tree.
5. As a player with nothing spent, I want the reset greyed out and never charged.
6. As a player whose reset failed after the gold was taken, I want exactly what was taken back,
   so that I never lose or gain gold by a failure.
7. As a player whose answer was lost, I want to be told my points are returned when they were, so
   that I am not asked to try again over an empty tree.
8. As a player, I want my specialization to count as a point like any other, so that the price is
   one simple rule.
9. As a player, I want the gold under my bag to show the reset's cost as soon as it lands, so that
   I see what I paid without reopening the panel.
10. As the owner, I want the rate to be one constant, so that the price can be retuned without a
    new flow.
11. As the owner, I want gold to move through the flow already built, with nothing new stored, so
    that the reset proves the instant-trade shape with real gold at a token price.
12. As a developer, I want the price worked out by one function from the ranks the frame shows, so
    that the price shown is the price checked.
13. As support, I want every line of a reset to carry the points and the price, so that I can make
    a lost payment good without a ledger.

### Acceptance Criteria

Price (common)
- [ ] `Spent(held)` counts every rank of every known node once, each node at most its max rank,
      and nothing for an unknown id; for a legal tree `Spent(held)` + `Unspent(level, held)` =
      `Earned(level)`. A tree ability and a specialization node each count 1.
- [ ] `ResetPrice(held)` = `Spent(held)` × `ResetGoldPerPoint`, `ResetGoldPerPoint` is 1, and no
      ranks is 0. `ResetGoldPerLevel` and a price by level no longer exist in the package.

Pricing (game-service)
- [ ] In the HUB world `current_player.passive_reset_price` is `ResetPrice` of the `passive_ranks`
      in the same frame; it is absent in a field and a run and never on `other_players`. With no
      rank held it is 0.
- [ ] After a spend lands in town, the next state's price is one rate higher; after a reset, 0.
- [ ] Two characters of different levels holding the same ranks are shown the same price; one
      character's price does not move when only its level does.
- [ ] A reset whose shown price is the price of the ranks held debits exactly that amount once,
      as the member, keyed `passive-reset:<character id>:<reset id>`, before the reset. With the
      production price function and 7 points held, the debit is 7.
- [ ] No rank held: refused "Nothing to unlearn." (`nothing_held`) with no wallet call and no
      reset call, at the production rate.
- [ ] Not enough gold: "Your purse is too light for this penance." (`not_enough_gold`), no reset,
      no credit, the tree unchanged.
- [ ] A shown price that differs from the price of the ranks held: "The price has changed."
      (`price_changed`), nothing called.
- [ ] Ranks of unknown ids only: the reset runs at price 0 with no wallet call.

Priced per send (game-service)
- [ ] A reset refused for certain after a debit of N: the credit is N, with the price function
      answering another figure by the time of the credit (the refund is never priced again).
- [ ] The stale record: the debit of N lands, the reset answers `cleared = false`, the credit of
      N lands, then the record and the HUB body empty; refused "Nothing to unlearn."
- [ ] The stale record with the credit failing: the record and the body are left as they were,
      the Warn "charged but not reset" line, refused "Could not reset. Try again." (`failed`).
      The same id re-sent at the same shown price: the debit is found taken, the reset is found
      recorded, the credit of N lands, the record empties, "Nothing to unlearn." Charged N once,
      refunded N once.
- [ ] The reset's outcome unknown, the re-read answering no rank: the send succeeds (no refusal),
      the record and the body are empty, nothing is credited, "Reset applied" carries
      `resynced: true` and the Warn "outcome unknown" line is written. Tested at a price above 0
      and at 0.
- [ ] The reset's outcome unknown, the re-read answering ranks, or not answering: refused "Could
      not reset. Try again." (`failed`); the same id re-sent is priced the same, finds the debit
      taken and ends a success with nothing credited.
- [ ] A reset that landed, the same id sent again: "Nothing to unlearn." with nothing called.
- [ ] The debit's outcome unknown at N, a spend lands, the same id re-sent at shown N: "The price
      has changed.", nothing called (P12, accepted).
- [ ] The convergence test of § Change: A reset at the Confessor (the same id sent twice, the
      first answer lost after each step in turn) still ends charged at most once, reset at most
      once, refunded at most once, with the price from points.
- [ ] game-service holds no state per reset id between sends.
- [ ] Every line carries `points` after `stage`. U20's leading fields and their order are
      unchanged. No line carries the bearer token.
- [ ] wallet-service, character-service, every `.proto`, every migration, the gateway and
      `openapi.yaml` have no change in the diff.
- [ ] `make test` green in `game-server/common` and in game-service (lint and check included).

Client
- [ ] With `passive_reset_price: 12`, the price card reads "Price: 12 gold" and [Yes] sends
      `reset_passive_tree { reset_id, price: 12 }`.
- [ ] A state with a higher price between two openings of the price card: the second opening shows
      and sends the higher price, under a new reset id.
- [ ] A state with another price while the price card is open: the card still shows the price it
      opened at, and a second [Yes] after a `failed` refusal re-sends the same id and that same
      price.
- [ ] The state that lands a waiting reset reads the purse line once more, with the gear overlay
      open and with it closed; a refusal, a lapse and a state with empty ranks while no reset
      waits read nothing.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence` and `npx tsc --noEmit` green.
- [ ] Browser check (HITL, the owner): in town with points spent, the Confessor's price is the
      number of points spent; spend one more and the price is one higher; [Yes] takes exactly
      that gold once, the tree is reset, and the gold under the bag is lower at once with the gear
      panel open; with too little gold, "Your purse is too light for this penance." and nothing
      changes.

### Edge States

- **Nothing spent:** [Unlearn my path] is disabled (U32); a client that sends anyway hears
  "Nothing to unlearn." and nothing is called.
- **Not enough gold:** "Your purse is too light for this penance." Nothing is debited and nothing
  reset. [Yes] stays held.
- **A point spent while the price card is open** (the tree overlay over the card, or another tab):
  the card keeps its price, [Yes] is refused "The price has changed.", and a new card shows the
  new price under a new id. If an earlier [Yes] of the old card had its debit land without a
  reset or a refund, that debit stays out (P12).
- **wallet-service down or slow:** "Your purse did not answer. Try again." Nothing reset. [Yes]
  re-sends the same id at the same price: the amount is taken at most once.
- **character-service down or slow after the debit:** the ranks are re-read. No rank found: the
  reset landed, the card closes with "Your points are returned." Ranks found or no answer: "Could
  not reset. Try again.", nothing refunded, and [Yes] re-sends the same id and finishes it.
- **The player walks away after an unknown outcome:** nothing more is sent. A reset that landed
  is paid for and done. A debit that landed without its reset is U19's gap, logged with its
  price.
- **The refund fails:** the Warn "charged but not reset" line with the price; "Could not reset.
  Try again." The same id re-sent credits the same amount under the same key, so it is refunded
  once. A stale record stays as it was until then (P10), so the tree may show ranks
  character-service does not hold until the re-send or the next entry. *(Amended 2026-12-02,
  review, S1: the re-send reaches the credit again for a stale record only. After a reset
  refused for certain it does not, P7: that failed refund stays out, logged, P12. S2: while a
  stale record awaits its refund retry, a spend merges into it by the higher rank, so the price
  may rise and the honest card is refused "The price has changed."; that is P12's honest-client
  gap reached through P10. No code change.)*
- **A stale record whose failed refund is never re-sent:** the next entry reads the ranks from
  character-service (none); the debit stays out, logged.
- **Double [Yes] press reaching the server:** the first lands; the duplicate finds no rank held
  and is refused "Nothing to unlearn." with nothing called. The card has already closed on the
  state, so the words show as a passing notice at most. Nothing is charged or wiped twice.
- **A modded client replays an old reset id whose reset landed:** with ranks spent since, it is
  priced as any send; the debit under the known key answers `applied = false` and
  character-service answers the known id without deleting anything (U7). No rank is wiped and no
  gold moves.
- **game-service restarts between the debit and the reset:** U19's gap. This can now happen live,
  since the price is above 0. The "Reset charged" line carries the price; the same card cannot
  re-send after a reload (its id is gone), so support makes it good.
- **Disconnect while waiting:** the card and its reset id go with the scene, as before. The next
  entry reads the ranks from character-service.
- **Level-up landing in town:** the price does not move; only points spent move it.
- **A specialization held:** it counts one point, as its node costs one to take.
- **Ranks held under ids the tree no longer knows:** they count no point. Held alone, the reset is
  free and makes no wallet call.
- **The gold line's read fails after a reset:** "—", as any failed read; the next open of the
  gear panel reads it again.
- **The gear panel closed when the reset lands:** the line is read anyway, and every open reads
  it again (FS-7TGZ3 R8).

### API surface

No shape changes: no new field, action, RPC or endpoint, and no wallet-service, gateway or OpenAPI
change. Two existing rows of § Change: A reset at the Confessor carry a different value, and one
existing read is made at one more moment:

| Op | Surface | What changes |
|---|---|---|
| own state | WS `current_player.passive_reset_price: int` (HUB world only) | the value is `ResetPrice` of the frame's `passive_ranks`; 0 with none held |
| debit, refund | gRPC `WalletService.Debit`, `WalletService.Credit` (existing, unchanged) | `amount` is the send's price (P8), above 0 for any character holding points |
| purse line | `GET /api/wallet/account` (existing, unchanged) | also read when a reset lands (P16) |

### Out of Scope

- Remembering or storing a reset's amount between sends: in game-service's memory, on
  `passive_resets`, on a pending-reset record, or by wallet returning a known key's amount (P12:
  the fix when the rate is raised).
- The pending-reset record and completion worker (deferred by U17), and a ledger entry (U18).
- Any wallet-service, character-service, proto, migration, gateway or OpenAPI change.
- A price that depends on level, on the node, on its tier, or on how many resets came before; a
  different rate for a specialization.
- A partial reset, and a refund of gold for points never spent.
- Redrawing an open price card when the price moves, and showing the player's gold on the card.
- Reading the gold line again on a refusal, or in a field or a run.
- Server-side retries of the debit, the reset or the refund (U17).
- Changing the Confessor's copy or the refusal words.
- Retuning the rate: a later `Tunes FS-8RZ51`, after P12's fix if it is raised.
