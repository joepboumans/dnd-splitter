---
type: object
cluster: effects
universe: live
status: verified: 2026-12-22 ee17e24
title: Effect Marker
entity: src/core/session/markers.ts
description: "A spell or effect shape on the Map, live on the Player Screen (ADR-0008)."
---

# Effect Marker

A sphere, cone, line or cube drawn on a Map for a spell or effect (`EffectMarker`), measured from its Origin.

## Why this shape

Effect Markers are live (ADR-0008): players see a change at once, without Send, because a fireball placed mid-turn
must show now. So they are never Unsent Changes, Revert keeps them, and the Player Screen reads the Shown Map's
current markers, not `SentState`. While the DM drags one on the Shown Map, players see the drag (`MarkerDrag`), kept
outside `PrepState` and the saved file; it reserves the id the placed marker then gets, so it does not flicker.

## Shape

- `EffectMarker`: `kind` (`sphere`, `cone`, `line`, `cube`), `origin`, `sizeFt`, `widthFt`, `rotation`, `colour`, `label`,
  `hiddenFromPlayers`, `expiry` (ends at a turn in Combat, ADR-0013), `casterTokenId` (for Concentration),
  `spellId` and `damageType` (for its [Marker Texture](marker-texture.md); `Session.load` drops a `damageType` that
  is none).
- Commands in `applyMarkers`: `addEffectMarker`, `updateEffectMarker`, `removeEffectMarker` (on any Map),
  `showInProgressEffectMarker` (`undo: 'none'`; main sends only the player model for it).
- Origins snap to half Squares (`snapToHalfSquare`); outline from `effectOutline`.
- Players: `markersPlayersSee`, less hidden ones; a deleted Shown Map's markers stay until the next Send.
- Expired markers move to `MapState.endedMarkers` so Previous turn can bring them back.

Citations: `src/core/session/state.ts:25`, `:158`, `:331`; `src/core/session/markers.ts:9`, `:23`, `:39`, `:46`;
`src/core/effectMarkers.ts:9`, `:68`; `src/core/types.ts:71`, `:109`; `src/core/session/index.ts:154`, `:379`, `:578`,
`:1250`; `src/main/index.ts:380`.

## Connected to

- **owns:** nothing.
- **owned-by:** [Map](../project/map.md) (`markers`).
- **joins:** [Marker Texture](marker-texture.md) (its outline), [Spell area](spell-area.md) (placed from a Stat Block or Spell), [Concentration](../combat/concentration.md),
  [Combat](../combat/combat-and-combatant.md) turns (`turnBoundary`).
- **looks-like-but-is-not:** an [Area](../visibility/area.md); a [Ping](../tokens/ping.md).

## If you change this

- **Hits:** `markerView` in both models, `src/renderer/src/render/markers.ts`, the marker tools and
  `src/renderer/src/dm/EffectMarkerBox.tsx`, Combat expiry in `src/core/session/combat.ts`, `e2e/effectMarkers.spec.ts`,
  `e2e/liveMarkerDrag.spec.ts`.
- **Does not hit:** [Unsent Changes](../screens/unsent-changes.md) or `SentState`.

## Surfaces

| Surface | Role |
|---|---|
| DM Screen | places, drags, edits, hides markers |
| Player Screen | sees them live |

## See

- Source: [`src/core/session/markers.ts`](../../../../src/core/session/markers.ts)
- As built: [ADR-0008](../../../adr/0008-effect-markers-are-live.md)
