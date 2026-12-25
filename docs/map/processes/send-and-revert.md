---
type: process
status: verified: 2026-12-25 a206df1
title: Send and Revert
description: "The DM pushes the Open Map to players, or throws away what was not sent."
consumes: [../objects/screens/unsent-changes.md, ../objects/project/map.md]
produces: [../objects/screens/table-view-window.md]
---

# Send and Revert

Send makes players see the Open Map as it is now; Revert makes the Open Map what players last saw.

## Input → Movement → Output

The Open Map's prep state and `MapLive`. Send snapshots it into `SentState` and makes it the Shown Map; Revert
rebuilds the Map from that snapshot as one undo step. Output: a new `playerModel()`, or a DM View that matches it.

## Why this shape

Players see only what the DM chose (ADR-0006). Live state (Effect Markers, Combat, Pings, the Ruler, Note Pins, Area names) is
outside the snapshot, so Revert keeps it. Each Map keeps its own last Send, so switching Maps never loses one.

## Steps

1. Send (`case 'send'`): `snapshotForSend()`, prune Handout images, Shown Map = Open Map, clear every Token's Path,
   in undo and redo too (`dropSentPaths`). The snapshot keeps a Path only as players may see it travelled (`sentPath`,
   ADR-0026) (`src/core/session/index.ts:1141`, `:1208`, `:1233`, `:1835`).
2. Players: `playerModel()` reads `SentState` plus live markers and combat; Tokens that only pass through on their Path are
   apart, in `passingTokens` (`src/core/session/index.ts:1259`).
3. Revert: does nothing before a first Send or with nothing unsent; else rebuilds Areas, Tokens, pieces, Clearings,
   Fog Edge, Backdrop and pins from `SentState`, and records the discarded live state in the undo step
   (`src/core/session/index.ts:475`).
4. Black out: `blackOutTableViewWindow` clears every Map's Send (on opening another Project) (`:1148`).

## If you change this

- **Hits:** `SentState`, `unsentChanges()`, `snapshotForSend()`, Revert's rebuild, `src/core/session.test.ts`,
  `src/renderer/src/dm/SendBox.tsx`.
- **Does not hit:** live state or the Library.

## Surfaces

| Surface | Role |
|---|---|
| DM View | Send button and box, Revert |
| Table View window | changes on Send |

## See

- Objects: [Unsent Changes](../objects/screens/unsent-changes.md), [Token](../objects/tokens/token.md), [Handout](../objects/notes/handout.md)
- Source: [`src/core/session/index.ts`](../../../src/core/session/index.ts)
- As built: [ADR-0006](../../adr/0006-player-screen-changes-only-on-send.md)
