// PROTOTYPE (#265) screenshots, throwaway.
import { test } from '@playwright/test'
import { withApp } from './electronApp'

test('first-start prototype screenshots', () =>
  withApp(async (_app, dm) => {
    await dm.setViewportSize({ width: 1600, height: 900 }).catch(() => {})
    const next = () => dm.getByRole('button', { name: 'Next variant' }).click()
    await dm.evaluate(() => localStorage.setItem('proto-first-start', 'A'))
    await dm.reload()
    await dm.getByText('Welcome to DnD Splitter').waitFor()
    await dm.screenshot({ path: '/tmp/claude-1000/s/584640111120/scratchpad/shots/A-welcome.png' })
    await next()
    await dm.waitForTimeout(400)
    await dm.screenshot({ path: '/tmp/claude-1000/s/584640111120/scratchpad/shots/B-tour-1.png' })
    for (let i = 0; i < 2; i++) await dm.getByRole('button', { name: 'Next', exact: true }).click()
    await dm.waitForTimeout(400)
    await dm.screenshot({ path: '/tmp/claude-1000/s/584640111120/scratchpad/shots/B-tour-3.png' })
    await next()
    await dm.waitForTimeout(300)
    await dm.screenshot({ path: '/tmp/claude-1000/s/584640111120/scratchpad/shots/C-checklist-empty.png' })
    await dm.getByRole('button', { name: 'Load the sample Map' }).click()
    await dm.waitForTimeout(2500)
    await dm.screenshot({ path: '/tmp/claude-1000/s/584640111120/scratchpad/shots/C-checklist-sample.png' })
  }))
