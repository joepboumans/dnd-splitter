import { describe, expect, it } from 'vitest'
import type { AppStatus } from '../../../shared/api'
import { windowTitle } from './saveStatus'

const status = (s: Partial<AppStatus>) => ({ filePath: null, dirty: false, lastError: null, ...s }) as AppStatus

describe('the window title', () => {
  it("shows the Project's name and its save status", () => {
    expect(windowTitle('Forest ruins', status({}))).toBe('Forest ruins — All changes saved')
    expect(windowTitle('Forest ruins', status({ dirty: true }))).toBe('Forest ruins — Saving…')
  })

  it('shows a save error in place of the save status', () => {
    expect(windowTitle('Forest ruins', status({ dirty: true, lastError: 'Could not save: disk full' }))).toBe('Forest ruins — Could not save: disk full')
  })

  it('is the app name before a Project is open', () => {
    expect(windowTitle(null, status({}))).toBe('DnD Splitter')
    expect(windowTitle('Forest ruins', null)).toBe('DnD Splitter')
  })
})
