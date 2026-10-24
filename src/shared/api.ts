import type { Command, CommandResult, DmScreenModel, PlayerScreenModel } from '../core/types'

export interface MapImage {
  imageId: string
  mime: string
  bytes: Uint8Array
}

export interface DisplayChoice {
  id: number
  /** The number Identify shows on this monitor; displays are listed in this order. */
  number: number
  /** Where the monitor sits, such as "Left" or "Top right" (see nameDisplays). */
  name: string
  width: number
  height: number
  /** True for the monitor the DM Screen is on. */
  dmScreen: boolean
}

export interface AppStatus {
  /** Where the Project autosaves to, or null if it lives only in the app's recovery file. */
  filePath: string | null
  /** True while there are changes not yet written to disk. */
  dirty: boolean
  lastError: string | null
  displays: DisplayChoice[]
  /** The display the Player Screen is on, or null when it runs as a normal window. */
  playerDisplayId: number | null
  /** Set when there are several extra displays and the DM has not picked one yet. */
  needsDisplayPick: boolean
  /** False while the Player Screen is Hidden: at startup, and after the DM hides or closes it. */
  playerScreenShown: boolean
}

export type DispatchResponse = { ok: true; result: CommandResult } | { ok: false; error: string }

/** Sends one command to the Session. */
export type Dispatch = (command: Command) => Promise<DispatchResponse>

/** What the preload script exposes as `window.dndSplitter`. */
export interface DndSplitterApi {
  // DM Screen
  dispatch(command: Command): Promise<DispatchResponse>
  importMap(): Promise<DispatchResponse>
  openProject(): Promise<DispatchResponse>
  saveProjectAs(): Promise<DispatchResponse>
  choosePlayerDisplay(displayId: number | null): Promise<void>
  /** Opens the Player Screen if it is not up yet. */
  showPlayerScreen(): Promise<void>
  /** Closes the Player Screen (Hidden) if it is up. */
  hidePlayerScreen(): Promise<void>
  /** Briefly shows each monitor's number on that monitor. */
  identifyDisplays(): Promise<void>
  onDmModel(listener: (model: DmScreenModel) => void): () => void
  onStatus(listener: (status: AppStatus) => void): () => void
  // Both screens
  onMapImage(listener: (image: MapImage) => void): () => void
  // Player Screen
  /** Null means black: nothing has been Sent yet. */
  onPlayerModel(listener: (model: PlayerScreenModel | null) => void): () => void
  /** Asks the main process to send the current models and Map image again. */
  ready(): void
}

export const IPC = {
  dispatch: 'dm:dispatch',
  importMap: 'dm:import-map',
  openProject: 'dm:open-project',
  saveProjectAs: 'dm:save-project-as',
  choosePlayerDisplay: 'dm:choose-player-display',
  showPlayerScreen: 'dm:show-player-screen',
  hidePlayerScreen: 'dm:hide-player-screen',
  identifyDisplays: 'dm:identify-displays',
  dmModel: 'model:dm',
  playerModel: 'model:player',
  status: 'app:status',
  mapImage: 'map:image',
  ready: 'app:ready',
} as const
