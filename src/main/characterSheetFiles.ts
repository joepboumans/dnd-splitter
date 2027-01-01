// A Character Sheet's PDF on disk (#277): importing it, and seeing whether it changed since. The path of an earlier
// import is kept in the Project, which may be someone else's, so it is checked before anything touches it.
import { readFile, stat } from 'node:fs/promises'
import { basename, extname, isAbsolute } from 'node:path'
import type { CharacterSheet, SheetChange, SpellTexts } from '../core/characterSheet'

/** Far above any real sheet (about 20 MB); a larger file would only freeze the app. */
const MAX_PDF_BYTES = 200 * 1024 * 1024

type Look = (path: string) => Promise<{ isFile(): boolean; mtimeMs: number }>

/** A sheet for the Project to keep, and beside it what it does not keep. */
export interface ImportedSheet {
  sheet: CharacterSheet
  spellTexts: SpellTexts
}

/** Reads the sheet in the PDF at `path`, one the DM picked or `storedPdfPath` allowed; throws with a message for the DM. */
export async function importSheetFile(path: string): Promise<ImportedSheet> {
  const failed = (why: string, cause: unknown) => new Error(`Could not import ${basename(path)}. ${why}`, { cause })
  let bytes: Uint8Array
  let importedAt: number
  try {
    const file = await stat(path)
    if (!file.isFile() || file.size > MAX_PDF_BYTES) throw new Error('Not a file of a usable size')
    // Taken before reading, so a change made meanwhile still counts as one. A file from a computer whose clock runs
    // ahead would otherwise count as changed forever.
    importedAt = Math.max(Date.now(), Math.ceil(file.mtimeMs))
    bytes = new Uint8Array(await readFile(path))
  } catch (cause) {
    throw failed('The file could not be opened.', cause)
  }
  // Loaded at the first import: with its PDF reader it would hold up every start of the app (#513).
  const { CharacterSheetError, readCharacterSheet } = await import('./characterSheetReader')
  try {
    const { spellTexts, ...reading } = await readCharacterSheet(bytes)
    return { sheet: { ...reading, pdfPath: path, importedAt }, spellTexts }
  } catch (cause) {
    throw failed(cause instanceof CharacterSheetError ? cause.message : 'The sheet could not be read.', cause)
  }
}

/** Whether the PDF was modified after the import. One that is gone is no news: the Project keeps its own copy. */
export async function sheetChanged(sheet: Pick<CharacterSheet, 'pdfPath' | 'importedAt'>, look: Look = stat): Promise<SheetChange> {
  if (!isFollowed(sheet.pdfPath)) return 'not-followed'
  const file = await storedPdf(sheet.pdfPath, look)
  return file && file.mtimeMs > sheet.importedAt ? 'changed' : 'no-change-seen'
}

/** Where to import the sheet from again, or null when its PDF has moved or its path is not one to follow. */
export async function storedPdfPath(sheet: Pick<CharacterSheet, 'pdfPath'>, look: Look = stat): Promise<string | null> {
  return (await storedPdf(sheet.pdfPath, look)) ? sheet.pdfPath : null
}

/**
 * Whether main looks at a path a Project names. One on another computer (`\\server\share`, or `//server/share`) is not
 * followed: on Windows only looking there sends that computer the DM's login. The DM can still pick such a file.
 */
function isFollowed(path: string): boolean {
  return isAbsolute(path) && !/^[\\/]{2}/.test(path) && extname(path).toLowerCase() === '.pdf'
}

/** The PDF a Project names, if it is there and followed. */
async function storedPdf(path: string, look: Look) {
  if (!isFollowed(path)) return null
  try {
    const file = await look(path)
    return file.isFile() ? file : null
  } catch {
    return null
  }
}
