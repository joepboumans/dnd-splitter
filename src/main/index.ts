import { join, basename, dirname, extname } from 'node:path'
import { mkdirSync, readFileSync } from 'node:fs'
import { app, BrowserWindow, dialog, ipcMain, Menu, net, screen, type Display } from 'electron'
import { Session, usableResolution, type Command } from '../core'
import type { ConditionIconTarget } from '../core/conditions'
import {
  IPC,
  type AppStatus,
  type BytesResponse,
  type DispatchResponse,
  type LibraryEditResponse,
  type LibraryExportResponse,
  type LibraryFilesImportResponse,
  type LibraryImportResponse,
  type LibraryResponse,
  type Open5eDocumentsResponse,
  type Open5eProgressEvent,
  type PickedBytesResponse,
  type ThemeExportResponse,
  type ThemeImportResponse,
} from '../shared/api'
import { converterById } from '../core/converters'
import sampleLibrary from '../core/sampleLibrary.json'
import { currentElectronDisplaySetup } from '../shared/electronDisplay.mjs'
import { nameDisplays } from '../shared/displayNames'
import { usablePanelWidths, type ResizablePanel } from '../shared/panelWidths'
import { currentTheme, readThemeFile, themeFile, usableAppearance, type Theme } from '../shared/theme'
import { decidePlayerDisplay, physicalResolution, tableScaleResolution } from './displays'
import { identifyDisplays } from './identify'
import { ensureLibraryFolder, LibraryStore, readConditionIconSource, readPickedFile } from './libraryStore'
import { Autosaver, readFileIfExists, readSettings, writeFileAtomic, writeSettings, type Settings } from './projectStore'

if (process.env.DND_SPLITTER_USER_DATA) app.setPath('userData', process.env.DND_SPLITTER_USER_DATA)

/**
 * The packaged app has no launcher to pick Electron's display backend (ADR 0007), and by the time this code runs
 * the backend is already chosen. So on a native Linux Wayland desktop it starts itself again through XWayland.
 * An AppImage is relaunched through the AppImage file: its mount goes away when this process exits.
 */
function relaunchThroughXWayland(): boolean {
  if (!app.isPackaged || app.commandLine.hasSwitch('ozone-platform')) return false
  const { args } = currentElectronDisplaySetup()
  if (args.length === 0) return false
  app.relaunch({ execPath: process.env.APPIMAGE || process.execPath, args: [...process.argv.slice(1), ...args] })
  app.exit(0)
  return true
}
const relaunching = relaunchThroughXWayland()

const AUTOSAVE_DELAY_MS = 800

let session = new Session()
let filePath: string | null = null
/** Where an unsaved Project autosaves. Each unsaved Project gets its own file, so none overwrites another. */
let recoveryFile: string | null = null
let lastError: string | null = null
let settings: Settings
let dmWindow: BrowserWindow | null = null
let playerWindow: BrowserWindow | null = null
let playerDisplayId: number | null = null
let needsDisplayPick = false
/** False while the Player Screen is Hidden: at startup, so prep happens out of the players' sight, and after the DM hides it. */
let playerScreenShown = false
let quitting = false

const userDataFile = (name: string) => join(app.getPath('userData'), name)
const unsavedDir = () => userDataFile('unsaved')
const isRecoveryFile = (path: string) => dirname(path) === unsavedDir()

function savePath(): string {
  if (filePath) return filePath
  if (!recoveryFile) {
    mkdirSync(unsavedDir(), { recursive: true })
    const name = session.dmModel().projectName.replace(/[^\w -]+/g, '_').slice(0, 60) || 'Untitled'
    recoveryFile = join(unsavedDir(), `${name}-${Date.now()}.dndsplit`)
    rememberProject(recoveryFile)
  }
  return recoveryFile
}
const settingsPath = () => userDataFile('settings.json')

const autosaver = new Autosaver(() => saveNow(), AUTOSAVE_DELAY_MS)

function saveNow() {
  try {
    writeFileAtomic(savePath(), session.save())
    lastError = null
  } catch (error) {
    lastError = `Autosave failed: ${(error as Error).message}`
  }
  sendStatus()
}

function rememberProject(path: string) {
  settings.lastProjectPath = path
  writeSettings(settingsPath(), settings)
}

// ---------------------------------------------------------------- sync to windows

function broadcast() {
  if (dmWindow && !dmWindow.isDestroyed()) {
    dmWindow.webContents.send(IPC.dmModel, session.dmModel())
  }
  sendPlayerModel()
  sendStatus()
}

function sendPlayerModel() {
  if (playerWindow && !playerWindow.isDestroyed()) {
    playerWindow.webContents.send(IPC.playerModel, session.playerModel())
  }
}

/** Every monitor numbered and named by position (see nameDisplays), in number order. */
function namedDisplays() {
  const all = screen.getAllDisplays()
  return nameDisplays(all).map((named) => ({ ...named, display: all.find((d) => d.id === named.id)! }))
}

function status(): AppStatus {
  const dmDisplayId = dmWindow && !dmWindow.isDestroyed() ? screen.getDisplayMatching(dmWindow.getBounds()).id : null
  return {
    filePath,
    dirty: autosaver.pending,
    lastError,
    displays: namedDisplays().map(({ id, number, name, display }) => {
      const { widthPx, heightPx } = physicalResolution(display)
      return { id, number, name, width: widthPx, height: heightPx, dmScreen: id === dmDisplayId }
    }),
    playerDisplayId,
    needsDisplayPick,
    playerScreenShown,
    detectedResolution: detectedResolution(),
    resolutionOverride: settings.resolutionOverride,
    diagonalUnit: settings.diagonalUnit,
    panelWidths: settings.panelWidths,
    appearance: settings.appearance,
  }
}

function sendStatus() {
  if (dmWindow && !dmWindow.isDestroyed()) dmWindow.webContents.send(IPC.status, status())
}

function changed() {
  autosaver.schedule()
  broadcast()
}

function replaceSession(next: Session, path: string | null) {
  takeInLibrary(next)
  autosaver.flush()
  session = next
  filePath = path
  recoveryFile = null
  if (path) rememberProject(path)
  syncDisplayResolution()
  saveNow()
  broadcast()
}

// ---------------------------------------------------------------- windows

function loadPage(win: BrowserWindow, page: 'dm' | 'player') {
  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(`${process.env.ELECTRON_RENDERER_URL}/${page}.html`)
  else win.loadFile(join(__dirname, `../renderer/${page}.html`))
}

const webPreferences = () => ({ preload: join(__dirname, '../preload/index.js'), sandbox: true, contextIsolation: true })

function createDmWindow() {
  dmWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    title: 'DnD Splitter',
    backgroundColor: currentTheme(settings.appearance).colours.bg,
    webPreferences: webPreferences(),
  })
  // WSLg's window decorations have no maximize button, so start big; un-maximizing gives the size above.
  dmWindow.maximize()
  // Keep the DM Screen mark in the picker on the right monitor while the DM drags the window around.
  let moveTimer: ReturnType<typeof setTimeout> | null = null
  dmWindow.on('move', () => {
    if (moveTimer) clearTimeout(moveTimer)
    moveTimer = setTimeout(sendStatus, 200)
  })
  dmWindow.on('closed', () => {
    if (moveTimer) clearTimeout(moveTimer)
    dmWindow = null
    app.quit()
  })
  loadPage(dmWindow, 'dm')
}

/** Closes the Player Screen window without treating it as the DM hiding it. */
function destroyPlayerWindow() {
  const win = playerWindow
  playerWindow = null
  if (win && !win.isDestroyed()) {
    win.removeAllListeners('close')
    win.removeAllListeners('closed')
    win.destroy()
  }
}

/** Opens the Player Screen fullscreen on `display`, or as a normal window when there is none. */
function openPlayerWindow(display: Display | null) {
  destroyPlayerWindow()
  playerDisplayId = display?.id ?? null
  const bounds = display?.bounds ?? { width: 1280, height: 720 }
  const win = new BrowserWindow({
    ...bounds,
    title: 'DnD Splitter — Player Screen',
    backgroundColor: '#000000',
    frame: !display,
    fullscreen: !!display,
    autoHideMenuBar: true,
    show: false,
    webPreferences: webPreferences(),
  })
  // Wayland never paints a window that is not on screen, so there `ready-to-show` never fires (#27); the page
  // having loaded is the fallback. The black background covers the moment before the first frame.
  let shown = false
  const showOnce = () => {
    if (shown || win.isDestroyed()) return
    shown = true
    // Fullscreen appears without taking the keyboard from the DM Screen; the DM clicks it to press Escape on it.
    if (display) win.showInactive()
    else win.show()
  }
  win.once('ready-to-show', showOnce)
  win.webContents.once('did-finish-load', showOnce)
  if (display) {
    // Fullscreen on the Player Display, players never close it; the DM hides it from the DM Screen.
    win.on('close', (event) => {
      if (!quitting) event.preventDefault()
    })
    dropToWindowedOnEscape(win)
  }
  // A Windowed Player Screen is a normal window: its X hides the Player Screen.
  win.on('closed', () => {
    if (playerWindow !== win) return
    playerWindow = null
    if (!quitting) markPlayerScreenHidden()
  })
  playerWindow = win
  loadPage(win, 'player')
  syncDisplayResolution()
}

/** Escape on a Fullscreen Player Screen drops it to Windowed; the Player Display dropdown puts it back. */
function dropToWindowedOnEscape(win: BrowserWindow) {
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || input.key !== 'Escape') return
    event.preventDefault()
    // Reopening destroys this window, so wait until its input event has finished.
    setImmediate(() => {
      if (playerWindow === win) openPlayerWindow(null)
      broadcast()
    })
  })
}

/** The Player Display's real panel resolution, or null when Windowed. */
function detectedResolution() {
  const display = screen.getAllDisplays().find((d) => d.id === playerDisplayId)
  return display ? physicalResolution(display) : null
}

/**
 * Table Scale depends on the Player Display's real resolution, so keep the Session in step with it: the DM's typed
 * resolution if any, else the detected one. Windowed with nothing typed keeps whatever the Project already holds.
 */
function syncDisplayResolution() {
  const resolution = tableScaleResolution(detectedResolution(), settings.resolutionOverride)
  if (!resolution) return
  const current = session.dmModel().display
  if (current.widthPx !== resolution.widthPx || current.heightPx !== resolution.heightPx) {
    session.dispatch({ type: 'setDisplay', ...resolution })
    autosaver.schedule()
  }
}

/** Works out which display the Player Screen belongs on, and moves it there once the DM has shown it. */
function placePlayerScreen() {
  const decision = decidePlayerDisplay(screen.getAllDisplays(), screen.getPrimaryDisplay().id, settings.playerDisplayId)
  if (decision.kind === 'ask') {
    // Only ask the DM to pick a Player Display (in the Player Screen settings) once they want the Player Screen up.
    needsDisplayPick = playerScreenShown
  } else {
    needsDisplayPick = false
    const target = decision.kind === 'use' ? decision.display : null
    const alreadyThere = playerWindow && !playerWindow.isDestroyed() && playerDisplayId === (target?.id ?? null)
    if (playerScreenShown && !alreadyThere) openPlayerWindow(target)
    else if (!playerScreenShown) {
      playerDisplayId = target?.id ?? null
      syncDisplayResolution()
    }
  }
  broadcast()
}

/** Opens the Player Screen on the display the DM picked (see choosePlayerDisplay). */
function showPlayerScreen() {
  if (playerScreenShown) return
  playerScreenShown = true
  openPlayerWindow(screen.getAllDisplays().find((d) => d.id === playerDisplayId) ?? null)
  broadcast()
}

/** Closes the Player Screen; showing it again opens it on the Player Display picked in the Player Screen settings. */
function hidePlayerScreen() {
  if (!playerScreenShown) return
  destroyPlayerWindow()
  markPlayerScreenHidden()
}

function markPlayerScreenHidden() {
  playerScreenShown = false
  needsDisplayPick = false
  broadcast()
}

// ---------------------------------------------------------------- IPC

function respond(run: () => DispatchResponse | Promise<DispatchResponse>) {
  return async (): Promise<DispatchResponse> => {
    try {
      return await run()
    } catch (error) {
      return { ok: false, error: (error as Error).message }
    }
  }
}

function registerIpc() {
  ipcMain.handle(IPC.dispatch, (_event, command: Command): DispatchResponse => {
    try {
      if (command.type === 'send' && !playerScreenShown) throw new Error('Show the Player Screen before Sending')
      const result = session.dispatch(command)
      // An in-progress Effect Marker only changes what players see: nothing to save, and the DM Screen draws its
      // own, so at pointer rate only the Player Screen is updated.
      if (command.type === 'showInProgressEffectMarker') sendPlayerModel()
      // The Map pixels are not a change to the Project; a Backdrop colour sampled from them is saved with the next one.
      // Nor is a Ping, which is never saved: both screens update, with nothing to autosave.
      else if (command.type === 'provideMapPixels' || command.type === 'ping') broadcast()
      else changed()
      return { ok: true, result }
    } catch (error) {
      return { ok: false, error: (error as Error).message }
    }
  })

  ipcMain.handle(
    IPC.importMap,
    respond(async () => {
      const picked = await dialog.showOpenDialog(dmWindow!, {
        title: 'Import Map',
        properties: ['openFile'],
        filters: [
          { name: 'Maps', extensions: ['png', 'jpg', 'jpeg', 'webp', 'dd2vtt'] },
          { name: 'All files', extensions: ['*'] },
        ],
      })
      if (picked.canceled || !picked.filePaths[0]) return { ok: true, result: {} }
      const source = picked.filePaths[0]
      const bytes = new Uint8Array(readFileSync(source))
      const name = basename(source, extname(source))
      const format = extname(source).toLowerCase() === '.dd2vtt' ? 'dd2vtt' : 'image'
      // A Project with Maps gets one more (ADR-0029); it opens, and players keep their Map until the next Send.
      if (session.dmModel().maps.length > 0) {
        const result = session.dispatch({ type: 'addMap', bytes, format, name })
        changed()
        return { ok: true, result }
      }
      const next = new Session()
      next.dispatch(
        extname(source).toLowerCase() === '.dd2vtt' ? { type: 'importDd2vtt', bytes, name } : { type: 'importImageMap', bytes, name },
      )
      // Carry the Player Display settings over to the new Project.
      const { diagonalCm, widthPx, heightPx } = session.dmModel().display
      next.dispatch({ type: 'setDisplay', diagonalCm, widthPx, heightPx })

      const target = await dialog.showSaveDialog(dmWindow!, {
        title: 'Save new Project as',
        defaultPath: join(dirname(source), `${name}.dndsplit`),
        filters: [{ name: 'DnD Splitter Project', extensions: ['dndsplit'] }],
      })
      replaceSession(next, target.canceled || !target.filePath ? null : withExtension(target.filePath))
      return { ok: true, result: {} }
    }),
  )

  ipcMain.handle(
    IPC.addMapPiece,
    respond(async () => {
      const picked = await dialog.showOpenDialog(dmWindow!, {
        title: 'Add Map Piece',
        properties: ['openFile'],
        filters: [
          { name: 'Maps', extensions: ['png', 'jpg', 'jpeg', 'webp', 'dd2vtt'] },
          { name: 'All files', extensions: ['*'] },
        ],
      })
      if (picked.canceled || !picked.filePaths[0]) return { ok: true, result: {} }
      const source = picked.filePaths[0]
      const bytes = new Uint8Array(readFileSync(source))
      const format = extname(source).toLowerCase() === '.dd2vtt' ? 'dd2vtt' : 'image'
      const result = session.dispatch({ type: 'addMapPiece', bytes, format, name: basename(source, extname(source)) })
      changed()
      return { ok: true, result }
    }),
  )

  ipcMain.handle(
    IPC.openProject,
    respond(async () => {
      const picked = await dialog.showOpenDialog(dmWindow!, {
        title: 'Open Project',
        properties: ['openFile'],
        filters: [{ name: 'DnD Splitter Project', extensions: ['dndsplit'] }],
      })
      if (picked.canceled || !picked.filePaths[0]) return { ok: true, result: {} }
      const path = picked.filePaths[0]
      const opened = Session.load(new Uint8Array(readFileSync(path)))
      // Players see black after the DM switches Project (ADR 0006); only a restart restores the saved last Send.
      opened.dispatch({ type: 'blackOutPlayerScreen' })
      replaceSession(opened, path)
      return { ok: true, result: {} }
    }),
  )

  ipcMain.handle(
    IPC.saveProjectAs,
    respond(async () => {
      const target = await dialog.showSaveDialog(dmWindow!, {
        title: 'Save Project as',
        defaultPath: filePath ?? `${session.dmModel().projectName}.dndsplit`,
        filters: [{ name: 'DnD Splitter Project', extensions: ['dndsplit'] }],
      })
      if (target.canceled || !target.filePath) return { ok: true, result: {} }
      autosaver.cancel()
      filePath = withExtension(target.filePath)
      rememberProject(filePath)
      saveNow()
      return { ok: true, result: {} }
    }),
  )

  ipcMain.handle(IPC.choosePlayerDisplay, (_event, displayId: number | null) => {
    settings.playerDisplayId = displayId
    writeSettings(settingsPath(), settings)
    needsDisplayPick = false
    const display = screen.getAllDisplays().find((d) => d.id === displayId) ?? null
    if (playerScreenShown) openPlayerWindow(display)
    else {
      playerDisplayId = display?.id ?? null
      syncDisplayResolution()
    }
    broadcast()
  })

  // Like the diagonal, these describe the physical Player Display, so they apply at once (ADR 0006).
  ipcMain.handle(IPC.setResolutionOverride, (_event, resolution: Settings['resolutionOverride']) => {
    const usable = usableResolution(resolution)
    if (resolution && !usable) throw new Error('Resolution must be positive')
    settings.resolutionOverride = usable
    writeSettings(settingsPath(), settings)
    syncDisplayResolution()
    broadcast()
  })

  ipcMain.handle(IPC.setDiagonalUnit, (_event, unit: Settings['diagonalUnit']) => {
    settings.diagonalUnit = unit === 'cm' ? 'cm' : 'in'
    writeSettings(settingsPath(), settings)
    sendStatus()
  })

  ipcMain.handle(IPC.setPanelWidth, (_event, panel: ResizablePanel, width: number) => {
    settings.panelWidths = usablePanelWidths({ ...settings.panelWidths, [panel]: width })
    writeSettings(settingsPath(), settings)
    sendStatus()
  })

  ipcMain.on(IPC.appearance, (event) => {
    event.returnValue = settings.appearance
  })

  ipcMain.handle(IPC.setAppearance, (_event, appearance: unknown) => {
    settings.appearance = usableAppearance(appearance)
    writeSettings(settingsPath(), settings)
    dmWindow?.setBackgroundColor(currentTheme(settings.appearance).colours.bg)
    sendStatus()
  })

  ipcMain.handle(IPC.exportTheme, async (_event, theme: Theme): Promise<ThemeExportResponse> => {
    try {
      const target = await dialog.showSaveDialog(dmWindow!, {
        title: 'Export the Theme',
        defaultPath: join(app.getPath('documents'), `${theme.name.replace(/[\\/:*?"<>|]/g, '_')}.theme.json`),
        filters: [{ name: 'Theme', extensions: ['json'] }],
      })
      if (target.canceled || !target.filePath) return { ok: true, path: null }
      writeFileAtomic(target.filePath, new TextEncoder().encode(themeFile(theme)))
      return { ok: true, path: target.filePath }
    } catch (error) {
      return { ok: false, error: (error as Error).message }
    }
  })

  ipcMain.handle(IPC.importTheme, async (): Promise<ThemeImportResponse> => {
    try {
      const picked = await dialog.showOpenDialog(dmWindow!, { title: 'Import a Theme', filters: [{ name: 'Theme', extensions: ['json'] }], properties: ['openFile'] })
      if (picked.canceled || !picked.filePaths[0]) return { ok: true, theme: null }
      const read = readThemeFile(readFileSync(picked.filePaths[0], 'utf8'))
      return read.ok ? { ok: true, theme: read.theme } : read
    } catch (error) {
      return { ok: false, error: (error as Error).message }
    }
  })

  ipcMain.handle(IPC.showPlayerScreen, () => showPlayerScreen())
  ipcMain.handle(IPC.hidePlayerScreen, () => hidePlayerScreen())

  ipcMain.handle(IPC.identifyDisplays, () => identifyDisplays(namedDisplays().map(({ number, name, display }) => ({ number, name, bounds: display.bounds }))))

  ipcMain.on(IPC.ready, () => {
    broadcast()
  })
}

// ---------------------------------------------------------------- Library (ADR-0011)

let library: LibraryStore | null = null

/** The Library store; the first use sets up the sample SRD Library in the app's own folder. */
function libraryStore(): LibraryStore {
  const appFolder = userDataFile('library')
  if (!settings.libraryFolder) {
    settings.libraryFolder = appFolder
    writeSettings(settingsPath(), settings)
  }
  // The app's own Library folder gets the sample again if the DM deletes it, so deleting it resets the sample.
  if (settings.libraryFolder === appFolder) ensureLibraryFolder(appFolder, `${JSON.stringify(sampleLibrary, null, 2)}\n`)
  if (library?.folder !== settings.libraryFolder) library = new LibraryStore(settings.libraryFolder, (url, init) => net.fetch(url, init))
  return library
}

function libraryCall(run: () => LibraryResponse | Promise<LibraryResponse>) {
  return async (): Promise<LibraryResponse> => {
    try {
      return await run()
    } catch (error) {
      return { ok: false, error: (error as Error).message }
    }
  }
}

/** Runs a Library change and answers with the Library after it. */
function libraryChange(run: (store: LibraryStore) => void): Promise<LibraryResponse> {
  return libraryCall(() => {
    const store = libraryStore()
    run(store)
    return { ok: true, library: store.load() }
  })()
}

/** Runs a Library change and answers with the Library after it and the Stat Block it made or changed. */
function libraryEdit(run: (store: LibraryStore) => string): LibraryEditResponse {
  try {
    const store = libraryStore()
    const id = run(store)
    return { ok: true, library: store.load(), id }
  } catch (error) {
    return { ok: false, error: (error as Error).message }
  }
}

/**
 * On opening a Project (ADR-0025, ADR-0032): its Custom Conditions the Library lacks, with their icons, are added to
 * the Library without asking; then the Library's Condition Icons win over the Project's on this computer. An unusable
 * Library never stops the Project from opening.
 */
function takeInLibrary(opened: Session) {
  try {
    libraryStore().mergeCustomConditions(opened.customConditions(), (icon) => opened.conditionIconBytes(icon))
  } catch {
    // The Library reports its own error when the DM opens it.
  }
  useLibraryIcons(opened)
}

/** The Library's Condition Icons win over the Project's; an unusable Library has none. */
function useLibraryIcons(target: Session) {
  try {
    target.useLibraryConditionIcons(libraryStore().conditionIcons())
  } catch {
    target.useLibraryConditionIcons([])
  }
}

async function bytesCall(run: () => Uint8Array | Promise<Uint8Array>): Promise<BytesResponse> {
  try {
    return { ok: true, bytes: await run() }
  } catch (error) {
    return { ok: false, error: (error as Error).message }
  }
}

function registerLibraryIpc() {
  ipcMain.handle(IPC.loadLibrary, libraryCall(() => ({ ok: true, library: libraryStore().load() })))

  ipcMain.handle(
    IPC.chooseLibraryFolder,
    libraryCall(async () => {
      const picked = await dialog.showOpenDialog(dmWindow!, {
        title: 'Choose Library folder',
        defaultPath: settings.libraryFolder ?? undefined,
        properties: ['openDirectory', 'createDirectory'],
      })
      if (!picked.canceled && picked.filePaths[0]) {
        ensureLibraryFolder(picked.filePaths[0])
        settings.libraryFolder = picked.filePaths[0]
        writeSettings(settingsPath(), settings)
        useLibraryIcons(session)
        changed()
      }
      return { ok: true, library: libraryStore().load() }
    }),
  )

  ipcMain.handle(IPC.mapImage, (_event, imageId: string) =>
    bytesCall(() => {
      const bytes = session.mapImageBytes(imageId)
      if (!bytes) throw new Error(`No Map Piece image ${imageId} in this Project`)
      return bytes
    }),
  )
  ipcMain.handle(IPC.tokenImage, (_event, imageId: string) =>
    bytesCall(() => {
      const bytes = session.tokenImageBytes(imageId)
      if (!bytes) throw new Error(`No Token Image ${imageId} in this Project`)
      return bytes
    }),
  )
  ipcMain.handle(IPC.conditionIcon, (_event, iconId: string) =>
    bytesCall(() => {
      const bytes = session.conditionIconBytes(iconId)
      if (!bytes) throw new Error(`No Condition Icon ${iconId}`)
      return bytes
    }),
  )
  ipcMain.handle(IPC.libraryImageSource, (_event, statBlockId: string) => bytesCall(() => libraryStore().imageSource(statBlockId)))
  ipcMain.handle(IPC.libraryImage, (_event, statBlockId: string) => bytesCall(() => libraryStore().imageBytes(statBlockId)))
  ipcMain.handle(IPC.storeLibraryImage, (_event, statBlockId: string, webp: Uint8Array) =>
    libraryCall(() => {
      libraryStore().storePreparedImage(statBlockId, new Uint8Array(webp))
      return { ok: true, library: libraryStore().load() }
    })(),
  )
  ipcMain.handle(IPC.createStatBlock, (_event, statBlock: unknown) =>
    libraryEdit((store) => {
      const { added, rejected } = store.addStatBlocks([statBlock])
      if (!added.length) throw new Error(rejected[0]?.message ?? 'The Stat Block was not added')
      return added[0].id
    }),
  )
  ipcMain.handle(IPC.updateStatBlock, (_event, statBlockId: string, statBlock: unknown) =>
    libraryEdit((store) => {
      store.updateStatBlock(statBlockId, statBlock)
      return statBlockId
    }),
  )
  ipcMain.handle(IPC.duplicateStatBlock, (_event, statBlockId: string) => libraryEdit((store) => store.duplicateStatBlock(statBlockId)))
  ipcMain.handle(IPC.deleteStatBlock, (_event, statBlockId: string) =>
    libraryCall(() => {
      libraryStore().deleteStatBlock(statBlockId)
      return { ok: true, library: libraryStore().load() }
    })(),
  )
  ipcMain.handle(IPC.createSpell, (_event, spell: unknown) => libraryEdit((store) => store.addSpell(spell)))
  ipcMain.handle(IPC.updateSpell, (_event, spellId: string, spell: unknown) =>
    libraryEdit((store) => {
      store.updateSpell(spellId, spell)
      return spellId
    }),
  )
  ipcMain.handle(IPC.deleteSpell, (_event, spellId: string) =>
    libraryCall(() => {
      libraryStore().deleteSpell(spellId)
      return { ok: true, library: libraryStore().load() }
    })(),
  )
  ipcMain.handle(IPC.createLairActions, (_event, lairActions: unknown) => libraryEdit((store) => store.addLairActions(lairActions)))
  ipcMain.handle(IPC.updateLairActions, (_event, id: string, lairActions: unknown) =>
    libraryEdit((store) => {
      store.updateLairActions(id, lairActions)
      return id
    }),
  )
  ipcMain.handle(IPC.deleteLairActions, (_event, id: string) =>
    libraryCall(() => {
      libraryStore().deleteLairActions(id)
      return { ok: true, library: libraryStore().load() }
    })(),
  )
  ipcMain.handle(IPC.saveFeatureTemplate, (_event, index: number | null, entry: unknown) =>
    libraryCall(() => {
      libraryStore().saveFeatureTemplate(index, entry)
      return { ok: true, library: libraryStore().load() }
    })(),
  )
  ipcMain.handle(IPC.deleteFeatureTemplate, (_event, index: number) =>
    libraryCall(() => {
      libraryStore().deleteFeatureTemplate(index)
      return { ok: true, library: libraryStore().load() }
    })(),
  )
  ipcMain.handle(IPC.addCustomCondition, (_event, entry: unknown) => libraryChange((store) => store.addCustomCondition(entry)))
  ipcMain.handle(IPC.updateCustomCondition, (_event, name: string, description: string) => libraryChange((store) => store.updateCustomCondition(name, description)))
  ipcMain.handle(IPC.deleteCustomCondition, (_event, name: string) => 
    libraryChange((store) => {
      store.deleteCustomCondition(name)
      session.forgetCustomCondition(String(name))
    }),
  )
  ipcMain.handle(IPC.pickConditionIcon, async (): Promise<PickedBytesResponse> => {
    try {
      const picked = await dialog.showOpenDialog(dmWindow!, {
        title: 'Choose a Condition Icon',
        properties: ['openFile'],
        filters: [{ name: 'Images', extensions: ['png', 'webp', 'jpg', 'jpeg'] }],
      })
      if (picked.canceled || !picked.filePaths[0]) return { ok: true, bytes: null }
      return { ok: true, bytes: readConditionIconSource(picked.filePaths[0]) }
    } catch (error) {
      return { ok: false, error: (error as Error).message }
    }
  })
  // The Library keeps the icon for every Project; the open one draws it at once, live on both screens (ADR-0032).
  ipcMain.handle(IPC.setConditionIcon, (_event, target: ConditionIconTarget, webp: Uint8Array | null) =>
    libraryChange((store) => {
      const image = webp ? new Uint8Array(webp) : null
      store.setConditionIcon(target, image)
      session.setConditionIcon(target, image)
      changed()
    }),
  )

  ipcMain.handle(IPC.importLibrary, async (event, format: string): Promise<LibraryFilesImportResponse> => {
    try {
      const converter = converterById(format)
      const picked = await dialog.showOpenDialog(dmWindow!, {
        title: `Import ${converter.name} files into the Library`,
        properties: ['openFile', 'multiSelections'],
        filters: [
          { name: `${converter.name} file`, extensions: converter.extensions },
          { name: 'All files', extensions: ['*'] },
        ],
      })
      const store = libraryStore()
      if (picked.canceled || picked.filePaths.length === 0) return { ok: true, library: store.load(), files: null }
      if (!event.sender.isDestroyed()) event.sender.send(IPC.importFilesPicked, picked.filePaths.length)
      const files = store.importFiles(converter, picked.filePaths.map(readPickedFile))
      return { ok: true, library: store.load(), files }
    } catch (error) {
      return { ok: false, error: (error as Error).message }
    }
  })

  ipcMain.handle(IPC.exportLibrary, async (_event, format: string, statBlockIds?: string[]): Promise<LibraryExportResponse> => {
    try {
      const converter = converterById(format)
      const exported = libraryStore().exportFile(converter, statBlockIds)
      const library = libraryStore().load()
      const all = library.statBlocks
      const count = statBlockIds ? all.filter((s) => statBlockIds.includes(s.id)).length : all.length
      // Spells go with the whole Library, not with Stat Blocks the DM chose (ADR-0028).
      const spellCount = statBlockIds ? 0 : library.spells.length
      const target = await dialog.showSaveDialog(dmWindow!, {
        title: `Export the Library as a ${converter.name} file`,
        defaultPath: join(app.getPath('documents'), `library-${converter.id}.${converter.extensions[0]}`),
        filters: [{ name: `${converter.name} file`, extensions: converter.extensions }],
      })
      if (target.canceled || !target.filePath) return { ok: true, path: null, count, spellCount, notes: exported.notes }
      writeFileAtomic(target.filePath, new TextEncoder().encode(exported.text))
      return { ok: true, path: target.filePath, count, spellCount, notes: exported.notes }
    } catch (error) {
      return { ok: false, error: (error as Error).message }
    }
  })
}

// ---------------------------------------------------------------- Open5e on the web (ADR-0021)

/** Cancels the Open5e download under way; there is at most one. */
let open5eDownload: AbortController | null = null

function registerOpen5eIpc() {
  ipcMain.handle(IPC.open5eDocuments, async (): Promise<Open5eDocumentsResponse> => {
    try {
      return { ok: true, documents: await libraryStore().open5eDocuments() }
    } catch (error) {
      return { ok: false, error: (error as Error).message }
    }
  })

  // Only the key comes from the renderer; the store takes the name and source from its own listing (ADR-0021).
  ipcMain.handle(IPC.importOpen5eDocument, async (event, documentKey: unknown, downloadId: unknown, content: unknown): Promise<LibraryImportResponse> => {
    if (typeof documentKey !== 'string' || !/^[a-z0-9_-]{1,100}$/i.test(documentKey)) return { ok: false, error: 'Not an Open5e document key' }
    if (typeof downloadId !== 'number' || !Number.isFinite(downloadId)) return { ok: false, error: 'Not a download id' }
    if (content !== 'creatures' && content !== 'spells') return { ok: false, error: 'Not creatures or spells' }
    open5eDownload?.abort()
    const download = new AbortController()
    open5eDownload = download
    try {
      const store = libraryStore()
      const report = await store.importOpen5eDocument(documentKey, {
        signal: download.signal,
        onProgress: (progress) => {
          if (!download.signal.aborted && !event.sender.isDestroyed())
            event.sender.send(IPC.open5eProgress, { ...progress, downloadId } satisfies Open5eProgressEvent)
        },
      }, content)
      return { ok: true, library: store.load(), report }
    } catch (error) {
      if (download.signal.aborted) return { ok: true, library: libraryStore().load(), report: null }
      return { ok: false, error: (error as Error).message }
    } finally {
      if (open5eDownload === download) open5eDownload = null
    }
  })

  ipcMain.handle(IPC.cancelOpen5eImport, () => open5eDownload?.abort())
}

function withExtension(path: string) {
  return extname(path).toLowerCase() === '.dndsplit' ? path : `${path}.dndsplit`
}

// ---------------------------------------------------------------- startup

function openLastProject() {
  const path = settings.lastProjectPath
  const bytes = path ? readFileIfExists(path) : null
  if (!path || !bytes) return
  try {
    session = Session.load(bytes)
    if (isRecoveryFile(path)) recoveryFile = path
    else filePath = path
  } catch (error) {
    lastError = `Could not reopen ${path}: ${(error as Error).message}`
  }
}

app.whenReady().then(() => {
  if (relaunching) return
  Menu.setApplicationMenu(null)
  settings = readSettings(settingsPath())
  openLastProject()
  takeInLibrary(session)
  registerIpc()
  registerLibraryIpc()
  registerOpen5eIpc()
  createDmWindow()
  placePlayerScreen()
  for (const event of ['display-added', 'display-removed', 'display-metrics-changed'] as const) {
    screen.on(event as 'display-added', () => {
      const stillThere = screen.getAllDisplays().some((d) => d.id === playerDisplayId)
      // A Windowed Player Screen stays where the DM put it; only the DM makes it Fullscreen.
      const windowed = playerScreenShown && playerDisplayId === null
      if (needsDisplayPick || (!windowed && (playerDisplayId === null || !stillThere))) placePlayerScreen()
      else {
        syncDisplayResolution()
        broadcast()
      }
    })
  }
})

app.on('before-quit', () => {
  quitting = true
  autosaver.flush()
})

app.on('window-all-closed', () => app.quit())
