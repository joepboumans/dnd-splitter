import { expect, test } from '@playwright/test'
import { browserWindowShowing, withApp } from './electronApp'

test('the DM Screen opens maximized, with a sensible size to un-maximize to', () =>
  withApp(async (app) => {
    const dmWindow = await browserWindowShowing(app, 'dm.html')
    // The window manager maximizes asynchronously.
    await expect.poll(() => dmWindow.evaluate((w) => w?.isMaximized() ?? false)).toBe(true)
    const normal = await dmWindow.evaluate((w) => w && { width: w.getNormalBounds().width, height: w.getNormalBounds().height })
    expect(normal).toEqual({ width: 1400, height: 900 })
  }))
