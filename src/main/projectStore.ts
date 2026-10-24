import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'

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

export interface Settings {
  lastProjectPath: string | null
  playerDisplayId: number | null
}

export function readSettings(path: string): Settings {
  const defaults: Settings = { lastProjectPath: null, playerDisplayId: null }
  try {
    return { ...defaults, ...JSON.parse(readFileSync(path, 'utf8')) }
  } catch {
    return defaults
  }
}

export function writeSettings(path: string, settings: Settings) {
  try {
    writeFileAtomic(path, new TextEncoder().encode(JSON.stringify(settings, null, 2)))
  } catch (error) {
    console.error('Could not save settings', error)
  }
}
