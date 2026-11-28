---
id: I-KHVYR-8
status: open
implements: FS-KHVYR
blocked_by: [I-KHVYR-1, I-KHVYR-2, I-KHVYR-3, I-KHVYR-4, I-KHVYR-5, I-KHVYR-6, I-KHVYR-7]
labels: []
title: "FS-KHVYR slice 8: browser check: races, gender and appearance from creation to the broadcast (HITL, Kranti)"
---
Implements FS-KHVYR §Acceptance Criteria (browser check)

**Lane: human (Kranti), HITL.** On his local air stack, after the merged code: character-service
migrated (000006, 000007), character-service, the gateway and game-service rebuilt, the client
rebuilt. Not for an agent; the coordinator skips it.

## Steps

1. **Ship day.** Before creating anything, open the main menu. Every existing character is there,
   enters the hub and looks as it did. In devtools → WS, its `current_player` shows `race: "human"`
   and its class's old gender.
2. **Step 1.** New character: the class screen looks as today, without the name row, with NEXT.
3. **Step 2.** NEXT: four race cards (Human, Orc, Dusk Elf, Erfanthan) with their lore and bonus;
   Human and the class's old gender picked; three pickers; the figure turns. BACK keeps the class.
4. **Names.** REROLL on Orc female gives an Orc woman's name; type a name, change race, it stays.
5. **Create** one character of each race, both genders across them. Each reaches the main menu;
   reload and they are still there.
6. **Seating.** Enter the hub with the Orc warrior; the WS state shows `race`, `gender` and
   `appearance` on `current_player`, and on `other_players` from a second account.
7. **Refusals.** In devtools, replay `POST /api/characters` with `appearance.hairstyle: 3`: 400 with
   "No such hairstyle for that people."; without `race`: 422.
8. **Catalogue down.** Stop character-service, open step 2: "The ledger is out of reach." with
   RETRY; start it, RETRY loads the cards.

## Acceptance Criteria

- [ ] Steps 1–8 behave as expected.

## Blocked By

I-KHVYR-1 … I-KHVYR-7.

## Spec Reference

FS-KHVYR §Acceptance Criteria (browser check), §Edge States.
