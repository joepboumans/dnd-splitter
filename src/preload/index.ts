import { contextBridge, ipcRenderer } from 'electron'
import type { DmViewModel } from '../core/types'
import { IPC, type AppStatus, type DndSplitterApi } from '../shared/api'

function subscribe<T extends unknown[]>(channel: string, listener: (...values: T) => void): () => void {
  const handler = (_event: unknown, ...values: T) => listener(...values)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

const api: DndSplitterApi = {
  dispatch: (command) => ipcRenderer.invoke(IPC.dispatch, command),
  importMap: () => ipcRenderer.invoke(IPC.importMap),
  addMapPiece: () => ipcRenderer.invoke(IPC.addMapPiece),
  openProject: () => ipcRenderer.invoke(IPC.openProject),
  newProject: () => ipcRenderer.invoke(IPC.newProject),
  openSample: () => ipcRenderer.invoke(IPC.openSample),
  markTourSeen: () => ipcRenderer.invoke(IPC.tourSeen),
  saveProjectAs: () => ipcRenderer.invoke(IPC.saveProjectAs),
  chooseTableDisplay: (displayId) => ipcRenderer.invoke(IPC.chooseTableDisplay, displayId),
  showTableViewWindow: () => ipcRenderer.invoke(IPC.showTableViewWindow),
  showAndSend: () => ipcRenderer.invoke(IPC.showAndSend),
  hideTableViewWindow: () => ipcRenderer.invoke(IPC.hideTableViewWindow),
  identifyDisplays: () => ipcRenderer.invoke(IPC.identifyDisplays),
  setResolutionOverride: (resolution) => ipcRenderer.invoke(IPC.setResolutionOverride, resolution),
  setDiagonalUnit: (unit) => ipcRenderer.invoke(IPC.setDiagonalUnit, unit),
  setAnimations: (on) => ipcRenderer.invoke(IPC.setAnimations, on),
  setPanelWidth: (panel, width) => ipcRenderer.invoke(IPC.setPanelWidth, panel, width),
  // Synchronous on purpose: the Theme must be on the page before its first paint.
  initialAppearance: ipcRenderer.sendSync(IPC.appearance),
  maxFps: Number(process.env.DND_SPLITTER_MAX_FPS) || 0,
  setAppearance: (appearance) => ipcRenderer.invoke(IPC.setAppearance, appearance),
  exportTheme: (theme) => ipcRenderer.invoke(IPC.exportTheme, theme),
  importTheme: () => ipcRenderer.invoke(IPC.importTheme),
  setCheckForUpdates: (on) => ipcRenderer.invoke(IPC.setCheckForUpdates, on),
  checkForUpdates: () => ipcRenderer.invoke(IPC.checkForUpdates),
  restartToInstall: () => ipcRenderer.invoke(IPC.restartToInstall),
  loadLibrary: () => ipcRenderer.invoke(IPC.loadLibrary),
  openFolder: (which) => ipcRenderer.invoke(IPC.openFolder, which),
  chooseLibraryFolder: () => ipcRenderer.invoke(IPC.chooseLibraryFolder),
  libraryImageSource: (statBlockId) => ipcRenderer.invoke(IPC.libraryImageSource, statBlockId),
  storeLibraryImage: (statBlockId, webp) => ipcRenderer.invoke(IPC.storeLibraryImage, statBlockId, webp),
  libraryImage: (statBlockId) => ipcRenderer.invoke(IPC.libraryImage, statBlockId),
  library: (command) => ipcRenderer.invoke(IPC.library, command),
  onLibraryIntake: (listener) => subscribe(IPC.libraryIntake, listener),
  resolveLibraryClashes: (choices) => ipcRenderer.invoke(IPC.resolveLibraryClashes, choices),
  pickConditionIcon: () => ipcRenderer.invoke(IPC.pickConditionIcon),
  pickMarkerTexture: () => ipcRenderer.invoke(IPC.pickMarkerTexture),
  importLibrary: (format) => ipcRenderer.invoke(IPC.importLibrary, format),
  onImportFilesPicked: (listener) => subscribe(IPC.importFilesPicked, listener),
  exportLibrary: (format, statBlockIds) => ipcRenderer.invoke(IPC.exportLibrary, format, statBlockIds),
  open5eDocuments: () => ipcRenderer.invoke(IPC.open5eDocuments),
  importOpen5eDocument: (documentKey, downloadId, content) => ipcRenderer.invoke(IPC.importOpen5eDocument, documentKey, downloadId, content),
  cancelOpen5eImport: () => ipcRenderer.invoke(IPC.cancelOpen5eImport),
  onOpen5eProgress: (listener) => subscribe(IPC.open5eProgress, listener),
  importCharacterSheet: (pcId) => ipcRenderer.invoke(IPC.importCharacterSheet, pcId),
  reimportCharacterSheet: (pcId) => ipcRenderer.invoke(IPC.reimportCharacterSheet, pcId),
  characterSheetChanged: (pcId) => ipcRenderer.invoke(IPC.characterSheetChanged, pcId),
  onSheetSpells: (listener) => subscribe(IPC.sheetSpells, listener),
  answerSheetSpells: (askId, choices) => ipcRenderer.invoke(IPC.answerSheetSpells, askId, choices),
  onDmModel: (listener) => subscribe(IPC.dmModel, (model: DmViewModel, opened: number) => listener(model, opened)),
  arrangeWindows: (opened, arrangement) => ipcRenderer.invoke(IPC.arrangeWindows, opened, arrangement),
  chooseNotesFolder: () => ipcRenderer.invoke(IPC.chooseNotesFolder),
  listNotes: () => ipcRenderer.invoke(IPC.listNotes),
  readNote: (path) => ipcRenderer.invoke(IPC.readNote, path),
  readNoteFile: (path) => ipcRenderer.invoke(IPC.readNoteFile, path),
  writeNote: (path, text) => ipcRenderer.invoke(IPC.writeNote, path, text),
  createNote: (path, text) => ipcRenderer.invoke(IPC.createNote, path, text),
  createNoteFolder: (path) => ipcRenderer.invoke(IPC.createNoteFolder, path),
  addNoteFile: (folder, name, bytes) => ipcRenderer.invoke(IPC.addNoteFile, folder, name, bytes),
  pickNoteFiles: (folder) => ipcRenderer.invoke(IPC.pickNoteFiles, folder),
  importNotion: () => ipcRenderer.invoke(IPC.importNotion),
  resolveNotionImport: (choices) => ipcRenderer.invoke(IPC.resolveNotionImport, choices),
  onNotionProgress: (listener) => subscribe(IPC.notionProgress, listener),
  openNoteFile: (path) => ipcRenderer.invoke(IPC.openNoteFile, path),
  moveNote: (from, to) => ipcRenderer.invoke(IPC.moveNote, from, to),
  trashNote: (path) => ipcRenderer.invoke(IPC.trashNote, path),
  watchNotes: (paths) => ipcRenderer.invoke(IPC.watchNotes, paths),
  isObsidianVault: () => ipcRenderer.invoke(IPC.isObsidianVault),
  openInObsidian: (path) => ipcRenderer.invoke(IPC.openInObsidian, path),
  onNoteChanged: (listener) => subscribe(IPC.noteChanged, listener),
  onNotesListChanged: (listener) => subscribe(IPC.notesListChanged, listener),
  onAppCommand: (listener) => subscribe(IPC.appCommand, listener),
  onStatus: (listener) => {
    const alone = subscribe(IPC.status, listener)
    const withModel = subscribe(IPC.dmModel, (_model: DmViewModel, _opened: number, status: AppStatus) => listener(status))
    return () => (alone(), withModel())
  },
  mapImage: (imageId) => ipcRenderer.invoke(IPC.mapImage, imageId),
  tokenImage: (imageId) => ipcRenderer.invoke(IPC.tokenImage, imageId),
  conditionIcon: (iconId) => ipcRenderer.invoke(IPC.conditionIcon, iconId),
  markerTexture: (imageId) => ipcRenderer.invoke(IPC.markerTexture, imageId),
  handoutImage: (imageId) => ipcRenderer.invoke(IPC.handoutImage, imageId),
  onPlayerModel: (listener) => subscribe(IPC.playerModel, listener),
  playerModelDrawn: (modelNumber) => ipcRenderer.invoke(IPC.playerModelDrawn, modelNumber),
  onLoadAhead: (listener) => subscribe(IPC.loadAhead, listener),
  onTheme: (listener) => subscribe(IPC.theme, listener),
  ready: () => ipcRenderer.send(IPC.ready),
  // With the time here: main can be busy when it arrives.
  mapDrawn: () => ipcRenderer.send(IPC.mapDrawn, Date.now()),
}

contextBridge.exposeInMainWorld('dndSplitter', api)
