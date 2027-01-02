---
type: object
cluster: notes
universe: live
status: verified: 2027-01-02 da906386
title: Note Pin
entity: src/core/session/index.ts
description: "A Note pinned to a spot on the Map; DM-only unless shown as a Handout (#317)."
---

# Note Pin

A Note pinned to a point on a Map (`NotePin`, #317), so the DM finds the room's notes where the room is.

## Why this shape

DM-only, like Area names: never an Unsent Change, and Revert keeps pins (only their Handouts go back to the last Send).
A pin holds the Note's path, not its text, so the Note stays a file. When the Note is renamed or moved, every pin on
every Map and in undo history follows (`moveNotePins`, no undo of its own). A pin whose Note is gone or in `.trash`
shows as missing.

## Shape

- `NotePin`: `id`, `path`, `x`, `y`, `handout?` (set while shown: width, middle, `stats`).
- Commands in Session: `addNotePin`, `moveNotePin`, `removeNotePin`, `moveNotePins`.
- `inTrash`, `pinMissing`, `noteName`, `pinLabel` (`src/core/notePins.ts`).
- Looks (#429): a slip of paper with a folded corner (`Slip` in `NotePins.tsx`), in the Theme's `gold` and the
  `accent-ink` that reads on it; the two swapped while shown to players, grey and dashed when missing. Its square stays 28 px.
- A click opens its Note in the Reading window, Ctrl+click or Keep open in its split button in a window that is kept open
  (`openPin`, `src/renderer/src/dm/App.tsx:468`; `src/renderer/src/dm/NotePins.tsx:133`, `:196`, `:211`), which leaves the pin as drawn, its whole name too, in sight (`pinBox`, `:13`). In the interface "Pin" means only this: a window is "kept open" (#394).
- Made from the Vault window's Notes (#399): Pin on Map on a Note's or image's row, then one click on the Map (`notePinTool`, `src/renderer/src/dm/tools/notePin.ts:5`),
  or by dragging the row there, also over an Item window. Other files and folders cannot be pinned (`isNoteOrImage`, `src/core/noteLinks.ts`).
- Format 21's single `notePath` becomes a pin at the Map's centre on load.

Citations: `src/core/types.ts:991`; `src/core/session/state.ts:177`, `:179`; `src/core/session/index.ts:134`, `:500`, `:652`, `:881`,
`:887`, `:894`, `:899`; `src/renderer/src/dm/NotePins.tsx:16`; `src/renderer/src/dm/styles.css:1066`, `:1073`, `:1161`; `src/core/notePins.ts:2`, `:5`, `:11`.

## Connected to

- **owns:** its Handout placement.
- **owned-by:** [Map](../project/map.md) (`pins`).
- **joins:** [Note](note.md) (by path), [Handout](handout.md).
- **looks-like-but-is-not:** a [Ping](../tokens/ping.md) or a [Token](../tokens/token.md).

## If you change this

- **Hits:** `src/renderer/src/dm/NotePins.tsx`, `noteDrop.ts`, `tools/notePin.ts`, Revert's `revertedPins`, `src/core/notePinSession.test.ts`,
  `e2e/notePins.spec.ts` (known flaky drag).
- **Does not hit:** the Note's file.

## Surfaces

| Surface | Role |
|---|---|
| DM View | pins Notes from the Vault, opens them from pins |

## See

- Source: [`src/core/session/index.ts`](../../../../src/core/session/index.ts)
