import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type DndSplitterApi } from '../shared/api'
import type { HandoutView, PlayerScreenModel } from '../core/types'

function subscribe<T>(channel: string, listener: (value: T) => void): () => void {
  const handler = (_event: unknown, value: T) => listener(value)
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
  choosePlayerDisplay: (displayId) => ipcRenderer.invoke(IPC.choosePlayerDisplay, displayId),
  showPlayerScreen: () => ipcRenderer.invoke(IPC.showPlayerScreen),
  hidePlayerScreen: () => ipcRenderer.invoke(IPC.hidePlayerScreen),
  identifyDisplays: () => ipcRenderer.invoke(IPC.identifyDisplays),
  setResolutionOverride: (resolution) => ipcRenderer.invoke(IPC.setResolutionOverride, resolution),
  setDiagonalUnit: (unit) => ipcRenderer.invoke(IPC.setDiagonalUnit, unit),
  setPanelWidth: (panel, width) => ipcRenderer.invoke(IPC.setPanelWidth, panel, width),
  setNotesPane: (pane) => ipcRenderer.invoke(IPC.setNotesPane, pane),
  // Synchronous on purpose: the Theme must be on the page before its first paint.
  initialAppearance: ipcRenderer.sendSync(IPC.appearance),
  setAppearance: (appearance) => ipcRenderer.invoke(IPC.setAppearance, appearance),
  exportTheme: (theme) => ipcRenderer.invoke(IPC.exportTheme, theme),
  importTheme: () => ipcRenderer.invoke(IPC.importTheme),
  setCheckForUpdates: (on) => ipcRenderer.invoke(IPC.setCheckForUpdates, on),
  checkForUpdates: () => ipcRenderer.invoke(IPC.checkForUpdates),
  restartToInstall: () => ipcRenderer.invoke(IPC.restartToInstall),
  loadLibrary: () => ipcRenderer.invoke(IPC.loadLibrary),
  chooseLibraryFolder: () => ipcRenderer.invoke(IPC.chooseLibraryFolder),
  libraryImageSource: (statBlockId) => ipcRenderer.invoke(IPC.libraryImageSource, statBlockId),
  storeLibraryImage: (statBlockId, webp) => ipcRenderer.invoke(IPC.storeLibraryImage, statBlockId, webp),
  libraryImage: (statBlockId) => ipcRenderer.invoke(IPC.libraryImage, statBlockId),
  library: (command) => ipcRenderer.invoke(IPC.library, command),
  pickConditionIcon: () => ipcRenderer.invoke(IPC.pickConditionIcon),
  importLibrary: (format) => ipcRenderer.invoke(IPC.importLibrary, format),
  onImportFilesPicked: (listener) => subscribe(IPC.importFilesPicked, listener),
  exportLibrary: (format, statBlockIds) => ipcRenderer.invoke(IPC.exportLibrary, format, statBlockIds),
  open5eDocuments: () => ipcRenderer.invoke(IPC.open5eDocuments),
  importOpen5eDocument: (documentKey, downloadId, content) => ipcRenderer.invoke(IPC.importOpen5eDocument, documentKey, downloadId, content),
  cancelOpen5eImport: () => ipcRenderer.invoke(IPC.cancelOpen5eImport),
  onOpen5eProgress: (listener) => subscribe(IPC.open5eProgress, listener),
  onDmModel: (listener) => subscribe(IPC.dmModel, listener),
  chooseNotesFolder: () => ipcRenderer.invoke(IPC.chooseNotesFolder),
  listNotes: () => ipcRenderer.invoke(IPC.listNotes),
  readNote: (path) => ipcRenderer.invoke(IPC.readNote, path),
  readNoteFile: (path) => ipcRenderer.invoke(IPC.readNoteFile, path),
  writeNote: (path, text) => ipcRenderer.invoke(IPC.writeNote, path, text),
  createNote: (path, text) => ipcRenderer.invoke(IPC.createNote, path, text),
  createNoteFolder: (path) => ipcRenderer.invoke(IPC.createNoteFolder, path),
  moveNote: (from, to) => ipcRenderer.invoke(IPC.moveNote, from, to),
  trashNote: (path) => ipcRenderer.invoke(IPC.trashNote, path),
  watchNote: (path) => ipcRenderer.invoke(IPC.watchNote, path),
  isObsidianVault: () => ipcRenderer.invoke(IPC.isObsidianVault),
  openInObsidian: (path) => ipcRenderer.invoke(IPC.openInObsidian, path),
  onNoteChanged: (listener) => subscribe(IPC.noteChanged, listener),
  onAppCommand: (listener) => subscribe(IPC.appCommand, listener),
  onStatus: (listener) => subscribe(IPC.status, listener),
  mapImage: (imageId) => ipcRenderer.invoke(IPC.mapImage, imageId),
  tokenImage: (imageId) => ipcRenderer.invoke(IPC.tokenImage, imageId),
  conditionIcon: (iconId) => ipcRenderer.invoke(IPC.conditionIcon, iconId),
  handoutImage: (handoutId, index) => ipcRenderer.invoke(IPC.handoutImage, handoutId, index),
  onPlayerModel: (listener) => {
    const handler = (_event: unknown, model: PlayerScreenModel | null, handout: HandoutView | null) => listener(model, handout)
    ipcRenderer.on(IPC.playerModel, handler)
    return () => ipcRenderer.removeListener(IPC.playerModel, handler)
  },
  ready: () => ipcRenderer.send(IPC.ready),
}

contextBridge.exposeInMainWorld('dndSplitter', api)
