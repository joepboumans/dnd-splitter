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
  it('leaves the app running on a desktop with no tray', () => {
    const log = vi.fn()

    expect(openTray('icon.png', { showDmView: () => {}, quit: () => {} }, log)).toBeNull()

    expect(log).toHaveBeenCalledOnce()
  })
})
