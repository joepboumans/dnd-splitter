# Main module (`src/main`)

The Electron main process: the only place that owns OS resources (windows, screens, dialogs, files, network) and
the only place that constructs a `Session`. The renderer owns DM/Player UI; `src/core` owns the rules. Main marshals
between them and never imports renderer code.

Sources: `index.ts` (lifecycle, windows, displays, IPC wiring), `displays.ts` (display choice + real resolution),
`identify.ts` (numbered monitor overlays), `projectStore.ts` (atomic writes, `Autosaver`, app settings),
`libraryStore.ts` (Library folder, images, imports/exports, Open5e).

## Lifecycle and startup

- `DND_SPLITTER_USER_DATA` overrides Electron's userData path (used by smoke tests and portable runs).
- **Linux display backend (ADR-0007):** packaged builds relaunch through XWayland via
  `shared/electronDisplay.mjs` when the desktop is Wayland and `DISPLAY` exists. WSL stays on Wayland; Windows,
  macOS and X11 need nothing. The relaunch happens before `whenReady` registers anything.
- `app.whenReady()`: remove the menu, read `settings.json`, reopen `lastProjectPath`, register the three IPC
  groups, create the DM window, place the Player Screen, subscribe to `display-added` / `display-removed` /
  `display-metrics-changed`.
- `before-quit` flushes the autosaver; closing the DM window quits the app (`window-all-closed` also quits).

## Windows

| Window | Behavior |
| --- | --- |
| DM Screen | 1400×900, maximised at start (WSLg has no maximise button), `sandbox` + `contextIsolation`, preload `preload/index.js`, loads `dm.html` (or `ELECTRON_RENDERER_URL/dm.html`). Moving it re-sends `AppStatus` (debounced 200 ms) so the "DM Screen" mark follows the monitor. Closing quits. |
| Player Screen | Hidden, Windowed or Fullscreen (GLOSSARY: Player Screen Mode). Fullscreen on the picked Player Display has no frame, is `showInactive()` so the DM keeps keyboard focus, refuses player close, and Escape drops it to Windowed. Windowed is a normal framed 1280×720 window; its close hides the Player Screen. |

- **Choosing a display** (`displays.ts` `decidePlayerDisplay`): the saved display if still connected, else the only
  extra display, else `ask` (status shows `needsDisplayPick` only once the DM wants the Player Screen up), else
  Windowed.
- `openPlayerWindow` destroys any previous window first. `ready-to-show` and `did-finish-load` both call
  `showOnce` because Wayland may never paint an off-screen window (#27).
- Replacing the Session, importing a map or opening a Project blacks the Player Screen out until the next Send
  (ADR-0006).

## Displays, resolution and Identify

- `namedDisplays()` numbers and names monitors by layout position with `shared/displayNames.nameDisplays`, then
  attaches the Electron `Display`.
- `physicalResolution()` multiplies Electron's scaled bounds by `scaleFactor` so Table Scale uses the panel's real
  pixels. `tableScaleResolution()` prefers the DM's typed override, else the detected resolution; Windowed with no
  override keeps the Project's current display values.
- Every display change re-places the Player Screen or resyncs the Session display (`setDisplay`) and broadcasts.
- `identify.ts` opens a frameless, non-focusable, always-on-top, sandboxed, JavaScript-disabled window near each
  monitor's top-left corner showing its number and name for 3 s. Calling it again restarts. Overlays sit above a
  fullscreen Player Screen.

## IPC

All channels are the `IPC` constants in `shared/api.ts`; `preload/index.ts` is the only renderer-side caller.
`registerIpc`, `registerLibraryIpc` and `registerOpen5eIpc` install `ipcMain.handle` listeners; `IPC.ready` is the
one `ipcMain.on`.

| Group | Handlers |
| --- | --- |
| Session / DM Screen | `dm:dispatch`, `dm:import-map`, `dm:add-map-piece`, `dm:open-project`, `dm:save-project-as` |
| Player Screen / displays | `dm:choose-player-display`, `dm:show-player-screen`, `dm:hide-player-screen`, `dm:identify-displays`, `dm:set-resolution-override`, `dm:set-diagonal-unit`, `dm:set-panel-width`, `app:ready` |
| Library | `library:load`, `library:choose-folder`, image source/store/read, Stat Block / Spell CRUD, Feature Template save/delete, `library:import`, `library:export` |
| Open5e (ADR-0021) | `library:open5e-documents`, `library:open5e-import`, `library:open5e-cancel`; progress via `library:open5e-progress` |
| Project images | `map:image`, `token:image` |

Handler semantics:

- `dm:dispatch` refuses `send` while the Player Screen is Hidden. `showInProgressEffectMarker` updates only the
  Player Screen (live markers, ADR-0008), `provideMapPixels` only broadcasts (map pixels are not Project changes),
  everything else schedules an autosave and broadcasts.
- Dialog/runtime errors are returned as `{ ok: false, error }` by the `respond` / `libraryCall` / `bytesCall`
  wrappers, never thrown across IPC.
- `AppStatus` (`IPC.status`) carries file path, dirty flag, last error, numbered displays, Player Display choice,
  `needsDisplayPick`, `playerScreenShown`, detected/overridden resolution, diagonal unit and panel widths.
- `broadcast()` sends the DM model, the Player model and the status; `changed()` also schedules an autosave.

## Autosave and `projectStore`

- `Autosaver` debounces saves by `AUTOSAVE_DELAY_MS` (800 ms). `pending` is the status "dirty"; `flush` writes
  immediately (used before replacing the Session and before quitting); `cancel` is used by Save As.
- `writeFileAtomic` writes `<path>.saving` and renames it, so a crash never leaves a half-written Project.
- A saved Project autosaves to its `.dndsplit`; an unsaved one gets a timestamped file under
  `userData/unsaved/<name>-<time>.dndsplit` (a recovery file). Only one last-project path is remembered.
- `settings.json` is app-wide, not per Project: `lastProjectPath`, `playerDisplayId`, `resolutionOverride`,
  `diagonalUnit`, `libraryFolder`, `panelWidths`. Older or hand-edited values are defaulted/clamped on read.
- Opening/importing creates a fresh `Session`, carries display settings across, and writes the new path;
  `saveProjectAs` only changes the save target. `lastError` surfaces failures in the status.

## Library, images and Open5e (`libraryStore`)

- `libraryStore()` returns one `LibraryStore` for the chosen folder. The default is `userData/library`, seeded with
  the sample SRD Library; deleting `library.json` there resets the sample. `chooseLibraryFolder` creates an empty
  `library.json` in a new folder.
- `LibraryStore.load()` returns `LibraryView` (Stat Blocks/Spells/Feature Templates plus per-entry errors) and
  derives `LibraryImageState`: `none`, `ready`, `pending` (URL or outside file still to prepare), or `missing`.
  Paths are checked to stay inside the Library folder.
- `imageSource` reads a local image or downloads a URL (15 s timeout, 25 MB cap) using Electron `net.fetch`.
  `storePreparedImage` accepts only WebP, writes atomically, rewrites the Stat Block, and duplicate/delete keep or
  drop the shared image (ADR-0012). `imageBytes` serves only ready images.
- Edits create/add/update/duplicate/delete Stat Blocks, Spells (ADR-0022) and Feature Templates (ADR-0019) through
  core's validated edit functions; invalid input writes nothing.
- `importFiles` converts several picked files (name order), reports per file and writes once; `importConverted`
  applies the identical-entry / copy-on-name rule (ADR-0020). `exportFile` uses the format's converter.
- Open5e: `open5eDocuments` caches the last listing by key; `importOpen5eDocument` accepts only a listed key,
  downloads every page, writes once at the end, reports progress with the renderer's `downloadId`, and is
  cancellable through an `AbortController` that main keeps. A cancel or failed page leaves the Library unchanged.
- `map:image` / `token:image` come from the open Session's bytes; a missing image is an error response.

## Boundaries and generated sources

Main may import `core` (Session, converters, library/import logic), `shared` (API types, IPC constants, display and
panel helpers) and Node/Electron. Renderer code must not be imported here.

- `generated/deps-main.mmd` — dependency-cruiser overview of main with the core/shared context it pulls in.
- `generated/deps-main-shell.mmd` — focused main ↔ shared view without the core hairball.
- `generated/madge-main.mmd` — madge edges for main and shared (core is shown only where main/shared reach it).
- `generated/main-structures.puml` — tplant class/interface structure: `LibraryStore`, `Autosaver`, `Settings`,
  `DisplayLike`.

Regenerate with `node scripts/arch/gen.mjs main`. ADRs: 0001 (Electron), 0006/0008 (Send vs live), 0007
(XWayland), 0011/0012 (Library and images), 0019/0020/0021/0022 (templates, imports, Open5e, spells).
