import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import { Updates, type Updater } from './updates'

function fakeUpdater() {
  const events = new EventEmitter()
  const updater = {
    autoDownload: false,
    autoInstallOnAppQuit: false,
    allowPrerelease: true,
    checkForUpdates: vi.fn(async () => null),
    quitAndInstall: vi.fn(),
    on: (event: string, listener: Parameters<EventEmitter['on']>[1]) => events.on(event, listener),
  }
  /** What main gives `Updates`: electron-updater is loaded when it is first needed. */
  const load = vi.fn(async (): Promise<Updater> => updater)
  return { updater: updater satisfies Updater, events, load }
}

describe('updates', () => {
  it('does nothing in a development run, which is not packaged, and never loads the updater', async () => {
    const { load } = fakeUpdater()
    const updates = new Updates(load, () => {}, console.error, '1.2.0', false)

    updates.start(true)
    await updates.restart()

    expect(await updates.check()).toEqual({ found: 'unavailable' })
    expect(load).not.toHaveBeenCalled()
  })

  it('loads the updater only for the first check, and once (#513)', async () => {
    const { updater, load } = fakeUpdater()
    const updates = new Updates(load, () => {})
    expect(load).not.toHaveBeenCalled()

    updates.start(true)
    await updates.check()

    expect(load).toHaveBeenCalledOnce()
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(2)
  })

  it('does not check when the DM turned Check for updates off, until they pick Check now', async () => {
    const { updater, load } = fakeUpdater()
    const updates = new Updates(load, () => {})

    updates.start(false)
    expect(load).not.toHaveBeenCalled()

    await updates.check()
    expect(updater.checkForUpdates).toHaveBeenCalledOnce()
  })

  it('tells the DM it could not check when the updater cannot be loaded', async () => {
    const log = vi.fn()
    const updates = new Updates(async () => Promise.reject(new Error('Cannot find module')), () => {}, log)

    expect(await updates.check()).toEqual({ found: 'failed' })
    expect(log).toHaveBeenCalled()
  })

  it('loads the updater again at the next check when it could not be loaded', async () => {
    const { updater, load } = fakeUpdater()
    load.mockRejectedValueOnce(new Error('EMFILE: too many open files'))
    const updates = new Updates(load, () => {}, () => {}, '1.2.0')

    expect(await updates.check()).toEqual({ found: 'failed' })
    expect(await updates.check()).toEqual({ found: 'none', version: '1.2.0' })
    expect(updater.checkForUpdates).toHaveBeenCalledOnce()
  })

  it('shows no notice when the check fails, such as offline, and only logs it', async () => {
    const { updater, events, load } = fakeUpdater()
    updater.checkForUpdates.mockRejectedValue(new Error('net::ERR_INTERNET_DISCONNECTED'))
    const onChange = vi.fn()
    const log = vi.fn()
    const updates = new Updates(load, onChange, log)

    await updates.check()
    events.emit('error', new Error('net::ERR_INTERNET_DISCONNECTED'))

    expect(updater.checkForUpdates).toHaveBeenCalled()
    expect(updates.readyVersion).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
    expect(log).toHaveBeenCalled()
  })

  it('tells the DM View once a newer version has downloaded', async () => {
    const { events, load } = fakeUpdater()
    const onChange = vi.fn()
    const updates = new Updates(load, onChange)
    await updates.check()

    events.emit('update-downloaded', { version: '1.0.2' })

    expect(updates.readyVersion).toBe('1.0.2')
    expect(onChange).toHaveBeenCalledOnce()
  })

  it('installs the downloaded update when the DM picks Restart now, and opens the app again', async () => {
    const { updater, events, load } = fakeUpdater()
    const updates = new Updates(load, () => {})
    await updates.check()
    events.emit('update-downloaded', { version: '1.0.2' })

    await updates.restart()

    expect(updater.quitAndInstall).toHaveBeenCalledWith(false, true)
  })

  it('does nothing on Restart now when no update has downloaded', async () => {
    const { updater, load } = fakeUpdater()
    const updates = new Updates(load, () => {})
    await updates.check()

    await updates.restart()

    expect(updater.quitAndInstall).not.toHaveBeenCalled()
  })

  it('downloads in the background, installs on quit and takes full releases only', async () => {
    const { updater, load } = fakeUpdater()

    await new Updates(load, () => {}).check()

    expect(updater).toMatchObject({ autoDownload: true, autoInstallOnAppQuit: true, allowPrerelease: false })
  })

  it('Check now tells the DM what it found: up to date, downloading a version, or that it could not check', async () => {
    const { updater, load } = fakeUpdater()
    const updates = new Updates(load, () => {}, () => {}, '1.1.0')

    updater.checkForUpdates.mockResolvedValueOnce({ isUpdateAvailable: false, updateInfo: { version: '1.1.0' } } as never)
    expect(await updates.check()).toEqual({ found: 'none', version: '1.1.0' })

    updater.checkForUpdates.mockResolvedValueOnce({ isUpdateAvailable: true, updateInfo: { version: '1.1.1' } } as never)
    expect(await updates.check()).toEqual({ found: 'downloading', version: '1.1.1' })

    updater.checkForUpdates.mockRejectedValueOnce(new Error('offline'))
    expect(await updates.check()).toEqual({ found: 'failed' })
  })
})
