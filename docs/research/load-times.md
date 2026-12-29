# Load times: findings for a spec

Measured on 2026-12-29 at `b157198a` (v1.4.0). This is input for step 2 of `CONTEXT.md` (`/grill-with-docs`, then
`/to-spec`); only the drawing fixes in the first section are built.

## The slow laptop: drawing without need (fixed on this branch)

The app was slow on the laptop with any Map, as both windows drew every pixel again 60 times a second, also with nothing
moving. The laptop draws two 2560×1440 monitors with its Intel graphics; the desktop PC's card hid the cost. The first
measurements below missed it: they used one 1920×1080 screen and looked at the start only.

Panning the DM View at 2560×1440, before → after. A frame has 16.7 ms at 60 fps; 95% of the frames came within p95.

| | DM View fps | DM View p95 | Table View fps |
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
7. **The Table View has no letterbox mask** when there is nothing to letterbox (`player/main.ts`).
8. **What stands still under the Effect Markers is one picture** (`StillLayer` in `frames.ts`): on the DM View the Map, Grid,
   Tokens and Fog, on the Table View all but the drifting Fog. Dragging a marker on the big Map with both windows open went from
   36–42 to 58–59 fps. It does not help panning, dragging a Token, or while a Concentration ring turns: those change the picture.

F7 on the DM View shows its frame rate over the last 30 seconds.

Still open, for the owner: edge smoothing (4× MSAA) is almost half of what is left. Without it the big Map also pans at 60 fps
with both windows open, but lines and Token edges are jagged. Next after that is the noise of a Tendrils Fog Edge,
about 3.5 of the 15 ms of a Table View frame; drawing it at half the resolution gained nothing.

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

## How it was measured

- Ubuntu laptop (i7-11800H, Intel UHD graphics, NVMe), on a hidden 1920×1080 GNOME session drawing on the real GPU.
- A real Project with one 5504×3072 PNG of 19 MB; the same Map four times with 20 Tokens (76 MB); a Project of 0.9 MB.
- Timestamps logged from a scratch copy, from launch to the first frame with the Map's image in it. Medians of 3 to 5
  starts, but one for `npm start` and for the first `npm run dev`. In-app times are 1 to 4 readings each.
- `npm run dev` was timed from `electron-vite`, without npm's own start.
- Apart from the cold-disk row, files were already in memory. Not measured: Windows, WSL, the NVIDIA GPU, a 4K table.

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

1. **`npm start` always builds.** `electron-vite preview` builds first unless given `--skipBuild`.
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

## Tried, and not worth a ticket

| Change | Start with the 19 MB Map |
|---|---|
| Minify the renderer (2.7 → 1.6 MB) | 1355 ms, from 1370: within noise |
| Also one fetch, and the Backdrop from the decoded image | 1319 ms; the Backdrop is ready 330 ms sooner |
| Also V8's code cache and the image over an own protocol instead of IPC | 1298 ms |
| `npm run dev` with only the 100 Phosphor icons in use | 3981 ms, from 4162 |
| `npm run dev` with Vite's `server.warmup` | 3804 ms, from 4162: one config line, if dev start matters |

Not a cause at today's sizes: reading a Project (8 ms for 19 MB), building the DM View's model (0.4 ms), a Library of 400 Stat Blocks
(11 ms; 3000 take 68 ms, read several times at start), listing 5000 Notes (27 ms).

## Proposed scope for the spec

In order of what the DM gains. Gains marked *expected* follow from the numbers above but were not built.

1. **A fast way to start on the laptop.** `npm start` without a build when nothing changed: 10.5 → about 1.5 s *(expected)*.
2. **An installed Linux package beside the AppImage**, such as a `.deb`: 3 → about 1.4 s *(expected, from the unpacked app)*.
3. **Keep decoded Maps.** Going back to a Map shows it at once *(expected)*. A Map of this size takes about 68 MB of
   graphics memory (5504 × 3072 × 4 bytes), so it needs a limit.
4. **Load the Map image once, and sooner**: ask for it while Pixi starts, and take the Backdrop colour from the decoded
   image. Up to 135 ms *(expected)* plus about 35 ms (measured).
5. **Autosave without freezing**: off the main thread, or reusing the unchanged images' checksums. It must keep
   the temp-file-and-rename safety and the flush on quit.
6. **Load `pdf-lib` and `electron-updater` when first needed**: up to 100 ms *(expected)*.

Suggested targets, on this laptop with the 19 MB Project: start to Map within 1.5 s however it is started, going back
to a Map within 100 ms, and main never blocked over 16 ms by an autosave. A first ticket could add the timestamps used here, so each
later ticket can show its gain.

## Questions for the owner

1. Which wait bothers you: starting the app, opening Maps, or something at the table? And on which computer?
2. How do you start it on game night? If with `npm start` or the dev server, scope 1 or 2 is the biggest gain and needs
   little code.
3. May `npm start` run an older build when sources changed, or must it check first?
4. How many large Maps does a Project hold? That sets the limit in 3 and how urgent 5 is.
5. May the Table View window stay loaded while Hidden? It would show almost at once, but ADR-0006 and the
   Hidden Mode need a look first.

## Found on the way: a separate bug

The packaged app no longer restarts itself through XWayland (ADR-0007). `relaunchThroughXWayland` stops when
`app.commandLine.hasSwitch('ozone-platform')` is true, and on Electron 39 that is **always** true: Electron sets it to
`wayland` or `x11` itself before the app's code runs. So on Ubuntu the AppImage stays on Wayland, where the Table View window may
not reach the picked Table Display. Until fixed, start it with `--ozone-platform=x11`. The switch was checked with a small
Electron app; where the AppImage's window lands was not. Fixing it adds a second start to every AppImage launch.
