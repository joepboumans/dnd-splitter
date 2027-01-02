---
type: object
cluster: visibility
universe: live
status: verified: 2027-01-02 da906386
title: Clearing
entity: src/core/clearings.ts
description: "Fog the DM cleared by hand, alongside Areas (ADR-0030)."
---

# Clearing

Fog the DM cleared by hand with the Fog tool: an ordered list of clear and fog-back strokes per Map
(`ClearingStroke[]`).

## Why this shape

Areas suit prepared rooms; at the table the DM sometimes needs to open a patch nobody planned (ADR-0030). Strokes are
kept in order and the last stroke over a point decides, so fogging back over a clearing works without editing
earlier strokes. Each stroke is checked on the way in (`validStroke`).

## Shape

- `ClearingStroke`: `op` (`clear` / `fog`) and `brush` (points, radius), `rectangle` or `circle`.
- `MapState.clearings`: unset means none (Projects from before Clearings).
- Commands: `addClearingStroke`, `fogEverything` (throws when there is nothing to fog).
- Checks: `pointInClearings` (Pings), `circleOverlapsClearings` (Token visibility, at rest and along a Path). Callers go
  through `pointClearOfFog`, `circleClearOfFog` and `pathClearOfFog`, which take the Clearings and the revealed Areas
  together (`ClearGround`).

Citations: `src/core/types.ts:52`; `src/core/clearings.ts:6`, `:45`, `:59`; `src/core/session/areas.ts:75`, `:78`;
`src/core/session/state.ts:162`; `src/core/tokens.ts:47`, `:57`, `:85`; `src/core/ping.ts:11`; `src/core/session/index.ts:1830`.

## Connected to

- **owns:** nothing.
- **owned-by:** [Map](../project/map.md) (`clearings`).
- **joins:** [Fog and Fog Edge](fog-and-fog-edge.md); [Token](../tokens/token.md) visibility; [Ping](../tokens/ping.md).
- **looks-like-but-is-not:** an [Area](area.md): a Clearing has no name and no Reveal State.

## If you change this

- **Hits:** `SentState.clearings` and [Unsent Changes](../screens/unsent-changes.md) (`clearings` flag),
  `src/renderer/src/render/fog.ts`, the Fog tool, `src/core/clearingsSession.test.ts`, `e2e/fogClearings.spec.ts`.
- **Does not hit:** Areas or their Reveal State: fogging back removes only Clearings and never fogs part of a
  revealed Area (glossary, Clearing).

## Surfaces

| Surface | Role |
|---|---|
| DM View | Fog tool: brush, rectangle, circle; Fog everything |
| Table View window | sees cleared ground after Send |

## See

- Source: [`src/core/clearings.ts`](../../../../src/core/clearings.ts)
- As built: [ADR-0030](../../../adr/0030-clearings-alongside-areas.md)
