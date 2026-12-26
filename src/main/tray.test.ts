import type { NativeImage } from 'electron'
import { describe, expect, it, vi } from 'vitest'
import { openTray } from './tray'

vi.mock('electron', () => ({
  Menu: { buildFromTemplate: () => ({ items: [] }) },
  Tray: class {
    constructor() {
      throw new Error('no tray here')
    }
  },
}))

describe('the tray icon', () => {
  it.each([
    ['on a desktop with no tray', () => ({}) as NativeImage],
    [
      'when its picture cannot be loaded',
      () => {
        throw new Error('no picture')
      },
    ],
  ])('leaves the app running %s', (_when, loadIcon) => {
    const log = vi.fn()

    expect(openTray(loadIcon, { showDmView: () => {}, quit: () => {} }, log)).toBeNull()

    expect(log).toHaveBeenCalledOnce()
  })
})
