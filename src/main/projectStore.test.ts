import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DARK } from '../shared/theme'
import { readSettings, writeSettings } from './projectStore'

describe('app settings', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dnd-splitter-settings-'))
  const path = join(dir, 'settings.json')
  afterEach(() => rmSync(path, { force: true }))

  it('has the guided tour still to take only on first start, when there is no settings file yet', () => {
    expect(readSettings(path).tourSeen).toBe(false)
    writeSettings(path, { ...readSettings(path), tourSeen: true })
    expect(readSettings(path).tourSeen).toBe(true)
  })

  it('defaults to no resolution override and inches when the settings predate them', () => {
    writeFileSync(path, JSON.stringify({ lastProjectPath: '/a.dndsplit', playerDisplayId: 7 }))

    expect(readSettings(path)).toEqual({ lastProjectPath: '/a.dndsplit', playerDisplayId: 7, resolutionOverride: null, diagonalUnit: 'in', libraryFolder: null, panelWidths: { rightPanel: 330, libraryDrawer: 380, combatColumn: 340 }, appearance: { themeName: 'Default', custom: [] }, movedToDefaultTheme: true, checkForUpdates: true, tourSeen: true, lastNotesFolder: null, animations: true })
  })

  it('keeps the resolution override and diagonal unit across a restart', () => {
    writeSettings(path, { lastProjectPath: null, playerDisplayId: null, resolutionOverride: { widthPx: 3840, heightPx: 2160 }, diagonalUnit: 'cm', libraryFolder: '/lib', panelWidths: { rightPanel: 330, libraryDrawer: 380, combatColumn: 340 }, appearance: { themeName: 'Default', custom: [] }, movedToDefaultTheme: true, checkForUpdates: true, tourSeen: true, lastNotesFolder: null, animations: true })

    expect(readSettings(path)).toMatchObject({ resolutionOverride: { widthPx: 3840, heightPx: 2160 }, diagonalUnit: 'cm', libraryFolder: '/lib' })
  })

  it('ignores a resolution override or unit it cannot use', () => {
    writeFileSync(path, JSON.stringify({ resolutionOverride: { widthPx: -5, heightPx: 'x' }, diagonalUnit: 'furlongs' }))

    expect(readSettings(path)).toMatchObject({ resolutionOverride: null, diagonalUnit: 'in' })
  })

  it('remembers the panel widths across a restart', () => {
    writeSettings(path, { ...readSettings(path), panelWidths: { rightPanel: 520, libraryDrawer: 300, combatColumn: 600 } })

    expect(readSettings(path).panelWidths).toEqual({ rightPanel: 520, libraryDrawer: 300, combatColumn: 600 })
  })

  it('loads the settings of a version that had the Notes drawer, leaving its width out', () => {
    writeFileSync(path, JSON.stringify({ panelWidths: { rightPanel: 520, libraryDrawer: 300, notesDrawer: 900, combatColumn: 600 }, notesPane: { floating: true, float: { x: 10, y: 20, w: 500, h: 400 } }, diagonalUnit: 'cm' }))

    expect(readSettings(path)).toMatchObject({ diagonalUnit: 'cm', panelWidths: { rightPanel: 520, libraryDrawer: 300, combatColumn: 600 } })
    expect(readSettings(path).panelWidths).not.toHaveProperty('notesDrawer')
  })

  it('brings a saved panel width it cannot use back within 280 to 700 px, or to the default', () => {
    writeFileSync(path, JSON.stringify({ panelWidths: { rightPanel: 5000, libraryDrawer: 'wide' } }))

    expect(readSettings(path).panelWidths).toEqual({ rightPanel: 700, libraryDrawer: 380, combatColumn: 340 })
  })

  it('keeps the chosen Theme and the custom Themes across a restart', () => {
    const mine = { name: 'Mine', mode: 'light' as const, colours: { ...DARK.colours, bg: '#ffffff' } }
    writeSettings(path, { ...readSettings(path), appearance: { themeName: 'Mine', custom: [mine] } })

    expect(readSettings(path).appearance).toEqual({ themeName: 'Mine', custom: [mine] })
  })

  it('opens a settings file on Dark from before the Default Theme in Default, once: Dark picked after that stays (#417)', () => {
    writeFileSync(path, JSON.stringify({ tourSeen: true, appearance: { themeName: 'Dark', custom: [] } }))
    expect(readSettings(path).appearance.themeName).toBe('Default')

    // Still Default when nothing was saved in between.
    const settings = readSettings(path)
    expect(settings.appearance.themeName).toBe('Default')
    writeSettings(path, { ...settings, appearance: { themeName: 'Dark', custom: [] } })
    expect(readSettings(path).appearance.themeName).toBe('Dark')
  })

  it('lets Dark picked on a first start stay (#417)', () => {
    writeSettings(path, { ...readSettings(path), appearance: { themeName: 'Dark', custom: [] } })
    expect(readSettings(path).appearance.themeName).toBe('Dark')
  })

  it('keeps Check for updates off once the DM turned it off, and on for anything else', () => {
    writeSettings(path, { ...readSettings(path), checkForUpdates: false })
    expect(readSettings(path).checkForUpdates).toBe(false)

    writeFileSync(path, JSON.stringify({ checkForUpdates: 'no' }))
    expect(readSettings(path).checkForUpdates).toBe(true)
  })

  it('keeps Animations off once the DM turned them off, and on for anything else', () => {
    writeSettings(path, { ...readSettings(path), animations: false })
    expect(readSettings(path).animations).toBe(false)

    writeFileSync(path, JSON.stringify({ animations: 'no' }))
    expect(readSettings(path).animations).toBe(true)
  })
})
