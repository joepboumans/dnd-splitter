import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { importSheetFile, sheetChanged, storedPdfPath } from './characterSheetFiles'
import { characterSheetPdf, WARLOCK_2014 } from './characterSheetFixtures'

let folder: string
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'character-sheet-'))
})
afterEach(() => rmSync(folder, { recursive: true, force: true }))

async function sheetFile(name = 'brannor.pdf') {
  const path = join(folder, name)
  writeFileSync(path, await characterSheetPdf())
  return path
}

describe('importSheetFile', () => {
  it('reads the sheet, and keeps where it came from and when', async () => {
    const path = await sheetFile()
    const before = Date.now()
    const { sheet } = await importSheetFile(path)
    expect(sheet.data.header).toMatchObject({ name: 'Brannor Vale', ac: 18 })
    expect(sheet).toMatchObject({ pdfPath: path, sheetVersion: '13.2.3+241220', unreadFields: [] })
    expect(sheet.importedAt).toBeGreaterThanOrEqual(before)
  })

  it('hands over the full rules text of the spells beside the sheet, not in it', async () => {
    const path = join(folder, 'maelis.pdf')
    writeFileSync(path, await characterSheetPdf(WARLOCK_2014))
    const { sheet, spellTexts } = await importSheetFile(path)
    expect(spellTexts.get('cinder lance')).toContain('You hurl a lance of glowing cinders')
    expect(Object.keys(sheet).sort()).toEqual(['data', 'importedAt', 'pdfPath', 'sheetVersion', 'unreadFields'])
    expect(JSON.stringify(sheet)).not.toContain('You hurl a lance')
  })

  it('says which file is no sheet, and why', async () => {
    const path = join(folder, 'shopping.pdf')
    writeFileSync(path, 'eggs')
    await expect(importSheetFile(path)).rejects.toThrow(/^Could not import shopping\.pdf\. This file could not be read\. It is not a PDF/)
  })

  it('says a file that is gone or is a folder could not be opened, without the system’s own words', async () => {
    mkdirSync(join(folder, 'folder.pdf'))
    for (const name of ['gone.pdf', 'folder.pdf']) {
      await expect(importSheetFile(join(folder, name))).rejects.toThrow(`Could not import ${name}. The file could not be opened.`)
    }
  })
})

describe('sheetChanged', () => {
  it('tells a PDF modified after the import from one that was not', async () => {
    const path = await sheetFile()
    const { sheet } = await importSheetFile(path)
    expect(await sheetChanged(sheet)).toBe('no-change-seen')
    const later = sheet.importedAt / 1000 + 60
    utimesSync(path, later, later)
    expect(await sheetChanged(sheet)).toBe('changed')
  })

  it('settles after a Re-import, even when the file’s clock runs ahead', async () => {
    const path = await sheetFile()
    const ahead = Date.now() / 1000 + 3600
    utimesSync(path, ahead, ahead)
    expect(await sheetChanged((await importSheetFile(path)).sheet)).toBe('no-change-seen')
  })

  it('says nothing of a PDF that is gone', async () => {
    const path = await sheetFile()
    const { sheet } = await importSheetFile(path)
    rmSync(path)
    expect(await sheetChanged(sheet)).toBe('no-change-seen')
  })
})

describe('storedPdfPath', () => {
  const at = (pdfPath: string) => storedPdfPath({ pdfPath })

  it('is the PDF, when it is there', async () => {
    const path = await sheetFile()
    expect(await at(path)).toBe(path)
  })

  it('is null for a PDF that has moved, a folder and a path that is none', async () => {
    mkdirSync(join(folder, 'folder.pdf'))
    for (const path of [join(folder, 'gone.pdf'), join(folder, 'folder.pdf'), '', 'brannor.pdf', '../brannor.pdf']) expect(await at(path)).toBeNull()
  })

  it('never touches a file that is no PDF, as someone else’s Project may name any', async () => {
    const path = join(folder, 'settings.json')
    writeFileSync(path, '{}')
    expect(await at(path)).toBeNull()
  })

  // Only looking at a file on another computer sends that computer the DM's Windows login.
  it.each(['\\\\evil.example\\share\\sheet.pdf', '//evil.example/share/sheet.pdf', '\\\\?\\UNC\\evil.example\\share\\sheet.pdf', '\\\\.\\pipe\\sheet.pdf', '/\\evil.example\\share\\sheet.pdf'])(
    'never reaches out to %s, and says it cannot check that PDF',
    async (path) => {
      let looked = false
      const look = async () => {
        looked = true
        return { isFile: () => true, mtimeMs: 0 }
      }
      expect(await storedPdfPath({ pdfPath: path }, look)).toBeNull()
      expect(await sheetChanged({ pdfPath: path, importedAt: -1 }, look)).toBe('not-followed')
      expect(looked).toBe(false)
    },
  )
})
