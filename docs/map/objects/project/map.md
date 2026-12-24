---
type: object
cluster: project
universe: live
status: verified: 2026-12-24 d7d143a
title: Map
entity: src/core/session/state.ts
description: "One battle map in a Project; Open Map vs Shown Map."
---

# Map

One battle map of a [Project](project.md) (`MapState`). Not this `docs/map/` folder.

## Why this shape

A Project holds several Maps as tabs (ADR-0029). The DM edits the **Open Map**; players see the **Shown Map**, the
one last Sent. They differ on purpose, so the DM can prepare the next Map while players look at the current one.
Each Map's id is a content hash of its first image, made unique within the Project.

## Shape

- `MapState`: `id`, `name`, `calibration` ([Grid](grid-and-calibration.md)), `pieces` ([Map Piece](map-piece.md)s, front
  last), `areas`, `clearings`, `fogEdge`, `markers`, `backdrop`, `tokens`, `tokenHp`, `endedMarkers`, `pins`.
- Optional fields are unset rather than empty, so older files read the same (`setOrUnset`).
- Session: `openMapId` and `shownMapId`; a deleted Shown Map stays visible to players until the next Send.
- Importing into a Project that has Maps becomes `addMap`.

Citations: `src/core/session/state.ts:143`, `:313`; `src/core/session/index.ts:276`, `:278`, `:421`, `:1488`;
`src/core/contentId.ts:12`.

## Connected to

- **owns:** [Map Piece](map-piece.md)s, [Area](../visibility/area.md)s, [Clearing](../visibility/clearing.md)s,
  [Fog Edge](../visibility/fog-and-fog-edge.md), [Effect Marker](../effects/effect-marker.md)s, [Token](../tokens/token.md)s,
  [Note Pin](../notes/note-pin.md)s, [Backdrop](../visibility/backdrop.md).
- **owned-by:** [Project](project.md).
- **joins:** `MapLive` (Reveal State, Table View rectangle, last Send), by Map id.
- **looks-like-but-is-not:** `MapImage` / `StoredMapImage` (one image's bytes); a [Map Piece](map-piece.md).

## If you change this

- **Hits:** every area file in `src/core/session/`, `SentState` if players see it, Revert (`src/core/session/index.ts:476`),
  [Project file](project-file.md), the Map tabs (`src/renderer/src/dm/MapTabs.tsx`).
- **Does not hit:** Combat's own rules, which are Project-wide. Removing a Map does drop the Combatants of its Tokens
  (`dropCombatantsWithoutTokens`, `src/core/session/index.ts:921`).

## Surfaces

| Surface | Role |
|---|---|
| DM View | edits the Open Map, switches tabs |
| Table View window | draws the Shown Map as last Sent |

## See

- Source: [`src/core/session/state.ts`](../../../../src/core/session/state.ts)
- As built: [ADR-0029](../../../adr/0029-a-project-holds-one-or-more-maps.md)
