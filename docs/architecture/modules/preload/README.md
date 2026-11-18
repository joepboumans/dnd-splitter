# Preload module (`src/preload`)

A single sandboxed bridge. `index.ts` builds a `DndSplitterApi` object from `ipcRenderer` and exposes it as
`window.dndSplitter` with `contextBridge.exposeInMainWorld`. It holds no state, does no I/O and touches no DOM; the
renderer sees only the methods below. Channel names and their payload types come from `shared/api.ts`.

The windows use `sandbox: true` and `contextIsolation: true` (see `main/index.ts` `webPreferences`), so this script
is the only renderer-side code with access to Electron IPC.

## Bridge helper

- `subscribe(channel, listener)` registers `ipcRenderer.on`, drops the event argument, and returns an unsubscribe
  function that calls `removeListener`. Every `on…` API method uses it.
- Invoke methods are thin `ipcRenderer.invoke(IPC.<name>, …args)` calls; `ready()` is `ipcRenderer.send`.

## Channel mapping

Renderer → main (`invoke`, answers a value):

| API method | `IPC` constant / channel | Group |
| --- | --- | --- |
| `dispatch(command)` | `dispatch` — `dm:dispatch` | Session |
| `importMap()` | `importMap` — `dm:import-map` | Project |
| `addMapPiece()` | `addMapPiece` — `dm:add-map-piece` | Project |
| `openProject()` | `openProject` — `dm:open-project` | Project |
| `saveProjectAs()` | `saveProjectAs` — `dm:save-project-as` | Project |
| `choosePlayerDisplay(id)` | `choosePlayerDisplay` — `dm:choose-player-display` | Displays |
| `showPlayerScreen()` / `hidePlayerScreen()` | `showPlayerScreen` / `hidePlayerScreen` — `dm:show-player-screen` / `dm:hide-player-screen` | Displays |
| `identifyDisplays()` | `identifyDisplays` — `dm:identify-displays` | Displays |
| `setResolutionOverride(res)` | `setResolutionOverride` — `dm:set-resolution-override` | Displays |
| `setDiagonalUnit(unit)` | `setDiagonalUnit` — `dm:set-diagonal-unit` | Displays |
| `setPanelWidth(panel, width)` | `setPanelWidth` — `dm:set-panel-width` | Settings |
| `loadLibrary()` / `chooseLibraryFolder()` | `loadLibrary` / `chooseLibraryFolder` — `library:load` / `library:choose-folder` | Library |
| `libraryImageSource` / `storeLibraryImage` / `libraryImage` | `library:image-source` / `library:store-image` / `library:image` | Library images |
| `createStatBlock` / `updateStatBlock` / `duplicateStatBlock` / `deleteStatBlock` | `library:create` / `library:update` / `library:duplicate` / `library:delete` | Stat Blocks |
| `createSpell` / `updateSpell` / `deleteSpell` | `library:create-spell` / `library:update-spell` / `library:delete-spell` | Spells |
| `saveFeatureTemplate` / `deleteFeatureTemplate` | `library:save-feature-template` / `library:delete-feature-template` | Feature Templates |
| `importLibrary(format)` | `importLibrary` — `library:import` | Library import |
| `exportLibrary(format, ids?)` | `exportLibrary` — `library:export` | Library export |
| `open5eDocuments()` | `open5eDocuments` — `library:open5e-documents` | Open5e |
| `importOpen5eDocument(key, downloadId)` | `importOpen5eDocument` — `library:open5e-import` | Open5e |
| `cancelOpen5eImport()` | `cancelOpen5eImport` — `library:open5e-cancel` | Open5e |
| `mapImage(imageId)` / `tokenImage(imageId)` | `map:image` / `token:image` | Project images |

Main → renderer (`subscribe`, returns an unsubscribe function):

| API method | `IPC` constant / channel | Payload |
| --- | --- | --- |
| `onDmModel(listener)` | `dmModel` — `model:dm` | `DmScreenModel` |
| `onStatus(listener)` | `status` — `app:status` | `AppStatus` |
| `onPlayerModel(listener)` | `playerModel` — `model:player` | `PlayerScreenModel \| null` (null = black) |
| `onOpen5eProgress(listener)` | `open5eProgress` — `library:open5e-progress` | `Open5eProgressEvent` |
| `onImportFilesPicked(listener)` | `importFilesPicked` — `library:import-files-picked` | file count |

Renderer → main, no answer:

| API method | `IPC` constant / channel | Meaning |
| --- | --- | --- |
| `ready()` | `ready` — `app:ready` | Ask main to send the current models/status again (`ipcMain.on`) |

## Rules

- Never add a channel in preload alone: define the constant and types in `shared/api.ts`, register the handler in
  `main`, then expose the method here.
- Keep the exposed surface typed as `DndSplitterApi`; both screens import that contract from `shared/api`.
- The bridge is not the place for validation or business rules — handlers in main and `core` own those.

## Generated sources

- `generated/deps-preload.mmd` — dependency-cruiser: preload → `shared/api` → `shared/panelWidths`.
- `generated/madge-preload.mmd` — madge edges: `preload/index` → `shared/api`, with shared's imports of core types
  as boundary leaves.
- No tplant diagram: the bridge is a plain object of closures, which tplant does not model. The contract shape is
  `../shared/generated/shared-api.puml` plus the mapping above.
