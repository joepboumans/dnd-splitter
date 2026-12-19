/** The part of electron-updater's `autoUpdater` this app uses, so tests can pass a fake. */
export interface Updater {
  autoDownload: boolean
  autoInstallOnAppQuit: boolean
  allowPrerelease: boolean
  checkForUpdates(): Promise<unknown>
  quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean): void
  on(event: 'update-downloaded', listener: (info: { version: string }) => void): unknown
  on(event: 'error', listener: (error: Error) => void): unknown
}

/** Updates from GitHub Releases (#281): checked at start, downloaded in the background, installed on quit. */
export class Updates {
  /** The downloaded version waiting to install, or null. */
  readyVersion: string | null = null

  constructor(
    private readonly updater: Updater,
    onChange: () => void,
    private readonly log: (message: string, error: unknown) => void = console.error,
  ) {
    // Never restarts by itself: the update waits for the DM to quit or pick Restart now.
    updater.autoDownload = true
    updater.autoInstallOnAppQuit = true
    updater.allowPrerelease = false
    updater.on('update-downloaded', ({ version }) => {
      this.readyVersion = version
      onChange()
    })
    // Offline or any other failure shows nothing; the next start tries again.
    updater.on('error', (error) => log('Update check failed', error))
  }

  /** Checks once at start, unless the DM turned Check for updates off. */
  start(checkForUpdates: boolean) {
    if (checkForUpdates) void this.check()
  }

  async check() {
    try {
      await this.updater.checkForUpdates()
    } catch (error) {
      this.log('Update check failed', error)
    }
  }

  /** Restart now: quits, installs the downloaded update and opens the app again. */
  restart() {
    if (this.readyVersion) this.updater.quitAndInstall(false, true)
  }
}
