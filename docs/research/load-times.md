# Load times and drawing: measurements

Measured on 2026-12-29 at `b157198a` (v1.4.0), on the owner's laptop. The drawing half is built (#495, ADR-0040). What to do about
loading is in #509, and #508 has what was put off: keeping decoded Maps, and a faster autosave. To measure the start again:
[the command](#measuring-the-start). Dragging a Token and a turning Concentration ring (#502) were measured on another
computer: see [their own part](#a-moving-token-and-a-turning-concentration-ring-502).

## The slow laptop: drawing without need (fixed in #495)

The app was slow on the laptop with any Map, as both windows drew every pixel again 60 times a second, also with nothing
moving. The laptop draws two 2560×1440 monitors with its Intel graphics; the desktop PC's card hid the cost. The first
measurements below missed it: they used one 1920×1080 screen and looked at the start only.

Panning the DM View at 2560×1440, before → after. A frame has 16.7 ms at 60 fps; 95% of the frames came within p95.

| | DM View fps | DM View p95 | Table View window fps |
|---|---|---|---|
| Small Map (0.9 MB, an Inverse Area) | 46 → 60 | 36 → 17 ms | |
| The same, Table View window open | 17 → 60 | 69 → 17 ms | 17 → 60 |
| Big Map (19 MB, 23 Areas, Tendrils, two animated markers) | 59 → 60 | 17 → 17 ms | |
| The same, Table View window open | 21 → 37 to 51 | 59 → 34 ms | 20 → 60 |

JavaScript took a few percent of the time; the graphics chip was the limit. What changed, in `src/renderer/src/render/`:

1. **The Map is drawn only when something changed**, and mist and Marker Textures alone 30 times a second (`frames.ts`).
2. **The Backdrop's Grid is drawn through a texture**, not under a mask as large as the window (`fog.ts`, `grid.ts`).
3. **What is revealed is drawn a little past the DM View's edges and kept while panning**, not drawn again each step (`fog.ts`).
4. **The mist's noise is worked out at a quarter of the resolution**; the Fog's edges are not (`mistFilter.ts`).
5. **The mask that keeps markers off Tokens** covers only where the two meet, and is drawn only with a frame (`fog.ts`).
6. **The Map image has mipmaps** (`mapImage.ts`), which take a third more graphics memory.
7. **The Table View window has no letterbox mask** when there is nothing to letterbox (`player/main.ts`).
8. **What stands still under the Effect Markers is one picture** (`stillLayer.ts`): on the DM View the Map, Grid,
   Tokens and Fog, on the Table View window all but the drifting Fog. Dragging a marker on the big Map with both windows open went from
   36–42 to 58–59 fps. It does not help panning, which changes the whole picture.

F7 on the DM View shows its frame rate over the last 30 seconds. The table is from before the last fixes (the graph's place, no Grid
or Fog Edge drawn again when it stays the same, and `main` merged in). With those the owner measured the laptop again on
2026-12-31: both frame rates #495 asks for are reached, also in the normal power mode (p95 with the big Map and the Table View window open: at
least 35 fps while panning and 55 fps while dragging an Effect Marker).

What is left of the time: edge smoothing (4× MSAA) is almost half. Without it the big Map also panned at 60 fps with both windows
open, but with jagged lines, so it stays on (ADR-0040; the edges of Tokens were jagged too, but smooth themselves since #502). Next is the noise of a Tendrils Fog Edge, about 3.5 of the
15 ms of a frame of the Table View window; drawing it at half the resolution gained nothing.

## A moving Token and a turning Concentration ring (#502)

Measured on 2026-12-31 on a Windows PC with an RTX 3070, not on the laptop: both windows at 2560×1440, a 5504×3072 Map, a Tendrils
Fog Edge and 20 Tokens in Combat, `9046bbc` (v1.5.0) → `f416078` (with #502). Both ran at the monitor's rate before and after, so
the frame rate shows nothing here. How many times each frame can draw over all pixels of the window:

| | DM View | Table View window |
|---|---|---|
| A ring turns, nothing else moves | 94 → 6 | 70 → 21 |
| An Effect Marker dragged while a ring turns | 94 → 6 | 70 → 22 |
| A Token dragged while a ring turns | 96 → 8 | 70 → 21 |
| An Effect Marker dragged while three rings turn | 96 → 6 | 75 → 25 |
| A Token on its Path, no ring | | 68 → 18 |
| For comparison: an Effect Marker dragged, no ring | 5 | 6 → 19 |

**This overstates the gain.** It counts for every draw call all pixels that call may reach: the whole window, or the part it is cut off to.
A letter counts as much as the Map, so before #502 it is little more than the number of draw calls. It overstates a loss as well: since the
edges of Tokens are smooth, the outline of each that Effect Markers leave out is a draw call of its own, 20 more in each frame
of the Table View window, for a few small discs. The time on the graphics card says more. In ms a frame, the quickest of three
goes, with one window drawing at a time; "apart" is 8 Squares or more from each other, "close" is 2 Squares:

| | 2560×1440 | Four times the pixels | Draw calls at 2560×1440 |
|---|---|---|---|
| DM View, 1 ring | 0.29 → 0.26 | 1.05 → 0.41 | 96 → 83 |
| DM View, 3 rings close | 0.31 → 0.28 | 1.14 → 0.43 | 98 → 83 |
| DM View, 6 rings close | 0.35 → 0.16 | 1.04 → 0.46 | 101 → 84 |
| DM View, 3 rings apart | 0.32 → 0.88 | 1.05 → 0.93 | 98 → 235 |
| DM View, 6 rings apart | 0.37 → 1.25 | 1.05 → 1.54 | 101 → 315 |
| Table View window, 1 ring | 0.68 → 0.75 | 1.66 → 1.75 | 75 → 99 |
| Table View window, 3 rings close | 0.54 → 0.59 | 1.69 → 1.80 | 81 → 99 |
| Table View window, 6 rings close | 0.57 → 0.60 | 1.70 → 2.07 | 89 → 100 |
| Table View window, 3 rings apart | 0.54 → 0.99 | 1.67 → 1.89 | 81 → 237 |
| Table View window, 6 rings apart | 0.59 → 0.95 | 1.66 → 1.88 | 89 → 240 |
| Table View window, a Token on its Path | 0.56 → 0.52 | 1.86 → 1.74 | 72 → 30 |
| Table View window, 4 Tokens on their Paths | 0.50 → 0.60 | 1.67 → 1.74 | 72 → 168 |

- **Rings far apart cost this card more than before**, as each part drawn again goes through the whole scene once: it has pixels to spare,
  and pays for draw calls. Parts are drawn as one where that takes at most 100,000 pixels more (`stillLayer.ts`), which is what
  makes rings close together cheap. With 250,000, three rings apart would take the DM View 0.21 ms here; that was not chosen, as the laptop
  is short of pixels. What a pixel and a draw call cost the laptop is an estimate from the numbers above, not measured.
- JavaScript takes 0.2 to 0.3 ms a frame with one ring, as before, and 0.5 to 0.7 ms with three or six apart, where it was 0.2 to 0.3.
- **A dragged Token stands still on the DM View** until the DM lets go; only its landing place moves. So without a ring, dragging one was
  already as light as dragging a marker. The ring was the cost: it had both windows drawn whole with every frame.
- **The frame in which a Token is dropped**, or anything else draws all Tokens again, takes less JavaScript: with 20 Tokens 6.7 → 1.8 ms on the
  DM View and 4.5 → 1.4 ms on the Table View window. The card takes 1.18 → 0.91 ms and 1.24 → 1.70 ms, with two to four times the draw calls.
  With 60 Tokens JavaScript takes 16.8 → 2.1 and 10.3 → 2.0 ms, the card 3.89 → 1.07 and 2.33 → 0.77 ms: with that many the whole
  window is drawn, not parts of it.
- **Without a graphics card**, at 1280×720, where every pixel costs time, a frame of the DM View with one ring turning takes 24 ms, from 60
  while a marker was dragged and 67 while a Token was. That is as long as without a ring. A frame of the Table View window takes 210 to 235 ms, from 195 to 253:
  its drifting Fog, drawn with every frame, is nearly all of it. Without a ring it takes 12 to 15 ms longer than before, by those 20 draw calls.
- Not measured: the laptop. #502 asks for a p95 of at least 55 fps there for both kinds of drag; F7 shows it.

## Builds and `npm run dev` (#512)

Measured on 2027-01-01 on a Windows PC (Ryzen 7 5800X), not on the laptop: `2a6561d4` against the same with #512. Before and after took
turns, with no other build or test running; a round in which one did run was thrown away whole. Median, and the range:

| | Rounds | Before | After |
|---|---|---|---|
| A whole build | 6 | 11.35 s (11.0 to 12.4) | 7.08 s (6.7 to 7.3) |
| `npm run dev`, until the DM View shows | 6 | 4.97 s (4.9 to 5.0) | 4.65 s (4.6 to 4.7) |
| The same with Vite's cache empty, as after an install | 5 | 5.67 s (5.65 to 5.7) | 5.68 s (5.6 to 5.7) |

`npm run dev` was timed with an empty Project, npm's own start included.

- **The unused icons are out of the build.** It read 7884 modules to show 103 icons. An import from the main file of an icon package reads
  every icon in it, also when only its `IconContext` is used, and the unused ones are dropped at the very end. Without Phosphor's 3547 are
  left, and 1348 without Lucide's as well. Phosphor's imports stay as they were: `onlyUsedIcons` in
  `electron.vite.config.ts` points each to the icon's own file. The two Lucide icons are imported from theirs.
- **The app is the same.** The built DM View has the same 101 Phosphor icons with the same drawings as before, and the same number of
  lines. Only the order and the names the bundler makes up differ.
- **`npm run dev` prepares the DM View's modules while Electron starts** (`prepareDmView`). Vite's own setting for it, `server.warmup`,
  was as quick with a filled cache, but made a start with an empty one 0.3 s slower (5.63 → 5.96 s, each of 4 rounds). It begins while Vite
  still searches the code for packages to bundle, and both need the same thread: that search took 2.5 to 2.9 s instead of 0.6 to 0.7. So now it waits
  for the search to end. The cache is also empty after a start from another worktree with the same `node_modules`, as they share it.
- **Hot reload is as quick as before**: a stylesheet shows after about 50 ms, a component after 140 to 230.
- Tried and left out: preparing every file of the DM View by name, not just the first, which was slower than that in each of 6 rounds
  (an earlier run, in which other work may have run beside it).

## Show until the Table View window is visible (#514)

Measured on 2027-01-01 on the same Windows PC, `5c0a0e2b` against the same with #514: a Sent Map of 5504×3072 (17 MB), old and new in turn, 4 starts of
each with 3 Shows Windowed (1280×720) and 3 Fullscreen (2560×1440). Median, and the range, in ms:

| | | Before | After |
|---|---|---|---|
| Windowed | the window is visible | 125 (120 to 135), black | 493 (443 to 590), with its Map |
| | its Map is on it | 430 (400 to 474) | the same moment |
| Fullscreen | the window is visible | 129 (114 to 166), black | 561 (469 to 584), with its Map |
| | its Map is on it | 450 (413 to 538) | the same moment |

- So players see the Map 60 to 110 ms later than before, and nothing before it. About 40 to 50 ms of that is the picture being handed over.
- **An invisible window gets one frame a second**, after its first few. Waiting for two of them took 1.1 to 1.9 s, and `backgroundThrottling: false` did not
  help. Taking a picture (`capturePage`) has the page begin a frame at once, but that picture is the one of before, 8 of 8 times on Windows and Linux. So main
  takes them until the page begins its third frame: 20 to 49 ms, and the new picture 9 of 9 times (`handOver` in `src/main/tableViewWindow.ts`).

## A Sent Map replaces another (#516)

Measured on 2027-01-01 on the same Windows PC, `7012e4ee` against the same with #516: a Map of 5504×3072 (17 MB) Sent while a small one is on the table,
old and new in turn, 3 starts of each with 4 Sends. From the Send until players see it: median, and the range, in ms:

| | Before | After |
|---|---|---|
| the old Map goes | 35 (32 to 37) | 267 (256 to 311) |
| the new Map is there | 266 (256 to 294) | the same moment |
| no Map in between, only the Backdrop with the new Fog and Tokens | 233 (221 to 258) | 0 |

So the new Map comes just as soon, and players keep the old one until then.

## The open Map is loaded ahead (#517)

Measured on 2027-01-01 on the same Windows PC, which has a graphics card, `cdce10fc` against the same with #515 and #517: a Map of 5504×3072 (17 MB) opened
while a small one is on the table, and Sent 1.1 s later. Old and new in turn, 2 starts of each with 5 Sends, with the PC in light use beside it
(under a fifth of the processor). Median, and the range, in ms:

| | Before | After |
|---|---|---|
| From the Send until players see the Map | 275 (224 to 434) | 21.5 (15 to 36) |
| From opening it until the DM View has it | 294 (242 to 437) | 288 (242 to 446) |
| The longest time without a new picture on the table while it loads | 71 (57 to 142) | 69 (57 to 110) |

- **The image goes to graphics memory ahead too.** Loaded ahead but handed over only in the frame that draws it, the Send took 57 ms (51 to 68) instead of 18
  (16 to 28), one start of each.
- **The DM View goes first.** Without the wait of 0.3 s both windows loaded the image at once, and the DM View had it after 335 ms instead of 270.
- **Memory**, with one-colour Maps of the same size, for the whole app: with another Map open than the shown one, the graphics card holds 731 MB instead of 637, so
  94 MB more, and the Table View window's own memory is 178 MB instead of 112. After opening 12 more Maps in a row it is the same (710 to 719 MB, and 179 to 182),
  and once that Map is Sent it is back at 638 MB and 118.
- A freed image is closed as well. Before, the one of the Map that left the table stayed until the browser cleaned up: 181 MB instead of 118 after that Send.

## Summary

The app itself starts in about 1.4 s, even with a 19 MB Map. The long waits come from **how it is started**: every way the
README gives for Linux adds 1.6 to 9 s. Inside the app, the wait is the Map image, which is **read and decoded again
every time**, and a full save that **freezes the main process** shortly after each change.

| Start, until the Map shows | Time | Extra |
|---|---|---|
| Built app, unpacked | 1.4 s (1.6 s from a cold disk) | |
| AppImage | 2.9 s, 3.2 s on a Wayland session | about 1.6 s, unpacking its compressed files |
| `npm run dev` | 4.2 s, 4.9 s the first time | 2.8 s: 1.2 s building main, 1.6 s loading modules one by one |
| `npm start` | 10.5 s | 9 s: it builds the whole app every time |

| Inside the app | Time |
|---|---|
| Opening another Map in the Project, also one seen before | 300 to 470 ms, each time |
| File → Open Project | 470 to 490 ms (190 ms with a 0.9 MB Map) |
| Showing the Table View window, until its Map shows | 600 to 650 ms, each time |
| Autosave, main process frozen | 52 ms with one 19 MB Map, about 205 ms with four |

## Measuring the start

```sh
npm run measure:start                                        # npm start and npm run dev, 5 starts each
npm run measure:start -- start dev ~/DnD-Splitter.AppImage   # with an AppImage too (on Linux), or more than one
npm run measure:start -- start --starts 15                   # only npm start, 15 times
```

It starts the app in each way in turn and prints the median and the spread of the time from the start command, `npm` included, until the DM
View has drawn the first frame with every Map Piece of the open Map in it. A second later the app shows the Table View window by itself, and a second table
has the time from that Show until the window is visible, which is when it has its Map (#514). If nothing was Sent yet, Show is not timed. Close the app and heavy programs first, and leave the computer alone:
the app's windows come and go. `--hidden` starts it on a screen nobody sees, as the e2e tests do.

- **It uses a copy of your last Project**, Library, settings and Notes folder, in a temporary folder that is gone afterwards. Your own files are
  only read. In the copy the check for updates is off, so an AppImage can't replace itself; what that check costs is not in the time.
- **A first start of each way is not counted.** It builds what has to be built, and fills Electron's caches, as they are for a DM who started the app
  before. `npm run dev` leaves its own files in the build folder, so each `npm start` after it gets such a first start again: the time is that
  of an `npm start` with nothing to build.
- **A start that crashes, or takes over a minute,** is shown with what the app said and not counted.
- The app tells the times itself, in the file that `DND_SPLITTER_TIMES` names, and only when that is set. So an AppImage of version 1.5.0 or older can't
  be measured.

### On the owner's laptop (#509)

Measured by the owner on 2027-01-02 at `bbd0701b` on the Ubuntu laptop below, with a 19 MB Project (a Map of 5504×3072). Median, and the range:

| | Until the Map shows | From Show until the Table View window is visible |
|---|---|---|
| `npm start`, nothing changed (5 starts) | 1.53 s (1.50 to 1.91) | 0.64 s (0.62 to 0.79) |
| `npm run dev` (4 of 5 starts) | 4.37 s (4.04 to 4.48) | 0.80 s (0.76 to 1.08) |

- The 4.2 s of `npm run dev` above left out npm's own start, which is in these times. npm took some 0.4 s on a Windows PC's WSL; on the laptop
  it was not measured.
- **The fifth `npm run dev` never drew its Map.** A crash that looks the same was found in WSL, in 19 of 31 starts: React mounts the DM View twice in
  development, and the first view's Pixi, when it started after the second's, emptied the pools both share as it was destroyed. Since #513
  the second view draws soon enough for that to matter. A build mounts the view once, so `npm start` and the released app can't have it.

## How it was measured

- Ubuntu laptop (i7-11800H, Intel UHD graphics, NVMe), on a hidden 1920×1080 GNOME session drawing on the real GPU.
- A real Project with one 5504×3072 PNG of 19 MB; the same Map four times with 20 Tokens (76 MB); a Project of 0.9 MB.
- Before there was a command for it: timestamps logged from a scratch copy, from launch to the first frame with the Map's image in it. Medians of 3 to 5
  starts, but one for `npm start` and for the first `npm run dev`. In-app times are 1 to 4 readings each.
- `npm run dev` was timed from `electron-vite`, without npm's own start.
- Apart from the cold-disk row, files were already in memory. Not measured: Windows, WSL (but for the
  launcher script, at the end), the NVIDIA GPU, a 4K table.

## Where the 1.4 s of a built start goes

| Until | At | Took |
|---|---|---|
| Main's modules are loaded | 267 ms | 267 |
| Electron is ready, Project read, window made | 395 ms | 128 (reading the Project: 32) |
| The DM View's scripts have run | 676 ms | 281 |
| Pixi and the fonts are ready, first model arrives | 811 ms | 135 |
| The Map image's bytes arrive | 996 ms | 185 |
| The image is decoded | 1294 ms | 298 |
| The Map shows | 1370 ms | 76 |

An empty Project gets its first model at 797 ms, so the Map image is about 560 ms of the start.

## Causes

1. **`npm start` always builds** (until #511). `electron-vite preview` builds first unless given `--skipBuild`.
2. **The AppImage reads everything through a compressed file system.** The same files unpacked start in 1.4 s.
3. **The Map image waits for everything else, then loads twice.** `MapView.init` must finish before `api.ready()`
   (`App.tsx`), and only the model that follows asks for the image. `MapPieceLayer` fetches it to draw and
   `provideMapPixels` fetches it again for the Backdrop colour, decoding it twice more (`render/mapImage.ts`).
4. **Decoded Maps are thrown away.** `MapPieceLayer.freeUnused` drops each image the open Map does not use, so going back
   to a Map loads it from zero. The Table View window is destroyed when Hidden, so showing it starts a new page.
5. **Every autosave rewrites every image.** `Session.save` zips the whole Project synchronously in main, 800 ms after a
   change, even when one Token moved. `fflate` copies and checksums all image bytes each time. Meanwhile main answers
   no window. Opening a Project also does this at once (`replaceSession` → `saveNow`).
6. **Main loads two libraries it seldom needs at start**: `pdf-lib` (about 54 ms) and `electron-updater` (about 48 ms).

## Tried, with little gain

| Change | Start with the 19 MB Map |
|---|---|
| Minify the renderer (2.7 → 1.6 MB) | 1355 ms, from 1370: within noise |
| Also one fetch, and the Backdrop from the decoded image | 1319 ms; the Backdrop is ready 330 ms sooner |
| Also V8's code cache and the image over an own protocol instead of IPC | 1298 ms |
| `npm run dev` with only the 100 Phosphor icons in use | 3981 ms, from 4162 |
| `npm run dev` with Vite's `server.warmup` | 3804 ms, from 4162: one config line, if dev start matters |

Not a cause at today's sizes: reading a Project (8 ms for 19 MB), building the DM View's model (0.4 ms), a Library of 400 Stat Blocks
(11 ms; 3000 take 68 ms, read several times at start), listing 5000 Notes (27 ms).

Found on the way: the AppImage stayed on Wayland, as the restart that had to bring it to XWayland never happened (#501). A launcher
script now picks XWayland before Electron starts. Measured on WSL on 2026-12-31, that takes 4 ms, where a second start would add 0.8 s.
