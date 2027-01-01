import type { UpdateCheck } from '../shared/api'

/** The part of electron-updater's `autoUpdater` this app uses, so tests can pass a fake. */
export interface Updater {
  autoDownload: boolean
  autoInstallOnAppQuit: boolean
  allowPrerelease: boolean
  checkForUpdates(): Promise<{ isUpdateAvailable: boolean; updateInfo: { version: string } } | null>
  quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean): void
  on(event: 'update-downloaded', listener: (info: { version: string }) => void): unknown
  on(event: 'error', listener: (error: Error) => void): unknown
}

/** Updates from GitHub Releases (#281): checked at start, downloaded in the background, installed on quit. */
export class Updates {
  /** The downloaded version waiting to install, or null. */
  readyVersion: string | null = null
  private updater: Promise<Updater> | null = null

  constructor(
    /** Loads electron-updater, which takes a moment: not before the first check, so the app starts without it (#513). */
    private readonly load: () => Promise<Updater>,
    private readonly onChange: () => void,
    private readonly log: (message: string, error: unknown) => void = console.error,
    private readonly currentVersion = '',
    /** False in `npm run dev`: there is nothing to update, and electron-updater only logs errors (#329). */
    private readonly packaged = true,
  ) {}

  /** The updater, loaded and set up by the first call, or by the next one when that failed. */
  private loaded(): Promise<Updater> {
    return (this.updater ??= this.loadAndSetUp().catch((error) => {
      this.updater = null
      throw error
    }))
  }

  private async loadAndSetUp(): Promise<Updater> {
    const updater = await this.load()
    // Never restarts by itself: the update waits for the DM to quit or pick Restart now.
    updater.autoDownload = true
    updater.autoInstallOnAppQuit = true
    updater.allowPrerelease = false
    updater.on('update-downloaded', ({ version }) => {
      this.readyVersion = version
      this.onChange()
    })
    // Offline or any other failure shows nothing; the next start tries again.
    updater.on('error', (error) => this.log('Update check failed', error))
    return updater
  }

  /** Checks once at start, unless the DM turned Check for updates off. */
  start(checkForUpdates: boolean) {
    if (checkForUpdates) void this.check()
  }

  /** What Check now shows; the check at start ignores it. A found version downloads in the background. */
  async check(): Promise<UpdateCheck> {
    if (!this.packaged) return { found: 'unavailable' }
    try {
      const result = await (await this.loaded()).checkForUpdates()
      // null: not a packaged build, so there is nothing to update.
      if (result?.isUpdateAvailable) return { found: 'downloading', version: result.updateInfo.version }
      return { found: 'none', version: this.currentVersion }
    } catch (error) {
      this.log('Update check failed', error)
      return { found: 'failed' }
    }
  }

  /** Restart now: quits, installs the downloaded update and opens the app again. */
  async restart() {
    if (this.readyVersion) (await this.loaded()).quitAndInstall(false, true)
  }
}
