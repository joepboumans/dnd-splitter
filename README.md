# DnD Splitter

A two-screen battlemap for in-person D&D. The DM controls the Map on the **DM Screen**; a monitor laid flat on the
table runs the **Player Screen**, which shows only the revealed Areas at **Table Scale** (one Square per inch) so
physical minis fit the Grid. See `GLOSSARY.md` for vocabulary and `docs/adr/` for key decisions.

## Using it

The DM Screen has a top bar (File, Player Screen, undo/redo, Revert, Centre on my view and Send), a tool rail on the
left, and a right panel that shows the selection, else the active tool's options, else the Areas and Effect Markers
lists. Hover a rail icon for its name, shortcut and how to use it.

1. Open the **File** dialog (folder icon) and **Import Map…** a PNG/JPG or a Dungeondraft `.dd2vtt` (its Grid
   Calibration is read automatically), then pick where to save the Project. Everything autosaves to that
   `.dndsplit` file; the last Project reopens on launch. **Open…** and **Save as…** are there too.
2. Fit the Grid with the **Calibrate** tool (C, at the bottom of the rail): type the battlemap's size in Squares (e.g.
   21 × 27; the larger number goes on the image's longer side) and press **Fit Grid**, or type pixels per Square and
   offset in its panel, or click two Grid corners on the Map and enter how many Squares apart they are, then **Apply**.
3. Draw Areas with **Polygon** (P) or **Rectangle** (B); **Edit corners** (E) moves the corners of the selected
   Area. Corners snap to the Grid; Shift-click a Polygon corner, or Shift-drag a corner in Edit corners, to place it
   Off-Grid, and right-click or Backspace takes back the last Polygon corner. Areas have a Soft Edge on both screens:
   the Fog thins out over a narrow band instead of stopping at a hard line. With one Area selected, new Shapes are
   added to it, else they make a new Area. New Areas start hidden.
4. In play, double-click an Area to reveal/hide it (**Select** tool, S, the default). A single click only selects;
   Shift-click selects several for a bulk reveal in the right panel. Drag empty space to pan.
5. Move the Player Viewport with the **Player Viewport** tool (V) or arrow keys, or jump it to where you are looking
   with **Centre on my view** (F). Rotate it in the Player Viewport tool's options in the right panel. Set the
   Player Display's diagonal (inches or cm; default 58 cm, about 23") in the **Player Screen** dialog (monitor icon).
   The resolution is detected from the Player Display in real panel pixels, whatever the OS display scaling; type
   another to override it (Windowed, the typed one is used) or press **Use detected**. These apply at once.
6. Place Effect Markers with the **Sphere**, **Cone**, **Line** and **Cube** tools (M cycles through them): drag
   from the Origin, the length sets the size and the direction the rotation; hold Shift to place it Off-Grid with
   free rotation. A click places the default size. Select one to edit it in the right panel; drag to move (Shift:
   Off-Grid), drag the handle at its far end (a sphere's edge) to resize and turn it about its Origin, R/Shift+R to
   rotate, Delete (or Backspace, unless a Polygon is being drawn) to remove. Effect Markers reach the Player Screen as
   you change them, without a Send, and fade in and out as they appear or go; players watch a drag as it happens,
   and Esc mid-drag puts their screen back as it was. Tick **Hidden from players** to prepare one out of sight.
7. In the Player Screen dialog, pick the Player Display (or Windowed) and press **Show Player Screen**, then press **Send**
   whenever players should see your changes. Apart from Effect Markers, the Player Screen changes only on Send: it
   is black until the first one, and goes black again when you open a Project or import a Map (Effect Markers
   come back with the next Map shown). The button reads **Send N changes**, and Areas players can't see yet are
   tagged *unsent*. **Revert** puts your screen back to what players see, leaving Effect Markers as they are.

**Enter** Sends, the same as the Send button, unless you are typing in a field or a dialog is open. While a Polygon
is being drawn Enter finishes it instead (with 3+ corners; else it does nothing), and mid-drag or between Grid
calibration clicks it does nothing: draw, Enter, Enter finishes and then Sends.

Ctrl+Z / Ctrl+Shift+Z undo and redo prep edits and Revert. Reveals are never undone.

The Player Screen starts Hidden. Pick the Player Display in the Player Screen dialog (**Identify** flashes each
monitor's number in its top-left corner); it is remembered, and Show opens the Player Screen Fullscreen there, or
Windowed next to the DM Screen. Picking another Player Display while it is shown moves it there. Escape on a
Fullscreen Player Screen drops it to Windowed.

## Development

Needs Node 18+.

```sh
npm install
npm run dev          # run with hot reload
npm test             # unit tests (Vitest)
npm run typecheck
npm run test:e2e     # builds, then the Playwright Electron smoke test
npm run dist:linux   # AppImage in release/
npm run dist:win     # NSIS installer in release/ (build on Windows)
```

Code layout:

- `src/core/`: the Session core. Pure TypeScript, no Electron/DOM/PixiJS. Commands in, DM and Player Screen models
  out, plus `.dndsplit` save/load. Most behaviour tests live here.
- `src/main/`: Electron main process. Owns the Session, picks the Player Display, autosaves, and pushes models to
  both windows over IPC.
- `src/preload/`: the `window.dndSplitter` bridge.
- `src/renderer/`: the DM Screen (React + PixiJS) and the display-only Player Screen (PixiJS).

### Display backend on Linux

Electron picks Wayland or X11 before any app code runs, so the choice is made by whatever starts it. The rule lives in
`src/shared/electronDisplay.mjs` and is used by `scripts/run-electron-vite.mjs` (behind `npm run dev` and
`npm start`), the smoke test and the packaged AppImage:

- **Native Linux on a Wayland desktop** (Ubuntu's default) runs through XWayland (`--ozone-platform=x11`). Under
  Wayland an app can't choose its monitor, so the Player Screen couldn't go Fullscreen on the picked Player Display
  (ADR 0007). The AppImage has no launcher, so it starts itself once more through XWayland. Pass
  `--ozone-platform=wayland` to the AppImage to keep Wayland anyway.
- **WSL** stays on Wayland; see below.
- X11 desktops, Windows and macOS are left alone.

### Running on WSL

Electron's X11 GPU path crashes on WSL ("X connection error received"). `npm run dev` and `npm start` go through
`scripts/run-electron-vite.mjs`, which switches Electron to Wayland on WSL; the smoke test does the same. To run
Electron some other way on WSL, set `XDG_SESSION_TYPE=wayland` first.

By default, Electron on WSL also can't find the GPU (there is no `/dev/dri`). It falls back to software rendering at a
few frames per second. To render on the real GPU through WSL's D3D12 driver, run:

```sh
# bash / zsh
GALLIUM_DRIVER=d3d12 LD_LIBRARY_PATH=/usr/lib/wsl/lib npm run dev -- -- --ignore-gpu-blocklist

# fish
env GALLIUM_DRIVER=d3d12 LD_LIBRARY_PATH=/usr/lib/wsl/lib npm run dev -- -- --ignore-gpu-blocklist
```

With more than one GPU, add `MESA_D3D12_DEFAULT_ADAPTER_NAME=NVIDIA` (or part of your GPU's name) to pick one.
