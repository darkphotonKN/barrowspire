---
id: I-JMQ16-10
status: open
implements: FS-JMQ16
blocked_by: [I-JMQ16-3, I-JMQ16-4, I-JMQ16-5, I-JMQ16-7, I-JMQ16-8, I-JMQ16-9]
labels: [blocked]
title: "FS-JMQ16 slice 10: browser check of the linked fields through the dev cellar (owner)"
---
Implements FS-JMQ16 §Acceptance Criteria (By eye)

**Lane: human (HITL).** No code. The owner plays on his local stack (dev build, dev test room on).

## What to Build

Nothing. Walk the dev cellar.

## Acceptance Criteria

- [ ] Hub → dev test room → door → The Cellar → stairs → The Deep Cellar, and back out to the hub:
      each crossing plays its arrival card, and the look is right (daylit room, dark cellars with a
      light round the player).
- [ ] Doors and stairs read as things to walk into; no labels on them; the road home still reads
      "The road home".
- [ ] Health, buffs and the satchel are as they were after every crossing.
- [ ] Fall in The Deep Cellar: the notice says you will rise where you came in, and you rise at its
      stairs.
- [ ] Drop the connection in The Deep Cellar and reconnect: you are in the hub; the log shows one
      settlement skipped as dev (no outbox write).
- [ ] Leave a field empty for a minute and come back: its monsters are standing on the first frame
      (try in the Meadows, which has creatures).
- [ ] ~~Walking the Forest end to end: no wall pops in or vanishes on screen (a wall radius change is
      the decision if it does).~~ Restated 2026-12-05 (FS-JMQ16 Amendment, R30a, R35a: walls are sent
      whole once per arrival): every keep-out is drawn on arrival in the Forest, the Meadows and both
      cellars, the Forest's trees look as before, and walking out and back in draws them again.

## Blocked By

I-JMQ16-3, I-JMQ16-4, I-JMQ16-5, I-JMQ16-7, I-JMQ16-8, I-JMQ16-9.

## Spec Reference

FS-JMQ16 Acceptance Criteria "By eye"; D13, D14 (radius, walls struck), D22, D26; user stories 3–5, 11, 15, 16, 19, 27.
