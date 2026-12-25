import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { movedFromDark, usableAppearance, type Appearance } from '../shared/theme'
import { DEFAULT_NOTES_PANE, usableNotesPane, type NotesPane } from '../shared/notesPane'
import { DEFAULT_PANEL_WIDTHS, usablePanelWidths, type PanelWidths } from '../shared/panelWidths'
import { usableResolution, type DiagonalUnit, type Resolution } from '../core/tableScale'

/** Writes via a temp file and rename, so a crash mid-save never leaves a half-written Project. */
export function writeFileAtomic(path: string, bytes: Uint8Array) {
  const temp = `${path}.saving`
  try {
    writeFileSync(temp, bytes)
    renameSync(temp, path)
  } catch (error) {
    rmSync(temp, { force: true })
    throw error
  }
}

export function readFileIfExists(path: string): Uint8Array | null {
  return existsSync(path) ? new Uint8Array(readFileSync(path)) : null
}

/** Debounced autosave: `schedule` after every change; `flush` writes anything pending right away. */
export class Autosaver {
  private timer: NodeJS.Timeout | null = null

  constructor(
    private readonly save: () => void,
    private readonly delayMs: number,
  ) {}

  get pending(): boolean {
    return this.timer !== null
  }

  schedule() {
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      this.timer = null
      this.save()
    }, this.delayMs)
  }

  flush() {
    if (!this.timer) return
    clearTimeout(this.timer)
    this.timer = null
    this.save()
  }

  cancel() {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }
}

// App-wide, not per Project: these describe the physical Table Display, like which monitor it is.
export interface Settings {
  lastProjectPath: string | null
  /** The Table Display the DM picked, or null for Windowed, under the old key the settings file keeps (#362). */
  playerDisplayId: number | null
  /** The resolution the DM typed for the Table Display, or null to use the detected one. */
  resolutionOverride: Resolution | null
  /** The unit the DM types the Table Display's diagonal in. */
  diagonalUnit: DiagonalUnit
  /** The Library folder (ADR-0011), or null before the first use sets up the sample Library. */
  libraryFolder: string | null
  /** How wide the DM dragged the right panel and the Library drawer (ADR-0014). */
  panelWidths: PanelWidths
  /** The DM View's Theme and the DM's own Themes (#177): this computer's, not the Project's. */
  appearance: Appearance
  /** True once Dark was moved to the Default Theme (#417); a file without it is from before that Theme. */
  movedToDefaultTheme: boolean
  /** False until the guided tour (#282) ends or is skipped; only a first start, with no settings file yet, has it false. */
  tourSeen: boolean
  /** Whether the app checks GitHub Releases for a newer version at start (#281). */
  checkForUpdates: boolean
  /** The Notes folder last picked (#272), which a new Project starts with; null before the first pick. */
  lastNotesFolder: string | null
  /** Whether the Notes drawer is docked or floating, and where it floats (#299). */
  notesPane: NotesPane
  /** Whether Effect Markers animate, on both screens (#285). */
  animations: boolean
}

export function readSettings(path: string): Settings {
  const defaults: Settings = { lastProjectPath: null, playerDisplayId: null, resolutionOverride: null, diagonalUnit: 'in', libraryFolder: null, panelWidths: DEFAULT_PANEL_WIDTHS, appearance: usableAppearance(undefined), movedToDefaultTheme: true, checkForUpdates: true, tourSeen: true, lastNotesFolder: null, notesPane: DEFAULT_NOTES_PANE, animations: true }
  let saved: Partial<Settings>
  try {
    saved = JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    // No settings file yet: this computer's first start, so the guided tour starts by itself.
    return { ...defaults, tourSeen: false }
  }
  const appearance = usableAppearance(saved.appearance)
  // Older settings files lack the newer fields; a hand-edited one may hold values that can't be used.
  return {
    ...defaults,
    ...saved,
    resolutionOverride: usableResolution(saved.resolutionOverride),
    diagonalUnit: saved.diagonalUnit === 'cm' ? 'cm' : 'in',
    libraryFolder: typeof saved.libraryFolder === 'string' && saved.libraryFolder ? saved.libraryFolder : null,
    panelWidths: usablePanelWidths(saved.panelWidths),
    appearance: saved.movedToDefaultTheme === true ? appearance : movedFromDark(appearance),
    movedToDefaultTheme: true,
    tourSeen: saved.tourSeen !== false,
    checkForUpdates: saved.checkForUpdates !== false,
    lastNotesFolder: typeof saved.lastNotesFolder === 'string' && saved.lastNotesFolder ? saved.lastNotesFolder : null,
    notesPane: usableNotesPane(saved.notesPane),
    animations: saved.animations !== false,
  }
}

export function writeSettings(path: string, settings: Settings) {
  try {
    writeFileAtomic(path, new TextEncoder().encode(JSON.stringify(settings, null, 2)))
  } catch (error) {
    console.error('Could not save settings', error)
  }
}
