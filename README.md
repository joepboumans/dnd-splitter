# DnD Splitter

A two-screen battlemap for in-person D&D. The DM controls the Map on the **DM Screen**; a monitor laid flat on the
table runs the **Player Screen**, which shows only the revealed Areas at **Table Scale** (one Square per inch) so
physical minis fit the Grid. See `GLOSSARY.md` for vocabulary and `docs/adr/` for key decisions.

## Using it

1. **Import Map…** a PNG/JPG or a Dungeondraft `.dd2vtt` (its Grid Calibration is read automatically), then pick
   where to save the Project. Everything autosaves to that `.dndsplit` file; the last Project reopens on launch.
2. Fit the Grid in **Grid Calibration**: type pixels per Square and offset, or **Click two corners…**.
3. Draw Areas with **Polygon** (P) or **Rectangle** (B). Corners snap to the Grid. With one Area selected, new
   Shapes are added to it. New Areas start hidden.
4. In play, double-click an Area to reveal/hide it (**Select** tool, S, the default). A single click only selects;
   Shift-click selects several for a bulk reveal. Drag empty space to pan.
5. Move the Player Viewport with the **Player Viewport** tool (V) or arrow keys, jump it to where you are looking
   with **Centre on my view** (F), or rotate it in the Player Screen panel. Set the Player Display's diagonal there
   too (default 58 cm); it applies at once.
6. Place Effect Markers (M): sphere, cone, line or cube. Drag to move, R/Shift+R to rotate, Delete to remove.
7. **Show Player Screen**, then press **Send** whenever players should see your changes. The Player Screen changes
   only on Send: it is black until the first one, and goes black again when you open a Project or import a Map.
   The button reads **Send N changes**, and Areas and Effect Markers players can't see yet are tagged *unsent*.

Ctrl+Z / Ctrl+Shift+Z undo and redo prep edits. Reveals are never undone.

On launch the Player Screen opens fullscreen on the one extra display; with several you are asked which one, and
with none it opens as a normal window.

## Development

Needs Node 18+.

```sh
npm install
npm run dev          # run with hot reload
npm test             # Session core tests (Vitest)
npm run typecheck
npm run test:e2e     # builds, then the Playwright Electron smoke test
npm run dist:linux   # AppImage in release/
npm run dist:win     # NSIS installer in release/ (build on Windows)
```

Code layout:

- `src/core/`: the Session core. Pure TypeScript, no Electron/DOM/PixiJS. Commands in, DM and Player Screen models
  out, plus `.dndsplit` save/load. All behaviour tests live here.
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
