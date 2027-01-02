---
type: object
cluster: visibility
universe: live
status: verified: 2027-01-02 da906386
title: Area
entity: src/core/session/areas.ts
description: "A predefined region the DM reveals or hides; Shape and Inverse Area (ADR-0002)."
---

# Area

A named region of a Map that the DM reveals or hides as one (`Area`), made of one or more Shapes.

## Why this shape

Fog is predefined, not painted (ADR-0002): the DM draws Areas during prep, and revealing one takes one click,
where painted fog is slow to clear mid-session. So an Area is never partly revealed. The Reveal State (revealed or hidden, no third state) lives in `MapLive.revealed`, outside undo, so undo
never re-hides what players saw, and deleting an Area keeps its Reveal State so undoing the delete restores it.
An Inverse Area covers the Map outside its Shapes; where it reaches past the Map edge, the Backdrop shows.

## Shape

- `Area`: `id`, `name` (DM-only, never sent), `shapes`, `inverse?: true` (unset on Areas from before).
- `Shape`: `id`, `kind` (`polygon` / `rectangle`), `points` in Map pixels, snapped to the Grid unless Off-Grid.
  Moving a rectangle's corner makes it a polygon.
- Commands in `applyAreas`: `addArea`, `renameArea`, `removeArea`, `setAreaInverse`, `addShape`, `replaceShape`,
  `moveShapeCorner`, `removeShape`. Reveal: `setRevealed` in Session (`undo: 'none'`).
- A Token is visible to players at rest when it is clear of Fog in a revealed Area or a Clearing (`tokenVisibleToPlayers`);
  one that is not is still drawn while its Path takes it through one (`sentPath`, ADR-0026).
- Past the Map edge there is Fog or Backdrop only where an Inverse Area reaches, not inside the Shapes of them all
  (`bareOfFogPastMapEdge`); but for the pixels the Map edge runs through ([Fog](fog-and-fog-edge.md)).
- Looks (#428), DM View only: `drawAreaLines` gives a hidden Area's outline ticks on the side it hides (`ticksFrom`) and an
  Inverse Area's long dashes (`tickedDashes`); revealed has no ticks. Colours are the Theme's: revealed, hidden, selected.
  With very many ticks in sight they wait until 100 ms after the DM's last zoom step (`MAX_ZOOMING_TICKS`, #364).

Citations: `src/core/session/state.ts:13`, `:20`, `:227`; `src/core/session/areas.ts:28`, `:39`, `:61`;
`src/core/session/index.ts:161`, `:1170`, `:1838`, `:1854`; `src/core/tokens.ts:57`, `:70`; `src/renderer/src/dm/MapView.ts:718`; `src/renderer/src/render/geometry.ts:66`, `:97`.

## Connected to

- **owns:** its Shapes.
- **owned-by:** [Map](../project/map.md) (`areas`).
- **joins:** `MapLive.revealed`; [Fog and Fog Edge](fog-and-fog-edge.md); [Backdrop](backdrop.md) (Inverse Areas).
- **looks-like-but-is-not:** a [Spell area](../effects/spell-area.md) (`src/core/areaEffects.ts`); a [Clearing](clearing.md).

## If you change this

- **Hits:** `SentState.areas` and [Unsent Changes](../screens/unsent-changes.md) (`areaIds`), Revert's `revertedAreas`,
  `src/renderer/src/render/fog.ts` and `inverseRegion.ts`, `src/renderer/src/dm/areaHit.ts`, Token visibility,
  `e2e/inverseAreas.spec.ts`.
- **Does not hit:** Effect Markers, which are never under Fog rules.

## Surfaces

| Surface | Role |
|---|---|
| DM View | draws Areas, reveals and hides them |
| Table View window | Fog over hidden Areas |

## See

- Source: [`src/core/session/areas.ts`](../../../../src/core/session/areas.ts)
- As built: [ADR-0002](../../../adr/0002-predefined-areas-not-painted-fog.md)
