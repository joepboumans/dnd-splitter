---
type: process
status: verified: 2027-01-01 fcad0598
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
   ADR-0026) (`src/core/session/index.ts:1150`, `:1217`, `:1242`, `:1845`).
2. Players: `playerModel()` reads `SentState` plus live markers and combat; Tokens that only pass through on their Path are
   apart, in `passingTokens` (`src/core/session/index.ts:1268`).
3. Revert: does nothing before a first Send or with nothing unsent; else rebuilds Areas, Tokens, pieces, Clearings,
   Fog Edge, Backdrop and pins from `SentState`, and records the discarded live state in the undo step
   (`src/core/session/index.ts:479`).
4. Black out: `blackOutTableViewWindow` clears every Map's Send (on opening another Project) (`:1157`).
5. Which button the Send box has: `sendBoxState` (`src/renderer/src/dm/sendBoxRules.ts:17`). With the Table View window Hidden nothing can be Sent
   (`dm:dispatch` refuses it, `src/main/index.ts:294`, and Enter does nothing), so Show Table View is in Send's place. While no Map of the Project was Sent
   (`shownMapId` is null, not `nothingSent`, which is about the Open Map) it is **Show and Send** (#518).
6. Show and Send: one call, `dm:show-and-send` (`src/main/index.ts:523`). It Sends in the Session and then shows the window, where Show Table View would,
   so its first picture is that Map. A Send that fails opens no window. Show Table View in Settings never Sends.

## If you change this

- **Hits:** `SentState`, `unsentChanges()`, `snapshotForSend()`, Revert's rebuild, `src/core/session.test.ts`,
  `src/renderer/src/dm/SendBox.tsx`, `src/renderer/src/dm/sendBoxRules.ts`, `e2e/sendBox.spec.ts`, and for Show and Send `e2e/tableViewAppears.spec.ts`.
- **Does not hit:** live state or the Library.

## Surfaces

| Surface | Role |
|---|---|
| DM View | Send button and box, Show and Send, Revert |
| Table View window | changes on Send; Show and Send opens it |

## See

- Objects: [Unsent Changes](../objects/screens/unsent-changes.md), [Token](../objects/tokens/token.md), [Handout](../objects/notes/handout.md)
- Source: [`src/core/session/index.ts`](../../../src/core/session/index.ts)
- As built: [ADR-0006](../../adr/0006-player-screen-changes-only-on-send.md)
