---
type: object
cluster: screens
universe: live
status: verified: 2027-01-02 da906386
title: Table View window
entity: src/renderer/src/player/main.ts
description: "The display-only window the players see."
---

# Table View window

The display-only window the players see: the Shown Map as last Sent, under Fog, plus live Effect Markers, Pings, the Ruler,
Handouts and the Turn Order Strip (`src/renderer/src/player/main.ts`, loaded from `player.html`). Its life (shown or Hidden, on which
display, when it appears) is main's: `TableViewWindow` in `src/main/tableViewWindow.ts`.

## Why this shape

Players must never see something the DM has not chosen to show. So it draws only `playerModel()`, built from the
last Send (`SentState`), not from the DM's working state; a null model keeps it black. Effect Markers, combat,
Pings and the Ruler are the exception: live by design (ADR-0008, ADR-0013).

## Shape

- `render()` draws the model; nothing Sent yet means `world.visible = false` (black).
- **The window appears with its Map (#514).** It is shown, but not on the screen yet. `appear()` in the page (`Incoming`, `src/renderer/src/player/incoming.ts`) waits for the Map's images (`imagesLoaded()`), draws and tells main
  the number of the model it drew (`playerModelDrawn`); main then shows the window, unless it sent a newer model meanwhile or the DM hid it.
  Black appears at once: nothing was Sent yet and the DM showed it from Settings, or another Project was opened. Show and Send (#518) Sends first, so it opens with the Map. After 4.5 s (`LIMIT_MS`) it appears with what there is: the Backdrop where an image did not come.
- An invisible window gets its first few frames and then one a second, so **nothing before `visible` may wait for a frame**: the page draws by itself
  (`app.resize()`), and main has it hand that picture over (`handOver`). `mapDrawn` of the DM View, which waits for frames, would add a second.
  One `capturePage` of an invisible window still gives the picture of before, so `handOver` takes them until the page has begun its third frame.
- **Players keep the window they have while the DM switches it (#515)**, between Windowed, Fullscreen and Table Displays. Main then has two: `opened`, the one
  the DM chose last, and `leaving`, which players still see. `send` goes to both. The new one is black until its first frame is on the screen, so
  `replaceLeaving` shows it under the old one, which it keeps on top, and closes that one after it. A window that is covered gets no frames, so its page is kept
  drawing meanwhile (`setBackgroundThrottling`), and openbox puts a Fullscreen one over all others, so it gets Fullscreen only then.
  The old one closing is not Hidden; its X is, and Hide closes both. Switching back to where the
  old one is keeps it. An old one whose display is unplugged goes at once.
- A Fullscreen window is made Fullscreen only when it appears: on Linux it would be on the screen from the start, black, also with `show: false`.
- Until `visible` everything Sent is at once in its place: no easing, glides or Fog that fades.
- **A Sent Map replaces the old one in one go (#516).** `Incoming.take()` gets every model. When its Map has images the one on the table has not, it has them
  loaded (`MapImages.load`, which draws nothing) and shows the model once they are there, or after 5 seconds. Until then it draws `whileMapLoads`: what
  players had, with the Strip, the Table Display's settings and, if it is the same Map on the same Grid, Effect Markers, Pings, the Ruler and
  the marks of Tokens in Combat as they are now. So the scene (`main.ts`) gets only what it is to draw; what was Sent last (`latest`) stays in `Incoming`.
- **The open Map is loaded ahead (#517)**, so that a Send shows it at once. Main names its images with every model (`openMapImages()`, `onLoadAhead`): their
  ids and file types, and nothing else of a Map that was not Sent. `loadAhead()` loads them once players see the window and wait for no image, 0.3 s
  after the DM opened the Map, as the DM View loads the same ones first. They go to graphics memory as they come in (`uploadWith`): in the first frame
  that draws it, a large Map takes some 40 ms for that.
- `MapImages` (`src/renderer/src/render/mapImages.ts`) keeps the images of the Map on the table and those last asked for with `load`, and frees all others. So every `load` names all that
  has to stay; while players wait for a Sent Map that is that Map's images alone.
- `tokens` are the Tokens players see at rest. `passingTokens` end under Fog and are drawn only while `TokenGlides` has them on
  their Path (ADR-0026, #245); `tokens.concealed` leaves out a Token past the Map edge where no Fog covers it.
- The Strip and the Tokens are drawn only when their key (`drawnStrip`, `drawnTokens`) changes (#461): anything new they depend on goes in that key.
- The Map is drawn only when something on it changed, 30 times a second while only the mist or a Marker Texture moves (`paceFrames`
  in `src/renderer/src/render/frames.ts`, ADR-0040). Pixi sees what is added, moved or redrawn; a change inside a texture or a shader's settings
  has to be reported, as `FogLayer.changed` does, or the old picture stays.
- `under` (`StillLayer`) holds what stands still under the Effect Markers: the Backdrop, Map, Grid and Tokens. While only a marker moves
  it is shown as one picture. The Fog drifts, so it is not in it. While a Token travels its Path or its Concentration ring turns, only the part of
  the picture round it is drawn again (#502), so nothing in `under` may be drawn through a filter.
- The Strip is HTML, laid on whole pixels of the screen (`whole` in `strip.ts`): turned to another edge it would be blurred between them. It also
  covers the pixels in which a letterboxed Table Display ends, so no Map shows beside it.
- The letterbox mask is there only when the window is not the Table Display's shape.
- Drawing helpers come from `src/renderer/src/render/` (shared with the DM View); Strip and Handouts from
  `src/renderer/src/player/`.
- `TableViewWindowModel` is the whole contract, but for the [Theme](theme.md) (`onTheme`) and which images to load ahead (`onLoadAhead`), which come by themselves.

Citations: `src/renderer/src/player/main.ts:77`, `:131`, `:175`, `:189`, `:211`, `:218`, `:240`, `:311`; `src/renderer/src/player/incoming.ts:8`, `:10`, `:36`, `:80`, `:112`, `:130`, `:135`; `src/renderer/src/player/transition.ts:126`, `:210`; `src/renderer/src/player/strip.ts:208`;
`src/renderer/src/render/mapImages.ts:19`, `:31`, `:37`, `:62`, `:73`, `:78`; `src/renderer/src/render/frames.ts:22`; `src/renderer/src/render/stillLayer.ts:60`; `src/main/index.ts:132`; `src/main/tableViewWindow.ts:10`, `:45`, `:62`, `:73`, `:135`, `:180`, `:200`, `:240`, `:296`;
`src/core/types.ts:921`; `src/core/session/index.ts:804`, `:1277`; `src/core/session/state.ts:240`.

## Connected to

- **owns:** nothing stored.
- **owned-by:** main, placed by [Table Display](table-display.md).
- **joins:** `SentState` via `playerModel()`; [Table View rectangle](table-view-rectangle-and-table-zoom.md).
- **looks-like-but-is-not:** a second DM view; it has no controls.

## If you change this

- **Hits:** `TableViewWindowModel` and `playerModel()`, `src/renderer/src/render/` (shared drawing), e2e pixel checks
  (`e2e/pixels.ts`), how often it draws (`e2e/frameLimit.spec.ts`), what its first picture has, also after a switch (`e2e/tableViewAppears.spec.ts`) and every
  picture while another Map takes over, and what the window is told and keeps of the open Map (`e2e/sentMapReplaces.spec.ts`).
  A new kind of image players see comes in after the window appears or the Map changes, as Token Images do, unless `appear()` and `take()` wait for it.
  A new part of `TableViewWindowModel` that is live goes in `whileMapLoads`, or it stands still while a Sent Map loads.
- **Does not hit:** [Unsent Changes](unsent-changes.md) counting, unless what players see changes.

## Surfaces

| Surface | Role |
|---|---|
| players | look at it |
| DM | shows, hides and places it |

## See

- Source: [`src/renderer/src/player/main.ts`](../../../../src/renderer/src/player/main.ts), [`src/main/tableViewWindow.ts`](../../../../src/main/tableViewWindow.ts)
- As built: [ADR-0006](../../../adr/0006-player-screen-changes-only-on-send.md), [ADR-0040](../../../adr/0040-the-map-is-drawn-only-when-something-changed.md)
