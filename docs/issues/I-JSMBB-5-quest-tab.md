---
id: I-JSMBB-5
status: done
implements: FS-JSMBB
blocked_by: [I-JSMBB-3, I-JSMBB-4]
labels: [ready-for-agent]
title: "FS-JSMBB slice 5: the inventory panel's Quest tab (client)"
---
Implements FS-JSMBB §C Requirements 15–22; §E Requirement 30 (the Quests gallery)

**Author: agent**

## What to Build

The inventory panel's bag area gains word tabs **Bag** and **Quest** above its grid, in the canvas menus' type and colours; the gear slots stay on both. It opens on Bag every time. In stash and forge modes there are no tabs, and opening either mode while Quest is shown turns back to Bag. Quest shows one slot per carried quest item (slice 3's selector), stacked "×N" from 2 like the bag; hovering shows the bag's item tip style with the name, "Quest item · <quest name>", the description and, for a collected item, the source line. A quest item is look-only: drag, double-click, right-click and E do nothing and send nothing. Empty: "You carry nothing for a quest." The tab redraws as the store changes while the panel is open. An unknown icon key draws as `generic`. The dev gallery's Quests section shows the tab with a delivery item, a stacked collected item, and empty.

## Acceptance Criteria

- [x] Plain inventory: Bag | Quest tabs, opens on Bag; stash and forge modes: no tabs; entering either from Quest returns to Bag.
- [x] One slot per carried item, "×N" from 2, ordered like the log; redraws on progress while open.
- [x] Tip: name, "Quest item · <quest>", description, and the source line for a collected item.
- [x] Drag, double-click, right-click, E on a quest item do nothing and send nothing.
- [x] Empty tab text; unknown icon falls back to generic.
- [x] Gallery Quests section shows the three states.
- [x] Client tsc, vitest and lint green.

## Blocked By

I-JSMBB-3, I-JSMBB-4

## Spec Reference

FS-JSMBB §C R15–R22, §E R30. User stories 9–13, 18, 19.
