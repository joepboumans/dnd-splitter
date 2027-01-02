/// <reference types="electron-vite/node" />
import { join, basename, dirname, extname, sep } from 'node:path'
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { autoUpdater } from 'electron-updater'
import { app, BrowserWindow, dialog, ipcMain, Menu, net, screen, shell, type Display } from 'electron'
import { MAIN_ONLY_COMMANDS, Session, UNSAVED_COMMANDS, usableResolution, type Command } from '../core'
import {
  IPC,
  type AppStatus,
  type BytesResponse,
  type DispatchResponse,
  type LibraryCommand,
  type LibraryEditResponse,
  type LibraryExportResponse,
  type LibraryFilesImportResponse,
  type LibraryImportResponse,
  type LibraryIntake,
  type LibraryResponse,
  type NotesResponse,
  type NotionChoice,
  type NotionImportResult,
  type Open5eDocumentsResponse,
  type Open5eProgressEvent,
  type PickedBytesResponse,
  type ThemeExportResponse,
  type ThemeImportResponse,
} from '../shared/api'
import { converterById } from '../core/converters'
import { pdfName, type SheetChange } from '../core/characterSheet'
import { type ClashChoice, parseLibrary } from '../core/library'
import sampleLibrary from '../core/sampleLibrary.json'
import { webAddress } from '../core/noteLinks'
import type { SpellChoice } from '../core/spellAnswers'
import type { WindowArrangement } from '../core/windowArrangement'
import { build } from '../../package.json'
import sampleMapPath from '../../resources/sample-map.png?asset'
import { nameDisplays } from '../shared/displayNames'
import { usablePanelWidths, type ResizablePanel } from '../shared/panelWidths'
import { currentTheme, readThemeFile, themeFile, usableAppearance, type Theme } from '../shared/theme'
import { trayIcon, windowIcon } from './appIcon'
import { importSheetFile, sheetChanged, storedPdfPath } from './characterSheetFiles'
import { decideTableDisplay, physicalResolution, tableScaleResolution } from './displays'
import { HeldOpen } from './heldOpen'
import { identifyDisplays } from './identify'
import { editLibrary, ensureLibraryFolder, LibraryStore, readImageSource, readMarkerTextureSource, readPickedFile } from './libraryStore'
import { NotesStore } from './notesStore'
import { importNotionExport, NotPutBackError, type NotionImportStep } from './notionImport'
import { SheetSpellAsking } from './sheetSpellAsking'
import { openTray } from './tray'
import { Updates } from './updates'
import { Autosaver, readFileIfExists, readSettings, writeFileAtomic, writeSettings, type Settings } from './projectStore'

if (process.env.DND_SPLITTER_USER_DATA) app.setPath('userData', process.env.DND_SPLITTER_USER_DATA)
// The id the installer gives the shortcut, so a running window groups with it when it is pinned to the taskbar.
if (process.platform === 'win32' && app.isPackaged) app.setAppUserModelId(build.appId)

const AUTOSAVE_DELAY_MS = 800

let session = new Session()
/** Counts the Projects opened, for the DM View to know the one it draws from the one before. */
let openedProjects = 0
let filePath: string | null = null
/** Where an unsaved Project autosaves. Each unsaved Project gets its own file, so none overwrites another. */
let recoveryFile: string | null = null
let lastError: string | null = null
let settings: Settings
let dmWindow: BrowserWindow | null = null
let tableViewWindow: BrowserWindow | null = null
let tableDisplayId: number | null = null
let needsDisplayPick = false
/** False while the Table View window is Hidden: at startup, so prep happens out of the players' sight, and after the DM hides it. */
let tableViewWindowShown = false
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

const updates = new Updates(autoUpdater, () => sendStatus(), console.error, app.getVersion(), app.isPackaged)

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
    dmWindow.webContents.send(IPC.dmModel, session.dmModel(), openedProjects)
  }
  sendPlayerModel()
  sendStatus()
  sheetSpells.follow()
}

function sendPlayerModel() {
  if (tableViewWindow && !tableViewWindow.isDestroyed()) {
    tableViewWindow.webContents.send(IPC.playerModel, session.playerModel(), settings.animations)
  }
}

/** The Table View window's own channel for the Theme (#422): never part of the Project or of what is Sent. */
function sendTheme() {
  if (tableViewWindow && !tableViewWindow.isDestroyed()) tableViewWindow.webContents.send(IPC.theme, currentTheme(settings.appearance))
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
      return { id, number, name, width: widthPx, height: heightPx, dmView: id === dmDisplayId }
    }),
    tableDisplayId,
    needsDisplayPick,
    tableViewWindowShown,
    detectedResolution: detectedResolution(),
    resolutionOverride: settings.resolutionOverride,
    diagonalUnit: settings.diagonalUnit,
    panelWidths: settings.panelWidths,
    appearance: settings.appearance,
    tourSeen: settings.tourSeen,
    checkForUpdates: settings.checkForUpdates,
    animations: settings.animations,
    updateReady: updates.readyVersion,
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
  useLibraryArt(next)
  autosaver.flush()
  session = next
  openedProjects++
  filePath = path
  watchNotes([])
  recoveryFile = null
  if (path) rememberProject(path)
  syncDisplayResolution()
  saveNow()
  broadcast()
}

/** The sample Project (#282): the forest-ruins demo Map (40 px a Square) with its Grid set, one Area and two Goblins from the built-in Library. */
function sampleProject(): Session {
  const next = session.emptyProject()
  next.dispatch({ type: 'importImageMap', bytes: new Uint8Array(readFileSync(sampleMapPath)), name: 'Sample: Forest ruins' })
  next.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 40, offsetX: 0, offsetY: 0 } })
  next.dispatch({ type: 'addArea', name: 'Ruined hall', shapes: [{ kind: 'rectangle', from: { x: 480, y: 160 }, to: { x: 720, y: 360 } }] })
  const parsed = parseLibrary(JSON.stringify(sampleLibrary))
  const goblin = parsed.ok ? parsed.statBlocks.find((s) => s.id === 'goblin') : undefined
  if (!goblin) throw new Error('The sample Project needs the Goblin from the built-in Library')
  for (const at of [{ x: 540, y: 220 }, { x: 620, y: 300 }]) next.dispatch({ type: 'addToken', statBlock: goblin, at })
  // Setting up the sample is not the DM's work: Undo right after opening it does nothing.
  next.clearHistory()
  return next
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
    icon: windowIcon,
    backgroundColor: currentTheme(settings.appearance).colours.bg,
    webPreferences: webPreferences(),
  })
  // WSLg's window decorations have no maximize button, so start big; un-maximizing gives the size above.
  dmWindow.maximize()
  // Keep the DM View mark in the picker on the right monitor while the DM drags the window around.
  let moveTimer: ReturnType<typeof setTimeout> | null = null
  dmWindow.on('move', () => {
    if (moveTimer) clearTimeout(moveTimer)
    moveTimer = setTimeout(sendStatus, 200)
  })
  dmWindow.on('close', (event) => {
    if (!dmWindow!.webContents.isCrashed() && dmHeldOpen.holds()) event.preventDefault()
  })
  dmWindow.on('closed', () => {
    if (moveTimer) clearTimeout(moveTimer)
    dmWindow = null
    app.quit()
  })
  // Windows sends the mouse Back/Forward buttons to the app window, not the page (#313); an Item window with a Note takes them.
  dmWindow.on('app-command', (_event, command) => {
    if (command === 'browser-backward' || command === 'browser-forward') dmWindow?.webContents.send(IPC.appCommand, command)
  })
  loadPage(dmWindow, 'dm')
}

/** Brings the DM View to the front, from behind other windows or the taskbar. */
function showDmView() {
  if (dmWindow?.isMinimized()) dmWindow.restore()
  dmWindow?.show()
  dmWindow?.focus()
}

/** Every way to quit closes the DM View first, so it is held open here; it comes to the front, for the DM to see the question. */
const dmHeldOpen = new HeldOpen(() => {
  showDmView()
  dmWindow!.webContents.send(IPC.askToLeave)
})

/** Closes the Table View window without treating it as the DM hiding it. */
function destroyTableViewWindow() {
  const win = tableViewWindow
  tableViewWindow = null
  if (win && !win.isDestroyed()) {
    win.removeAllListeners('close')
    win.removeAllListeners('closed')
    win.destroy()
  }
}

/** Opens the Table View window fullscreen on `display`, or as a normal window when there is none. */
function openTableViewWindow(display: Display | null) {
  destroyTableViewWindow()
  tableDisplayId = display?.id ?? null
  const bounds = display?.bounds ?? { width: 1280, height: 720 }
  const win = new BrowserWindow({
    ...bounds,
    title: 'DnD Splitter — Table View',
    icon: windowIcon,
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
    // Fullscreen appears without taking the keyboard from the DM View; the DM clicks it to press Escape on it.
    if (display) win.showInactive()
    else win.show()
  }
  win.once('ready-to-show', showOnce)
  win.webContents.once('did-finish-load', showOnce)
  if (display) {
    // Fullscreen on the Table Display, players never close it; the DM hides it from the DM View.
    win.on('close', (event) => {
      if (!quitting) event.preventDefault()
    })
    dropToWindowedOnEscape(win)
  }
  // A Windowed Table View window is a normal window: its X hides the Table View window.
  win.on('closed', () => {
    if (tableViewWindow !== win) return
    tableViewWindow = null
    if (!quitting) markTableViewWindowHidden()
  })
  tableViewWindow = win
  loadPage(win, 'player')
  syncDisplayResolution()
}

/** Escape on a Fullscreen Table View window drops it to Windowed; the Table Display dropdown puts it back. */
function dropToWindowedOnEscape(win: BrowserWindow) {
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || input.key !== 'Escape') return
    event.preventDefault()
    // Reopening destroys this window, so wait until its input event has finished.
    setImmediate(() => {
      if (tableViewWindow === win) openTableViewWindow(null)
      broadcast()
    })
  })
}

/** The Table Display's real panel resolution, or null when Windowed. */
function detectedResolution() {
  const display = screen.getAllDisplays().find((d) => d.id === tableDisplayId)
  return display ? physicalResolution(display) : null
}

/**
 * Table Scale depends on the Table Display's real resolution, so keep the Session in step with it: the DM's typed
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

/** Works out which display the Table View window belongs on, and moves it there once the DM has shown it. */
function placeTableViewWindow() {
  const decision = decideTableDisplay(screen.getAllDisplays(), screen.getPrimaryDisplay().id, settings.playerDisplayId)
  if (decision.kind === 'ask') {
    // Only ask the DM to pick a Table Display (in Settings, Table View) once they want the Table View window up.
    needsDisplayPick = tableViewWindowShown
  } else {
    needsDisplayPick = false
    const target = decision.kind === 'use' ? decision.display : null
    const alreadyThere = tableViewWindow && !tableViewWindow.isDestroyed() && tableDisplayId === (target?.id ?? null)
    if (tableViewWindowShown && !alreadyThere) openTableViewWindow(target)
    else if (!tableViewWindowShown) {
      tableDisplayId = target?.id ?? null
      syncDisplayResolution()
    }
  }
  broadcast()
}

/** Opens the Table View window on the display the DM picked (see chooseTableDisplay). */
function showTableViewWindow() {
  if (tableViewWindowShown) return
  tableViewWindowShown = true
  openTableViewWindow(screen.getAllDisplays().find((d) => d.id === tableDisplayId) ?? null)
  broadcast()
}

/** Closes the Table View window; showing it again opens it on the Table Display picked in Settings, Table View. */
function hideTableViewWindow() {
  if (!tableViewWindowShown) return
  destroyTableViewWindow()
  markTableViewWindowHidden()
}

function markTableViewWindowHidden() {
  tableViewWindowShown = false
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
      if (MAIN_ONLY_COMMANDS.has(command.type)) throw new Error(`A window cannot send ${command.type}`)
      if (command.type === 'send' && !tableViewWindowShown) throw new Error('Show the Table View window before Sending')
      const result = session.dispatch(command)
      // An in-progress Effect Marker or Ruler drag only changes what players see: nothing to save, and the DM View draws its
      // own, so at pointer rate only the Table View window is updated.
      if (command.type === 'showInProgressEffectMarker' || (command.type === 'setRuler' && command.dragging)) sendPlayerModel()
      else if (UNSAVED_COMMANDS.has(command.type)) broadcast()
      else changed()
      return { ok: true, result }
    } catch (error) {
      return { ok: false, error: (error as Error).message }
    }
  })

  // The DM View has them already and players never get them, so no model is sent.
  ipcMain.handle(IPC.arrangeWindows, (_event, opened: unknown, arrangement: WindowArrangement) => {
    if (opened !== openedProjects) return
    session.dispatch({ type: 'arrangeWindows', arrangement })
    const waited = autosaver.pending
    autosaver.schedule()
    if (!waited) sendStatus()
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
      if (picked.canceled || !picked.filePaths[0]) return { ok: true, result: { canceled: true } }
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
      const next = session.emptyProject()
      next.dispatch({ type: 'setNotesFolder', path: settings.lastNotesFolder })
      next.dispatch(
        extname(source).toLowerCase() === '.dd2vtt' ? { type: 'importDd2vtt', bytes, name } : { type: 'importImageMap', bytes, name },
      )

      const target = await dialog.showSaveDialog(dmWindow!, {
        title: 'Save new Project as',
        defaultPath: join(dirname(source), `${name}.dndsplit`),
        filters: [{ name: 'DnD Splitter Project', extensions: ['dndsplit'] }],
      })
      // For the DM this is the same empty Project with a Map in it now: the Vault and the windows stay (#401).
      next.dispatch({ type: 'arrangeWindows', arrangement: session.dmModel().windowArrangement })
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
      if (picked.canceled || !picked.filePaths[0]) return { ok: true, result: { canceled: true } }
      const path = picked.filePaths[0]
      const opened = Session.load(new Uint8Array(readFileSync(path)))
      // Players see black after the DM switches Project (ADR 0006); only a restart restores the saved last Send.
      opened.dispatch({ type: 'blackOutTableViewWindow' })
      takeInLibrary(opened)
      replaceSession(opened, path)
      return { ok: true, result: {} }
    }),
  )

  // Saves the open Project, then starts an empty one or the sample as a new, unsaved one; players see nothing.
  for (const [channel, next] of [
    [IPC.newProject, () => session.emptyProject()],
    [IPC.openSample, sampleProject],
  ] as const) {
    ipcMain.handle(
      channel,
      respond(async () => {
        const project = next()
        project.dispatch({ type: 'setNotesFolder', path: settings.lastNotesFolder })
        replaceSession(project, null)
        return { ok: true, result: {} }
      }),
    )
  }

  ipcMain.handle(IPC.tourSeen, () => {
    settings.tourSeen = true
    writeSettings(settingsPath(), settings)
    sendStatus()
  })

  ipcMain.handle(
    IPC.saveProjectAs,
    respond(async () => {
      const target = await dialog.showSaveDialog(dmWindow!, {
        title: 'Save Project as',
        defaultPath: filePath ?? `${session.dmModel().projectName}.dndsplit`,
        filters: [{ name: 'DnD Splitter Project', extensions: ['dndsplit'] }],
      })
      if (target.canceled || !target.filePath) return { ok: true, result: { canceled: true } }
      autosaver.cancel()
      filePath = withExtension(target.filePath)
      rememberProject(filePath)
      saveNow()
      return { ok: true, result: {} }
    }),
  )

  ipcMain.handle(IPC.chooseTableDisplay, (_event, displayId: number | null) => {
    settings.playerDisplayId = displayId
    writeSettings(settingsPath(), settings)
    needsDisplayPick = false
    const display = screen.getAllDisplays().find((d) => d.id === displayId) ?? null
    if (tableViewWindowShown) openTableViewWindow(display)
    else {
      tableDisplayId = display?.id ?? null
      syncDisplayResolution()
    }
    broadcast()
  })

  // Like the diagonal, these describe the physical Table Display, so they apply at once (ADR 0006).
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

  ipcMain.handle(IPC.setAnimations, (_event, on: unknown) => {
    settings.animations = on === true
    writeSettings(settingsPath(), settings)
    sendPlayerModel()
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
    sendTheme()
    sendStatus()
  })

  ipcMain.handle(IPC.setCheckForUpdates, (_event, on: unknown) => {
    settings.checkForUpdates = on === true
    writeSettings(settingsPath(), settings)
    sendStatus()
  })

  ipcMain.handle(IPC.checkForUpdates, () => updates.check())

  ipcMain.handle(IPC.restartToInstall, async () => {
    // The installer doesn't wait for the app to close.
    await stopImport()
    updates.restart()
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

  ipcMain.handle(IPC.showTableViewWindow, () => showTableViewWindow())
  ipcMain.handle(IPC.hideTableViewWindow, () => hideTableViewWindow())

  ipcMain.handle(IPC.identifyDisplays, () => identifyDisplays(namedDisplays().map(({ number, name, display }) => ({ number, name, bounds: display.bounds }))))

  ipcMain.on(IPC.ready, (event) => {
    // Before the model, so nothing is ever drawn in another Theme's colours.
    sendTheme()
    broadcast()
    if (event.sender !== dmWindow?.webContents) return
    sendLibraryIntake()
    sheetSpells.tell()
  })

  ipcMain.on(IPC.unsaved, (_event, unsaved: boolean) => dmHeldOpen.told(unsaved))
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

/** What the last opened Project added to the Library, until the DM View is told (ADR-0036). */
let libraryIntake: LibraryIntake | null = null

/**
 * On opening a Project file (ADR-0025, ADR-0032, ADR-0036), not on starting a new one: its Custom Conditions the
 * Library lacks, with their icons, and its Stat Blocks and lair actions the Library lacks, with their Token Images, are
 * added to the Library without asking, in one write; clashes wait for the DM View's Resolve duplicates window. An
 * unusable Library never stops the Project from opening. The caller then lets the Library's Condition Icons and Marker
 * Textures win.
 */
function takeInLibrary(opened: Session) {
  try {
    const items = opened.libraryItems()
    const intake = libraryStore().takeInProject(items, { tokenImage: (id) => opened.tokenImageBytes(id), conditionIcon: (icon) => opened.conditionIconBytes(icon) })
    libraryIntake = intake.statBlocks || intake.lairActions || intake.clashes.length ? { projectName: items.projectName, ...intake } : null
    sendLibraryIntake()
  } catch {
    // The Vault says what is wrong with the Library when the DM opens it.
  }
}

/** Tells the DM View what opening a Project added to the Library; at start it waits for the DM View's ready. */
function sendLibraryIntake() {
  if (!libraryIntake || !dmWindow || dmWindow.isDestroyed()) return
  dmWindow.webContents.send(IPC.libraryIntake, libraryIntake)
  libraryIntake = null
}

/** The Library's Condition Icons and Marker Textures win over the Project's; an unusable Library has none. */
function useLibraryArt(target: Session) {
  try {
    target.useLibraryConditionIcons(libraryStore().conditionIcons())
    target.useLibraryMarkerTextures(libraryStore().markerTextures())
  } catch {
    target.useLibraryConditionIcons([])
    target.useLibraryMarkerTextures([])
  }
}

/** Lets the DM pick one file to upload into the Library, and reads it with `read`, which refuses an unusable one. */
async function pickImage(title: string, filter: Electron.FileFilter, read: (path: string) => Uint8Array): Promise<PickedBytesResponse> {
  try {
    const picked = await dialog.showOpenDialog(dmWindow!, { title, properties: ['openFile'], filters: [filter] })
    if (picked.canceled || !picked.filePaths[0]) return { ok: true, bytes: null }
    return { ok: true, bytes: read(picked.filePaths[0]) }
  } catch (error) {
    return { ok: false, error: (error as Error).message }
  }
}

async function bytesCall(run: () => Uint8Array | Promise<Uint8Array>): Promise<BytesResponse> {
  try {
    return { ok: true, bytes: await run() }
  } catch (error) {
    return { ok: false, error: (error as Error).message }
  }
}

let notes: NotesStore | null = null
/** The files watched in the Notes folder, each with what stops it. */
const watchedNotes = new Map<string, () => void>()

/** The store for the open Project's Notes folder (#272); refuses when none is picked or it is gone. */
function notesStore(): NotesStore {
  const folder = session.dmModel().notesFolder
  if (!folder) throw new Error('Pick a Notes folder first')
  if (!existsSync(folder)) throw new Error(`The Notes folder ${folder} is missing`)
  if (notes?.folder !== folder) notes = new NotesStore(folder)
  return notes
}

/** Watches these files and no others. One watched already goes on, so that no change to it is missed; `[]` comes before another Notes folder. */
function watchNotes(paths: string[]) {
  for (const [path, stop] of watchedNotes) {
    if (paths.includes(path)) continue
    stop()
    watchedNotes.delete(path)
  }
  for (const path of paths) {
    if (watchedNotes.has(path)) continue
    try {
      watchedNotes.set(path, notesStore().watch(path, (text) => dmWindow?.webContents.send(IPC.noteChanged, { path, text })))
    } catch {
      // A Story Board can name a file outside the Notes folder: the store refuses it, and the others are still watched.
    }
  }
}

/** The Notion import that waits for the DM's choices; the renderer only gets the list. */
let waitingImport: Extract<NotionImportStep, { conflicts: unknown }> | null = null
/** The Notion import at work, and what stops it. */
let runningImport: { step: Promise<NotionImportStep>; stop: AbortController } | null = null

async function dropWaitingImport() {
  const waiting = waitingImport
  waitingImport = null
  await waiting?.cancel()
}

async function runImport(start: (signal: AbortSignal) => Promise<NotionImportStep>): Promise<NotionImportResult> {
  if (quitting) throw new Error('The app is closing; nothing was imported.')
  const stop = new AbortController()
  runningImport = { step: start(stop.signal), stop }
  try {
    const step = await runningImport.step
    waitingImport = 'conflicts' in step ? step : null
    return 'conflicts' in step ? { conflicts: step.conflicts } : step
  } finally {
    runningImport = null
  }
}

/** Ends any Notion import before the app closes: one at work first puts the Notes folder back as it was. */
async function stopImport() {
  if (runningImport) {
    runningImport.stop.abort(new Error('The app was closed'))
    await runningImport.step.catch((error) => {
      // The import box may be gone already.
      if (error instanceof NotPutBackError) dialog.showErrorBox('Import from Notion', error.message)
    })
  }
  await dropWaitingImport()
}

/** The calls that add, move or delete files, after which the DM View lists the Notes folder again. */
const LIST_CHANGING: readonly string[] = [IPC.createNote, IPC.addNoteFile, IPC.pickNoteFiles, IPC.importNotion, IPC.resolveNotionImport, IPC.moveNote, IPC.trashNote]

function registerNotesIpc() {
  const handle = <A extends unknown[], T>(channel: string, run: (...args: A) => T | Promise<T>) =>
    ipcMain.handle(channel, async (_event, ...args): Promise<NotesResponse<T>> => {
      try {
        const value = await run(...(args as A))
        if (LIST_CHANGING.includes(channel)) dmWindow?.webContents.send(IPC.notesListChanged)
        return { ok: true, value }
      } catch (error) {
        return { ok: false, error: (error as Error).message }
      }
    })

  handle(IPC.chooseNotesFolder, async () => {
    const picked = await dialog.showOpenDialog(dmWindow!, {
      title: 'Choose Notes folder',
      defaultPath: session.dmModel().notesFolder ?? settings.lastNotesFolder ?? undefined,
      properties: ['openDirectory', 'createDirectory'],
    })
    const folder = picked.canceled ? null : (picked.filePaths[0] ?? null)
    if (folder) {
      watchNotes([])
      session.dispatch({ type: 'setNotesFolder', path: folder })
      settings.lastNotesFolder = folder
      writeSettings(settingsPath(), settings)
      changed()
    }
    return folder
  })
  handle(IPC.listNotes, () => notesStore().list())
  handle(IPC.readNote, (path: string) => notesStore().read(path))
  handle(IPC.readNoteFile, (path: string) => notesStore().readBytes(path))
  handle(IPC.writeNote, (path: string, text: string, over?: string) => {
    if (over !== undefined) return notesStore().writeOver(path, text, over)
    notesStore().write(path, text)
    return null
  })
  handle(IPC.createNote, (path: string, text?: string) => {
    notesStore().createNote(path, text)
    return null
  })
  handle(IPC.createNoteFolder, (path: string) => {
    notesStore().createFolder(path)
    return null
  })
  handle(IPC.addNoteFile, (folder: string, name: string, bytes: Uint8Array) => notesStore().addFile(folder, name, bytes))
  // The paths come from this dialog, never from the renderer (#331).
  handle(IPC.pickNoteFiles, async (folder: string) => {
    const picked = await dialog.showOpenDialog(dmWindow!, { title: 'Add files to the Notes folder', properties: ['openFile', 'multiSelections'] })
    return picked.canceled ? { added: [], failed: [] } : notesStore().copyFiles(folder, picked.filePaths)
  })
  handle(IPC.importNotion, async () => {
    const store = notesStore()
    const picked = await dialog.showOpenDialog(dmWindow!, { title: 'Pick the zip Notion exported', properties: ['openFile'], filters: [{ name: 'Notion export', extensions: ['zip'] }] })
    if (picked.canceled) return null
    await dropWaitingImport()
    return runImport((signal) =>
      importNotionExport(store, picked.filePaths[0], {
        // Not the system's temporary folder: on Linux that is often in memory, and an export can be GBs.
        work: userDataFile('notion-import'),
        onProgress: (fraction) => dmWindow?.webContents.send(IPC.notionProgress, fraction),
        signal,
      }),
    )
  })
  handle(IPC.resolveNotionImport, async (choices: Record<string, NotionChoice> | null) => {
    if (!choices) return (await dropWaitingImport(), null)
    const waiting = waitingImport
    waitingImport = null
    if (!waiting) throw new Error('That import is no longer open. Pick the zip again; nothing was imported.')
    return runImport((signal) => waiting.resolve(choices, signal))
  })
  handle(IPC.openNoteFile, async (path: string) => {
    const error = await shell.openPath(notesStore().openablePath(path))
    if (error) throw new Error(error)
    return null
  })
  // The Library folder's too. It takes a name, not a path, so the renderer can't have main open anything else.
  handle(IPC.openFolder, async (which: unknown) => {
    if (which !== 'library' && which !== 'notes') throw new Error('Only the Library folder or the Notes folder can be opened')
    const folder = which === 'library' ? libraryStore().folder : session.dmModel().notesFolder
    if (!folder) throw new Error('Pick a Notes folder first')
    // A Project file can name a program as its Notes folder, which openPath would run; without the separator, so would a Notes.exe beside the folder Notes.
    if (!statSync(folder, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`The folder ${folder} is missing`)
    const error = await shell.openPath(join(folder, sep))
    if (error) throw new Error(error)
    return null
  })
  handle(IPC.moveNote, (from: string, to: string) => {
    notesStore().move(from, to)
    return null
  })
  handle(IPC.trashNote, (path: string) => notesStore().trash(path))
  handle(IPC.isObsidianVault, () => notesStore().isObsidianVault())
  handle(IPC.openInObsidian, async (path: string) => {
    const uri = notesStore().obsidianUri(path)
    if (!uri) throw new Error('The Notes folder is not an Obsidian vault')
    await shell.openExternal(uri)
    return null
  })
  handle(IPC.watchNotes, (paths: string[]) => {
    watchNotes(paths)
    return null
  })
  // The address comes from a file another app may have written, so only a web page opens.
  handle(IPC.openWebPage, async (address: unknown) => {
    const url = webAddress(address)
    if (!url) throw new Error('Only a web page (http or https) can be opened')
    await shell.openExternal(url)
    return null
  })
}

function registerLibraryIpc() {
  ipcMain.handle(IPC.loadLibrary, libraryCall(() => ({ ok: true, library: libraryStore().load() })))
  ipcMain.handle(IPC.resolveLibraryClashes, (_event, choices: Record<string, ClashChoice>) =>
    libraryCall(() => {
      libraryStore().resolveClashes(choices)
      return { ok: true, library: libraryStore().load() }
    })(),
  )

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
        useLibraryArt(session)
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
  ipcMain.handle(IPC.handoutImage, (_event, imageId: string) =>
    bytesCall(() => {
      const bytes = session.handoutImageBytes(imageId)
      if (!bytes) throw new Error('Players no longer see that Handout')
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
  ipcMain.handle(IPC.markerTexture, (_event, image: string) =>
    bytesCall(() => {
      const bytes = session.markerTextureBytes(image)
      if (!bytes) throw new Error(`No Marker Texture ${image}`)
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
  // Every Library edit (ADR-0011). The open Project follows those that change a Condition Icon or a Marker
  // Texture, live on both screens (ADR-0032, #286).
  ipcMain.handle(IPC.library, (_event, command: LibraryCommand): LibraryResponse | LibraryEditResponse => {
    try {
      const store = libraryStore()
      const id = editLibrary(store, session, command)
      if (['setConditionIcon', 'createSpell', 'updateSpell', 'setMarkerTexture', 'chooseKeptUpload'].includes(command.type)) changed()
      return { ok: true, library: store.load(), ...(id === null ? {} : { id }) }
    } catch (error) {
      return { ok: false, error: (error as Error).message }
    }
  })
  ipcMain.handle(IPC.pickConditionIcon, () => pickImage('Choose a Condition Icon', { name: 'Images', extensions: ['png', 'webp', 'jpg', 'jpeg'] }, readImageSource))
  ipcMain.handle(IPC.pickMarkerTexture, () => pickImage('Choose a Marker Texture', { name: 'PNG sprite sheets', extensions: ['png'] }, readMarkerTextureSource))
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

// ---------------------------------------------------------------- Character Sheets (#277)

/** What the DM is asked about the spells of the sheets just imported (#488). Players get nothing of it. */
const sheetSpells = new SheetSpellAsking({
  session: () => session,
  library: libraryStore,
  show: (ask) => {
    if (dmWindow && !dmWindow.isDestroyed()) dmWindow.webContents.send(IPC.sheetSpells, ask)
  },
})

/** The PC a window names, or null when the open Project has no such PC. */
const pcNamed = (pcId: unknown) => session.dmModel().pcs.find((p) => p.id === pcId) ?? null

/** Asks for a sheet's PDF; null when the DM cancels. */
async function pickSheet(title: string, defaultPath?: string): Promise<string | null> {
  const picked = await dialog.showOpenDialog(dmWindow!, { title, defaultPath, properties: ['openFile'], filters: [{ name: 'More Purple More Better sheet', extensions: ['pdf'] }] })
  return picked.canceled ? null : (picked.filePaths[0] ?? null)
}

/** Reads the sheet at `path` into a PC, or into a new one, and asks about its spells; a sheet that cannot be read leaves the Project as it was. */
async function importSheet(pcId: string | null, path: string | null): Promise<DispatchResponse> {
  if (path === null) return { ok: true, result: { canceled: true } }
  const project = session
  const { sheet, spellTexts } = await importSheetFile(path)
  // PC ids repeat between Projects, so a sheet read while the DM opened another one must not land there.
  if (session !== project) throw new Error('Another Project was opened while the sheet was read; it was not imported')
  const result = session.dispatch({ type: 'importCharacterSheet', pcId, sheet })
  changed()
  sheetSpells.imported(pcId ?? result.createdId!, spellTexts)
  return { ok: true, result }
}

function registerCharacterSheetIpc() {
  ipcMain.handle(IPC.importCharacterSheet, (_event, pcId: unknown) =>
    respond(async () => {
      const pc = pcNamed(pcId)
      if (pcId !== null && !pc) throw new Error('That PC is no longer in the Project')
      return importSheet(pc?.id ?? null, await pickSheet(pc ? `Import the sheet of ${pc.name}` : 'Make a PC from a sheet'))
    })(),
  )

  // The PDF's path comes from the PC's stored sheet, never from the window. One that has moved, or that someone else's
  // Project made up, is asked for.
  ipcMain.handle(IPC.reimportCharacterSheet, (_event, pcId: unknown) =>
    respond(async () => {
      const pc = pcNamed(pcId)
      if (!pc?.sheet) throw new Error('That PC has no Character Sheet to import again')
      const file = pdfName(pc.sheet)
      return importSheet(pc.id, (await storedPdfPath(pc.sheet)) ?? (await pickSheet(`Find the sheet of ${pc.name}${file && ` (was ${file})`}`, file)))
    })(),
  )

  ipcMain.handle(IPC.answerSheetSpells, (_event, askId: number, choices: Record<string, SpellChoice>) =>
    libraryCall(() => {
      sheetSpells.answer(askId, choices)
      // A built-in Spell that became the Library's own brings its Marker Texture.
      useLibraryArt(session)
      changed()
      return { ok: true, library: libraryStore().load() }
    })(),
  )

  ipcMain.handle(IPC.characterSheetChanged, async (_event, pcId: unknown): Promise<SheetChange> => {
    const sheet = pcNamed(pcId)?.sheet
    return sheet ? sheetChanged(sheet) : 'no-change-seen'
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

/** Reopens the Project the DM last had open, taking it into the Library as opening it does. */
function openLastProject() {
  const path = settings.lastProjectPath
  const bytes = path ? readFileIfExists(path) : null
  if (!path || !bytes) return
  try {
    session = Session.load(bytes)
    if (isRecoveryFile(path)) recoveryFile = path
    else filePath = path
    takeInLibrary(session)
  } catch (error) {
    lastError = `Could not reopen ${path}: ${(error as Error).message}`
  }
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null)
  settings = readSettings(settingsPath())
  openLastProject()
  useLibraryArt(session)
  registerIpc()
  registerLibraryIpc()
  registerNotesIpc()
  registerCharacterSheetIpc()
  registerOpen5eIpc()
  createDmWindow()
  const tray = openTray(trayIcon, { showDmView, quit: () => dmWindow?.close() }, console.error)
  app.on('will-quit', () => tray?.destroy())
  placeTableViewWindow()
  updates.start(settings.checkForUpdates)
  for (const event of ['display-added', 'display-removed', 'display-metrics-changed'] as const) {
    screen.on(event as 'display-added', () => {
      const stillThere = screen.getAllDisplays().some((d) => d.id === tableDisplayId)
      // A Windowed Table View window stays where the DM put it; only the DM makes it Fullscreen.
      const windowed = tableViewWindowShown && tableDisplayId === null
      if (needsDisplayPick || (!windowed && (tableDisplayId === null || !stillThere))) placeTableViewWindow()
      else {
        syncDisplayResolution()
        broadcast()
      }
    })
  }
})

app.on('before-quit', (event) => {
  // The DM View closes first, and quits the app again once it has: it stays while a Story Board can't be saved and the DM chooses so (`dmHeldOpen`, #525).
  if (dmWindow) {
    event.preventDefault()
    return dmWindow.close()
  }
  quitting = true
  autosaver.flush()
  if (!runningImport && !waitingImport) return
  event.preventDefault()
  void stopImport().finally(() => app.quit())
})

app.on('window-all-closed', () => app.quit())
