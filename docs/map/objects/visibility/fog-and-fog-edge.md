---
type: object
cluster: visibility
universe: live
status: verified: 2026-12-31 49e695d
title: Fog and Fog Edge
entity: src/core/fogEdge.ts
description: "What covers unrevealed ground and how its edge is drawn (ADR-0035)."
---

# Fog and Fog Edge

Fog is what covers the Table View window outside revealed Areas and Clearings. It has no state of its own: the renderer
works it out. The Fog Edge (`FogEdge`) is how it ends along them, set per Map.

## Why this shape

The Fog Edge only reaches inward, over revealed ground (ADR-0035), so no style, softness or reach can uncover hidden
Map. The price is that a wide one takes clear width from what is revealed, and can close a narrow corridor.
Each style keeps every number, so switching style and back restores the DM's settings; numbers are clamped to
`FOG_EDGE_RANGES`. A Fog Edge read from a file may hold anything, so `storedFogEdge` falls back to defaults.

## Shape

- `FogEdge`: `style` (`plain`, `ragged`, `curling`, `tendrils`), `softness` and `reach` (Squares), `speed`, `density`.
- `DEFAULT_FOG_EDGE` (plain) when a Map has none; `changedFogEdge`, `storedFogEdge`.
- `setFogEdge` makes no undo step when nothing changes, so Redo is kept.
- Drawn by `src/renderer/src/render/fog.ts` and the shader in `src/renderer/src/render/fogEdge.ts`, from a distance field.
- Pixi can't see a change inside a texture or in the settings of a shader (ADR-0040), and that is what most of the Fog is. So all
  that changes how it looks goes through `redraw`, which sets `changed`; what also changes the still picture under the Effect Markers sets
  `underChanged`. Without it the old Fog stays on the screen. Setting what is already set does nothing.
- What is revealed is drawn at the pixels of the window too (`drawClips`), and no pixel outside it is without Fog. On the DM View it reaches
  `CLIP_MARGIN` past the window's edges and is kept while the DM pans within that.
- On the Table View window the Fog covers whole pixels (`uHalfPixel`), while the Map ends smoothly within one: so a pixel with
  only a bit of hidden Map on it, at the Map edge, is under Fog as well.
- The mist is worked out at a quarter of the window's resolution (`mistFilter.ts`), its edge at the full one.

Citations: `src/core/types.ts:57`, `:60`; `src/core/fogEdge.ts:5`, `:8`, `:35`, `:55`; `src/core/session/areas.ts:82`;
`src/core/session/index.ts:430`, `:598`; `src/renderer/src/render/fog.ts:45`, `:73`, `:463`, `:546`; `src/renderer/src/render/fogEdge.ts:40`;
`src/renderer/src/render/mistFilter.ts:6`.

## Connected to

- **owns:** nothing.
- **owned-by:** [Map](../project/map.md) (`fogEdge`).
- **joins:** [Area](area.md), [Clearing](clearing.md); the Fog Edge menu (`src/renderer/src/dm/FogEdgeMenu.tsx`).
- **looks-like-but-is-not:** "fog of war" in the `/wayfinder` skill.

## If you change this

- **Hits:** `src/renderer/src/render/fog.ts`, `src/renderer/src/render/fogEdge.ts`, `src/renderer/src/render/mistFilter.ts`, `SentState.fogEdge` and the `fogEdge` flag in
  [Unsent Changes](../screens/unsent-changes.md), `src/core/fogEdgeSession.test.ts`, `e2e/fogEdge.spec.ts` (known flaky), `e2e/frameLimit.spec.ts`.
- **Does not hit:** Area Reveal State or Token visibility (decided by Areas and Clearings, not by the edge).

## Surfaces

| Surface | Role |
|---|---|
| DM View | Fog Edge menu |
| Table View window | draws Fog and its edge |

## See

- Source: [`src/core/fogEdge.ts`](../../../../src/core/fogEdge.ts)
- As built: [ADR-0035](../../../adr/0035-the-fog-edge-only-reaches-inward.md), [ADR-0040](../../../adr/0040-the-map-is-drawn-only-when-something-changed.md)
