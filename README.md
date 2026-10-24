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
4. In play, click an Area to reveal/hide it (**Reveal** tool, S). Shift-click selects several for a bulk reveal.
5. Move the Player Viewport with the **Player Viewport** tool (V) or arrow keys, rotate it in the Player Screen
   panel, or press **Send my view to players**. Set the Player Display's diagonal there too (default 58 cm).
6. Place Effect Markers (M): sphere, cone, line or cube. Drag to move, R/Shift+R to rotate, Delete to remove.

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

On WSL, Electron's X11 GPU path crashes ("X connection error received"). `npm run dev` and `npm start` go through
`scripts/run-electron-vite.mjs`, which switches Electron to Wayland on WSL only; the smoke test does the same. To run
Electron some other way on WSL, set `XDG_SESSION_TYPE=wayland` first.
