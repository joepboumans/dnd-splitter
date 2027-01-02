---
type: object
cluster: notes
universe: live
status: verified: 2027-01-02 730a231b
title: Handout
entity: src/core/session/handouts.ts
description: "A Note Pin's card shown to players through Send (#319)."
---

# Handout

A shown Note Pin's card: the Note rendered as HTML, or one image, placed on the Map for players (#319). Players get it
through Send.

## Why this shape

Session cannot read files or render Markdown, so the DM View reads the Note, renders it and hands Session the
content (`setHandoutContent`, unsaved and outside undo). Image bytes are kept by content id outside `PrepState`. On
Send the current content is frozen into `SentState.handouts`, so players keep seeing what was Sent even if the Note
changes; the Note's path and Show HP and AC never reach players.

A [Story Board](story-board.md) never reaches players (#531), which the core holds to by itself: `showHandout` refuses its pin,
`liveHandouts` leaves it out (an image shown and then renamed to `.canvas`), and `Session.load` takes the mark off such a pin and such a card out of the
last Send. In a shown Note a link to a board is left out with its text, as the text names it, and so is a board in the Note's properties (`leftOut` in `renderNote`).

## Shape

- On the pin: `handout` (`width`, default `HANDOUT_SQUARES` = 6 Squares; `x`, `y`; `stats`).
- `Handouts`: `content` by pin id, `images` by content id. `SentHandout` (`pinId`, `path`, place, `html`, `images`).
- Commands: `showHandout`, `hideHandout`, `moveHandout`, `setHandoutStats`, `setHandoutContent`.
- `liveHandouts`, `revertedPins`, `pruneHandoutImages`; saved as `handout-images/` in the Project file.
- Drawn: `src/renderer/src/player/handouts.ts`, `src/renderer/src/render/handoutCard.ts`, `src/renderer/src/render/handoutHtml.ts`; content made in
  `src/renderer/src/dm/HandoutOutline.tsx` and `handoutContent.ts`.

Citations: `src/core/session/handouts.ts:9`, `:18`, `:25`, `:30`, `:83`, `:85`, `:96`, `:105`; `src/core/session/index.ts:632`; `src/renderer/src/dm/noteRender.ts:106`; `src/core/session/state.ts:261`, `:268`;
`src/core/types.ts:157`, `:998`; `src/renderer/src/dm/HandoutOutline.tsx:46`.

## Connected to

- **owns:** its rendered content and images.
- **owned-by:** [Note Pin](note-pin.md).
- **joins:** [Note](note.md), [Unsent Changes](../screens/unsent-changes.md) (`handouts`), [Table View window](../screens/table-view-window.md).
- **looks-like-but-is-not:** an Item window, which is DM-only.

## If you change this

- **Hits:** `SentState.handouts`, Revert, the handout renderers, [Project file](../project/project-file.md),
  `src/core/handoutSession.test.ts`, `src/core/storyBoardPinSession.test.ts`, `src/renderer/src/dm/noteRender.test.ts`, `e2e/handouts.spec.ts`.
- **Does not hit:** the Note's file.

## Surfaces

| Surface | Role |
|---|---|
| DM View | shows, moves, sizes Handouts |
| Table View window | sees them as last Sent |

## See

- Source: [`src/core/session/handouts.ts`](../../../../src/core/session/handouts.ts)
