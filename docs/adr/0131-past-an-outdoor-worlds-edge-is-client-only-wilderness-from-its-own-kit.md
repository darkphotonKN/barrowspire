# ADR-0131: Past an outdoor world's edge is client-only wilderness from its own kit, never a tint or a horizon

Status: accepted
Date: 2026-12-16
Scope: `game-client` (what is drawn outside `[0, w] × [0, h]` in the hub and every outdoor field
world). No game-service rule, no wire change. Not the interior worlds (tombs, Varnhold floors,
Spire runs, dev rooms), whose dark past the edge is their look and stays.
Specified by: [FS-J08ZC](../specs/J08ZC-wild-edges.md) (wild edges).
Related: [ADR-0020](0020-game-canvas-art-is-pre-rendered-3d-baked-to-isometric-sprites.md) /
[ADR-0021](0021-characters-are-authored-in-code-not-sourced.md) (art built in code),
[ADR-0116](0116-climate-follows-the-compass-south-is-hot-north-is-cold.md) (the north is cold),
[ADR-0117](0117-new-field-zones-are-hand-laid-from-reusable-stamps-and-re-tinted-kits-not-generated.md)
(re-tinted kits). Replaces the flat edge tint of FS-KSD6K R14–R16 (a spec, not an ADR, so nothing
is superseded here).

## Context

The camera is clamped to the iso diamond's bounding box plus a margin, so every outdoor world shows
four corner triangles past its map's edge, together as large as the map itself. They have been
filled three ways so far:

- **A painted horizon** (FS-X2F2H): sky and distant hills behind the far edge. Removed by FS-KSD6K
  because it was too low-resolution, and a horizon is wrong for an isometric view, where nothing
  lies "behind" in the picture plane.
- **A flat tint per field** (FS-KSD6K R14–R16): the ground fades into one colour. It reads as a
  blank sheet of generic colour. The owner's words on 2026-12-16: "fill it with similar trees or
  rocks / mountains or wilderness you cant walk to depending on the zone".
- **Ad hoc dressing past the edge** (the hub, FS-0XMCP R18): a few trees and fences off two gates,
  with pitch everywhere else.

The server already bounds every player to the map, so whatever lies past the edge can never be
reached. The question is only what it is drawn as, and by whom.

Recorded without adversarial review: no `challenge-me` pass was run. It is presentation-only, and
wrong costs little.

## Decision

1. **Past an outdoor world's edge is wilderness.** The world's own ground continues past the edge,
   gently darkened with distance, under scenery from the world's own kit: woods round the town,
   dunes and mesas in the Sands, crags and a mountain wall north of the Barrens. A dense first band
   reads as impassable, and the wilderness thins out to the camera's limit.
2. **Never a tint or a horizon.** No flat colour field and no painted backdrop stands in for it.
   The camera's background is pitch, and it shows only where a piece failed to draw.
3. **Client-only.** No server wall, entity, wire field or rule backs it. The server's bounds are
   the only barrier, as they are for the tower's perimeter wall.
4. **From the world's own kit.** It reuses the zone's baked pieces first. A piece the kit lacks is
   baked in code in the bake tool (ADR-0020, ADR-0021) and has a stand-in drawn until it exists.
5. **Deterministic and bounded.** It is planned once per world from a hash, so every client draws
   the same wilderness. It is culled with the ground's chunks and capped per world.
6. **Never in the way.** Nothing past the edge covers a player at the edge. A gate on an edge keeps
   an opening in the scenery, and its road runs on into it.

## Consequences

- Every new outdoor world needs an edge kit (its entry in the wild-edge table). A world without one
  still shows its ground running on, darkened, and nothing else.
- The `beyond` tint on `FieldLook` and the outdoor ground's edge fade are retired. Interior worlds
  keep their fade into pitch.
- New large pieces (mesa, crag, mountain mass, cliff, low hill) join the bake. Their sheets are
  scene-scoped, so a world loads only its own.
- The visible off-map area is as large as the map, so the plan's piece count is a real cost. It is
  held by thinning with distance, chunk culling and a per-world cap, never by drawing less of the
  ground.
- The minimap is unchanged: the wilderness is not ground anyone can chart.
- A future outdoor world that wants a different edge (a sea, a cliff drop) is still wilderness from
  its own kit, and so needs no new ADR. A world that wants a tint or a horizon back needs one that
  supersedes this.
