---
type: object
cluster: effects
universe: live
status: verified: 2027-01-02 da906386
title: Effect Marker
entity: src/core/session/markers.ts
description: "A spell or effect shape on the Map, live on the Table View window (ADR-0008)."
---

# Effect Marker

A sphere, cone, line or cube drawn on a Map for a spell or effect (`EffectMarker`), measured from its Origin.

## Why this shape

Effect Markers are live (ADR-0008): players see a change at once, without Send, because a fireball placed mid-turn
must show now. So they are never Unsent Changes, Revert keeps them, and the Table View window reads the Shown Map's
current markers, not `SentState`. While the DM drags one on the Shown Map, players see the drag (`MarkerDrag`), kept
outside `PrepState` and the saved file; it reserves the id the placed marker then gets, so it does not flicker.
A new one being aimed is a placer (`EffectMarkerView.placer`, never on a placed marker): `drawMarkers` has
`drawPlacer` draw it on both screens (`markersAsDragged` on the DM View): in the Theme's `map-placer`, a solid line with a dark edge and
Origin dot, with mist from a shader shared by every placer, fixed to the Map and still while Animations are off.
`MarkerFades` never fades it.

## Shape

- `EffectMarker`: `kind` (`sphere`, `cone`, `line`, `cube`), `origin`, `sizeFt`, `widthFt`, `rotation`, `colour` (only one the DM picked), `label`,
  `hiddenFromPlayers`, `expiry` (ends at a turn in Combat, ADR-0013), `casterTokenId` or `casterPcId` (for Concentration;
  `Session.load` drops a PC that is no id, and players never get either),
  `spellId` and `damageType` (for its [Marker Texture](marker-texture.md); `Session.load` drops a `damageType` that
  is none).
- `EffectMarkerView.colour` is what it shows in, worked out once in `Session` by `shownColour` (`src/core/markerTexture.ts:104`):
  the picked one, else its Marker Texture's, else its damage type's, else null, the Theme's (ADR-0037). `markerColour`
  (`src/renderer/src/render/markerTextures.ts:64`) fills that in on the Map. `colourPicked` shows "Use the default
  colour", which is `updateEffectMarker` with `colour: null`.
- Commands in `applyMarkers`: `addEffectMarker`, `updateEffectMarker`, `removeEffectMarker` (on any Map),
  `showInProgressEffectMarker` (`undo: 'none'`; main sends only the player model for it).
- Looks (#429): `drawMarkers` fills it strongest at its edge, fading over 0.6 Square inward (`inwardFade`, one mesh per
  marker), under a plain edge line or its Marker Texture. The selected one's edge line, on the DM View only, is in the
  Theme's selection colour with a dark edge, over the texture. Tokens clear of Fog are drawn above markers, on both
  screens, with their rings and Condition Icons: markers leave out just those shapes (`TokenLayer.shapes`).
- Origins snap to half Squares (`snapToHalfSquare`); outline from `effectOutline`.
- Players: `markersPlayersSee`, less hidden ones; a deleted Shown Map's markers stay until the next Send.
- Expired markers move to `MapState.endedMarkers` so Previous turn can bring them back.

Citations: `src/core/session/state.ts:28`, `:165`, `:351`; `src/core/session/markers.ts:9`, `:21`, `:37`, `:44`;
`src/core/effectMarkers.ts:9`, `:65`; `src/core/types.ts:75`, `:118`; `src/core/session/index.ts:167`, `:400`, `:603`,
`:1329`, `:1649`; `src/main/index.ts:314`; `src/renderer/src/render/markers.ts:18`, `:63`;
`src/renderer/src/render/placer.ts:82`;
`src/renderer/src/dm/tools/markerDrag.ts:26`; `src/renderer/src/player/transition.ts:77`.

## Connected to

- **owns:** nothing.
- **owned-by:** [Map](../project/map.md) (`markers`).
- **joins:** [Marker Texture](marker-texture.md) (its outline), [Spell area](spell-area.md) (placed from a Stat Block or Spell), [Concentration](../combat/concentration.md),
  [Combat](../combat/combat-and-combatant.md) turns (`turnBoundary`).
- **looks-like-but-is-not:** an [Area](../visibility/area.md); a [Ping](../tokens/ping.md).

## If you change this

- **Hits:** `markerView` in both models, `src/renderer/src/render/markers.ts`, the marker tools and
  `src/renderer/src/dm/EffectMarkerBox.tsx`, Combat expiry in `src/core/session/combat.ts`, `e2e/effectMarkers.spec.ts`,
  `e2e/forgedMarkers.spec.ts` (its looks),
  `e2e/liveMarkerDrag.spec.ts`, `e2e/markerTextures.spec.ts` (the placer).
- **Does not hit:** [Unsent Changes](../screens/unsent-changes.md) or `SentState`.

## Surfaces

| Surface | Role |
|---|---|
| DM View | places, drags, edits, hides markers |
| Table View window | sees them live |

## See

- Source: [`src/core/session/markers.ts`](../../../../src/core/session/markers.ts)
- As built: [ADR-0008](../../../adr/0008-effect-markers-are-live.md)
