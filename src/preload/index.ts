import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type DndSplitterApi } from '../shared/api'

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
  saveProjectAs: () => ipcRenderer.invoke(IPC.saveProjectAs),
  choosePlayerDisplay: (displayId) => ipcRenderer.invoke(IPC.choosePlayerDisplay, displayId),
  showPlayerScreen: () => ipcRenderer.invoke(IPC.showPlayerScreen),
  hidePlayerScreen: () => ipcRenderer.invoke(IPC.hidePlayerScreen),
  identifyDisplays: () => ipcRenderer.invoke(IPC.identifyDisplays),
  setResolutionOverride: (resolution) => ipcRenderer.invoke(IPC.setResolutionOverride, resolution),
  setDiagonalUnit: (unit) => ipcRenderer.invoke(IPC.setDiagonalUnit, unit),
  setPanelWidth: (panel, width) => ipcRenderer.invoke(IPC.setPanelWidth, panel, width),
  // Synchronous on purpose: the Theme must be on the page before its first paint.
  initialAppearance: ipcRenderer.sendSync(IPC.appearance),
  setAppearance: (appearance) => ipcRenderer.invoke(IPC.setAppearance, appearance),
  exportTheme: (theme) => ipcRenderer.invoke(IPC.exportTheme, theme),
  importTheme: () => ipcRenderer.invoke(IPC.importTheme),
  loadLibrary: () => ipcRenderer.invoke(IPC.loadLibrary),
  chooseLibraryFolder: () => ipcRenderer.invoke(IPC.chooseLibraryFolder),
  libraryImageSource: (statBlockId) => ipcRenderer.invoke(IPC.libraryImageSource, statBlockId),
  storeLibraryImage: (statBlockId, webp) => ipcRenderer.invoke(IPC.storeLibraryImage, statBlockId, webp),
  libraryImage: (statBlockId) => ipcRenderer.invoke(IPC.libraryImage, statBlockId),
  createStatBlock: (statBlock) => ipcRenderer.invoke(IPC.createStatBlock, statBlock),
  updateStatBlock: (statBlockId, statBlock) => ipcRenderer.invoke(IPC.updateStatBlock, statBlockId, statBlock),
  duplicateStatBlock: (statBlockId) => ipcRenderer.invoke(IPC.duplicateStatBlock, statBlockId),
  deleteStatBlock: (statBlockId) => ipcRenderer.invoke(IPC.deleteStatBlock, statBlockId),
  createSpell: (spell) => ipcRenderer.invoke(IPC.createSpell, spell),
  updateSpell: (spellId, spell) => ipcRenderer.invoke(IPC.updateSpell, spellId, spell),
  deleteSpell: (spellId) => ipcRenderer.invoke(IPC.deleteSpell, spellId),
  createLairActions: (lairActions) => ipcRenderer.invoke(IPC.createLairActions, lairActions),
  updateLairActions: (id, lairActions) => ipcRenderer.invoke(IPC.updateLairActions, id, lairActions),
  deleteLairActions: (id) => ipcRenderer.invoke(IPC.deleteLairActions, id),
  saveFeatureTemplate: (index, entry) => ipcRenderer.invoke(IPC.saveFeatureTemplate, index, entry),
  deleteFeatureTemplate: (index) => ipcRenderer.invoke(IPC.deleteFeatureTemplate, index),
  addCustomCondition: (entry) => ipcRenderer.invoke(IPC.addCustomCondition, entry),
  updateCustomCondition: (name, description) => ipcRenderer.invoke(IPC.updateCustomCondition, name, description),
  deleteCustomCondition: (name) => ipcRenderer.invoke(IPC.deleteCustomCondition, name),
  pickConditionIcon: () => ipcRenderer.invoke(IPC.pickConditionIcon),
  setConditionIcon: (target, webp) => ipcRenderer.invoke(IPC.setConditionIcon, target, webp),
  importLibrary: (format) => ipcRenderer.invoke(IPC.importLibrary, format),
  onImportFilesPicked: (listener) => subscribe(IPC.importFilesPicked, listener),
  exportLibrary: (format, statBlockIds) => ipcRenderer.invoke(IPC.exportLibrary, format, statBlockIds),
  open5eDocuments: () => ipcRenderer.invoke(IPC.open5eDocuments),
  importOpen5eDocument: (documentKey, downloadId, content) => ipcRenderer.invoke(IPC.importOpen5eDocument, documentKey, downloadId, content),
  cancelOpen5eImport: () => ipcRenderer.invoke(IPC.cancelOpen5eImport),
  onOpen5eProgress: (listener) => subscribe(IPC.open5eProgress, listener),
  onDmModel: (listener) => subscribe(IPC.dmModel, listener),
  onStatus: (listener) => subscribe(IPC.status, listener),
  mapImage: (imageId) => ipcRenderer.invoke(IPC.mapImage, imageId),
  tokenImage: (imageId) => ipcRenderer.invoke(IPC.tokenImage, imageId),
  conditionIcon: (iconId) => ipcRenderer.invoke(IPC.conditionIcon, iconId),
  onPlayerModel: (listener) => subscribe(IPC.playerModel, listener),
  ready: () => ipcRenderer.send(IPC.ready),
}

contextBridge.exposeInMainWorld('dndSplitter', api)
