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
  return { updater: updater satisfies Updater, events }
}

describe('updates', () => {
  it('does nothing in a development run, which is not packaged', async () => {
    const { updater } = fakeUpdater()
    const updates = new Updates(updater, () => {}, console.error, '1.2.0', false)

    updates.start(true)

    expect(await updates.check()).toEqual({ found: 'none', version: '1.2.0' })
    expect(updater.checkForUpdates).not.toHaveBeenCalled()
  })

  it('does not check when the DM turned Check for updates off', () => {
    const { updater } = fakeUpdater()

    new Updates(updater, () => {}).start(false)

    expect(updater.checkForUpdates).not.toHaveBeenCalled()
  })

  it('shows no notice when the check fails, such as offline, and only logs it', async () => {
    const { updater, events } = fakeUpdater()
    updater.checkForUpdates.mockRejectedValue(new Error('net::ERR_INTERNET_DISCONNECTED'))
    const onChange = vi.fn()
    const log = vi.fn()
    const updates = new Updates(updater, onChange, log)

    await updates.check()
    events.emit('error', new Error('net::ERR_INTERNET_DISCONNECTED'))

    expect(updater.checkForUpdates).toHaveBeenCalled()
    expect(updates.readyVersion).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
    expect(log).toHaveBeenCalled()
  })

  it('tells the DM Screen once a newer version has downloaded', () => {
    const { updater, events } = fakeUpdater()
    const onChange = vi.fn()
    const updates = new Updates(updater, onChange)
    updates.start(true)

    events.emit('update-downloaded', { version: '1.0.2' })

    expect(updates.readyVersion).toBe('1.0.2')
    expect(onChange).toHaveBeenCalledOnce()
  })

  it('installs the downloaded update when the DM picks Restart now, and opens the app again', () => {
    const { updater, events } = fakeUpdater()
    const updates = new Updates(updater, () => {})
    events.emit('update-downloaded', { version: '1.0.2' })

    updates.restart()

    expect(updater.quitAndInstall).toHaveBeenCalledWith(false, true)
  })

  it('does nothing on Restart now when no update has downloaded', () => {
    const { updater } = fakeUpdater()

    new Updates(updater, () => {}).restart()

    expect(updater.quitAndInstall).not.toHaveBeenCalled()
  })

  it('downloads in the background, installs on quit and takes full releases only', () => {
    const { updater } = fakeUpdater()

    new Updates(updater, () => {})

    expect(updater).toMatchObject({ autoDownload: true, autoInstallOnAppQuit: true, allowPrerelease: false })
  })

  it('Check now tells the DM what it found: up to date, downloading a version, or that it could not check', async () => {
    const { updater } = fakeUpdater()
    const updates = new Updates(updater, () => {}, () => {}, '1.1.0')

    updater.checkForUpdates.mockResolvedValueOnce({ isUpdateAvailable: false, updateInfo: { version: '1.1.0' } } as never)
    expect(await updates.check()).toEqual({ found: 'none', version: '1.1.0' })

    updater.checkForUpdates.mockResolvedValueOnce({ isUpdateAvailable: true, updateInfo: { version: '1.1.1' } } as never)
    expect(await updates.check()).toEqual({ found: 'downloading', version: '1.1.1' })

    updater.checkForUpdates.mockRejectedValueOnce(new Error('offline'))
    expect(await updates.check()).toEqual({ found: 'failed' })
  })
})
