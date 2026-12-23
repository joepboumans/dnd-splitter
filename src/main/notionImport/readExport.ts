import { unzipSync } from 'fflate'
import { databaseId, pageId } from './names'

/** A file of a Notion export: its path as Notion wrote it (with `/`, ids still in the names), and its bytes. */
export interface ExportEntry {
  path: string
  bytes: Uint8Array
}

/** The folder Notion puts a whole export in. Its uuid has dashes; it is not a page. */
const EXPORT_ROOT = /^Export-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\//i

/**
 * Step 1: the files of a "Markdown & CSV" export, from the zip the DM downloaded. That zip holds one zip per part
 * (`Export-<uuid>-Part-N.zip`), read as one; a part on its own is read too. Throws, for the DM to read, when it is
 * something else.
 */
export function readExport(zip: Uint8Array): ExportEntry[] {
  const outer = unzip(zip)
  // Only at the outer zip's top: a zip further down is a file on a page.
  const parts = outer.filter((e) => /^[^/]+\.zip$/i.test(e.path))
  const entries = (parts.length ? parts.flatMap((part) => unzip(part.bytes)) : outer)
    .map((e) => ({ ...e, path: e.path.replace(EXPORT_ROOT, '') }))
    .filter((e) => e.path !== 'index.html')
  if (!entries.some((e) => pageId(e.path))) {
    // An HTML export has its databases' tables too.
    if (entries.some((e) => e.path.endsWith('.html'))) throw new Error('This is an HTML export. In Notion, export again with “Markdown & CSV” as the format; nothing was imported.')
    if (!entries.some((e) => databaseId(e.path))) throw new Error('This is not a Notion “Markdown & CSV” export, so nothing was imported.')
  }
  return entries
}

/** A zip's files, without folders and what a Mac adds when it zips. */
function unzip(zip: Uint8Array): ExportEntry[] {
  try {
    const files = unzipSync(zip, { filter: (file) => !/[\\/]$/.test(file.name) && !file.name.startsWith('__MACOSX/') })
    return Object.entries(files).map(([path, bytes]) => ({ path: path.replaceAll('\\', '/'), bytes }))
  } catch (error) {
    throw new Error('This file is not a zip, or it is damaged, so nothing was imported.', { cause: error })
  }
}
