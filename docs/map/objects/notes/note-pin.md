---
type: object
cluster: notes
universe: live
status: verified: 2027-01-02 730a231b
title: Note Pin
entity: src/core/session/index.ts
description: "A Note, image or Story Board pinned to a spot on the Map; DM-only unless shown as a Handout, which a Story Board never is (#317, #531)."
---

# Note Pin

A Note, image or [Story Board](story-board.md) pinned to a point on a Map (`NotePin`, #317, #531), so the DM finds the room's notes where the room is.

## Why this shape

DM-only, like Area names: never an Unsent Change, and Revert keeps pins (only their Handouts go back to the last Send).
A pin holds the Note's path, not its text, so the Note stays a file. When the Note is renamed or moved, every pin on
every Map and in undo history follows (`moveNotePins`, no undo of its own). A pin whose Note is gone or in `.trash`
shows as missing.

A Story Board's pin is never for players, and the core sees to that whatever the DM View offers (see [Handout](handout.md)).

## Shape

- `NotePin`: `id`, `path`, `x`, `y`, `handout?` (set while shown: width, middle, `stats`).
- Commands in Session: `addNotePin`, `moveNotePin`, `removeNotePin`, `moveNotePins`.
- `inTrash`, `pinMissing`, `noteName`, `pinLabel` (`src/core/notePins.ts`).
- Looks (#429): a slip of paper with a folded corner (`Slip` in `NotePins.tsx`), in the Theme's `gold` and the
  `accent-ink` that reads on it; the two swapped while shown to players, grey and dashed when missing. Its square stays 28 px.
- A click opens its Note in the Reading window, Ctrl+click or Keep open in its split button in a window that is kept open
  (`openPin`, `src/renderer/src/dm/App.tsx:498`; `src/renderer/src/dm/NotePins.tsx:134`, `:199`, `:215`), which leaves the pin as drawn, its whole name too, in sight (`pinBox`, `:13`). In the interface "Pin" means only this: a window is "kept open" (#394).
- What it pins is asked of its path (`fileKind`, `src/core/noteLinks.ts:48`), never saved. A Story Board's pin has a `GraphIcon`, and its split button only Open here (`src/renderer/src/dm/NotePins.tsx:172`, `:202`, `:214`): a board has one window, which is always kept open.
- Made from the Vault window's Notes (#399): Pin on Map on a Note's, image's or Story Board's row, then one click on the Map (`notePinTool`, `src/renderer/src/dm/tools/notePin.ts:5`),
  or by dragging the row there, also over an Item window. Other files and folders cannot be pinned (`opens`, `src/renderer/src/dm/NotesSection.tsx:427`; `drop`, `src/renderer/src/dm/NotePins.tsx:99`).
- Format 21's single `notePath` becomes a pin at the Map's centre on load.

Citations: `src/core/types.ts:988`; `src/core/session/state.ts:177`, `:179`; `src/core/session/index.ts:133`, `:499`, `:654`, `:878`,
`:884`, `:891`, `:896`; `src/renderer/src/dm/NotePins.tsx:16`; `src/renderer/src/dm/styles.css:1068`, `:1075`, `:1252`; `src/core/notePins.ts:2`, `:5`, `:11`.

## Connected to

- **owns:** its Handout placement.
- **owned-by:** [Map](../project/map.md) (`pins`).
- **joins:** [Note](note.md) and [Story Board](story-board.md) (by path), [Handout](handout.md).
- **looks-like-but-is-not:** a [Ping](../tokens/ping.md) or a [Token](../tokens/token.md).

## If you change this

- **Hits:** `src/renderer/src/dm/NotePins.tsx`, `noteDrop.ts`, `tools/notePin.ts`, Revert's `revertedPins`, `src/core/notePinSession.test.ts`,
  `src/core/storyBoardPinSession.test.ts`, `e2e/notePins.spec.ts` (known flaky drag), `e2e/storyBoardPins.spec.ts`.
- **Does not hit:** the Note's file.

## Surfaces

| Surface | Role |
|---|---|
| DM View | pins Notes, images and Story Boards from the Vault, opens them from pins |

## See

- Source: [`src/core/session/index.ts`](../../../../src/core/session/index.ts)
