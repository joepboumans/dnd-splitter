import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import type { DiagonalUnit, Resolution } from '../core/tableScale'

/** Writes via a temp file and rename, so a crash mid-save never leaves a half-written Project. */
export function writeFileAtomic(path: string, bytes: Uint8Array) {
  const temp = `${path}.saving`
  writeFileSync(temp, bytes)
  renameSync(temp, path)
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

// App-wide, not per Project: these describe the physical Player Display, like which monitor it is.
export interface Settings {
  lastProjectPath: string | null
  playerDisplayId: number | null
  /** The resolution the DM typed for the Player Display, or null to use the detected one. */
  resolutionOverride: Resolution | null
  /** The unit the DM types the Player Display's diagonal in. */
  diagonalUnit: DiagonalUnit
}

export function readSettings(path: string): Settings {
  const defaults: Settings = { lastProjectPath: null, playerDisplayId: null, resolutionOverride: null, diagonalUnit: 'in' }
  let saved: Partial<Settings>
  try {
    saved = JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return defaults
  }
  // Older settings files lack the newer fields; a hand-edited one may hold values that can't be used.
  return {
    ...defaults,
    ...saved,
    resolutionOverride: validResolution(saved.resolutionOverride) ? saved.resolutionOverride : null,
    diagonalUnit: saved.diagonalUnit === 'cm' ? 'cm' : 'in',
  }
}

function validResolution(r: unknown): r is Resolution {
  const positive = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v > 0
  return !!r && typeof r === 'object' && positive((r as Resolution).widthPx) && positive((r as Resolution).heightPx)
}

export function writeSettings(path: string, settings: Settings) {
  try {
    writeFileAtomic(path, new TextEncoder().encode(JSON.stringify(settings, null, 2)))
  } catch (error) {
    console.error('Could not save settings', error)
  }
}
