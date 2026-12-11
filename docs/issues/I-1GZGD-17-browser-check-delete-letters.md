---
id: I-1GZGD-17
status: open
implements: FS-1GZGD
blocked_by: [I-1GZGD-13, I-1GZGD-14, I-1GZGD-15, I-1GZGD-16]
labels: [blocked]
title: "FS-1GZGD change slice: browser check — delete letters and expired letters in the town (HITL, owner)"
---
Implements FS-1GZGD §Change: Delete letters

**Author: human (owner browser check).** **Lane: human (Nick).** Needs notification-service
migrated to `000008` and restarted, the gateway restarted on the merged code, and the client
rebuilt. Seed letters with the admin send (`POST /api/admin/mail`); for an expired letter, send
one with a near `expiresAt` and wait it out.

## Steps

1. **Read letter.** Send a letter with no enclosures; open the mailbox, open it, press Delete.
   Expected: no dialog; it leaves the list and the next older letter opens; the seal is right.
2. **Untaken letter.** Send a letter with gold. Expected: Delete is faint; a press shows "Take what
   is enclosed first." and nothing else happens. Press Take, then Delete. Expected: deleted.
3. **Expired letter.** Send a letter with an item, `expiresAt` a minute ahead; let it expire
   without taking. Reopen the mailbox. Expected: the row is grey with "Expired"; the letter shows
   "Expired", the item faded, Take held; the seal does not count it. Delete deletes it.
4. **Expires while open.** With a letter's Take still pressable at expiry, press Take after it
   expires. Expected: it shows expired, stays in the list, no crumbled line.
5. **Broadcast.** Send to all members; as one account take it and delete it. Expected: a second
   account still has it.
6. **Last letter.** Delete every letter. Expected: "No letters wait for you."

## Acceptance Criteria

- [ ] Owner browser check: delete a read letter, a taken letter and an expired letter in the
      town; the faint Delete on an untaken letter shows its hint; the seal and the list stay right.

## Blocked By

I-1GZGD-13, I-1GZGD-14, I-1GZGD-15, I-1GZGD-16

## Spec Reference

FS-1GZGD §Change: Delete letters, the last game-client acceptance criterion.
