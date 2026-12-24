import { open, readdir, type FileHandle } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { databaseId, pageId } from './names'
import { fileHash } from './stamp'
import { listZip, storedZip, unpack, type ZipEntry, type ZipSource } from './zipFile'

/** A page or database table of a Notion export. */
export interface ExportEntry {
  /** As Notion wrote it: with `/`, ids still in the names. */
  path: string
  bytes: Uint8Array
}

/** An image or other file of a Notion export: only on disk, as it can be GBs. */
export interface ExportFile {
  /** As Notion wrote it. */
  path: string
  /** The temporary file it is in. */
  file: string
  size: number
  /** Its `fileHash`: with its size, what tells two files' contents apart. */
  hash: string
}

/** The folder Notion puts a whole export in. Its uuid has dashes; it is not a page. */
const EXPORT_ROOT = /^Export-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\//i
const PART = /^(Export-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}-Part-)(\d+)\.zip$/i

/**
 * Step 1: the files of a "Markdown & CSV" export, from the zip the DM downloaded. That zip holds one zip per part
 * (`Export-<uuid>-Part-N.zip`), read as one; a part on its own is read too, with the other parts beside it. Pages and
 * tables come in memory; other files, which can be GBs, are unpacked into `work`, an existing folder the caller removes
 * once it is done with the entries.
 * Every file is checked before this returns, so a damaged zip never gets as far as writing Notes. Throws, for the DM to
 * read, when it can't be read. `onRead` gets how far it is, from 0 to 1.
 */
export async function readExport(
  zipPath: string,
  work: string,
  onRead: (fraction: number) => void = () => {},
): Promise<(ExportEntry | ExportFile)[]> {
  const files: FileHandle[] = []
  let made = 0
  let done = 0
  let total = 0
  const read = (bytes: number) => onRead(Math.min(1, (done += bytes) / total))

  const openZip = async (path: string): Promise<ZipSource> => {
    const file = await open(path)
    files.push(file)
    return { file, start: 0, size: (await file.stat()).size }
  }
  /** Unpacks an entry into a file of its own in `work`. Its name is ours: the zip's could lead anywhere. */
  const toDisk = async (zip: ZipSource, entry: ZipEntry): Promise<string> => {
    const path = join(work, String(made++))
    const file = await open(path, 'wx')
    try {
      for await (const piece of unpack(zip, entry, read)) await file.writeFile(piece)
    } finally {
      await file.close()
    }
    return path
  }

  try {
    const zips: { zip: ZipSource; entries: ZipEntry[] }[] = []
    const packed: { zip: ZipSource; entry: ZipEntry }[] = []
    const paths = await withOtherParts(zipPath)
    refuseMissingPart(paths.map((path) => basename(path)))
    for (const path of paths) {
      const zip = await openZip(path)
      const entries = await listZip(zip)
      // Only at the outer zip's top: a zip further down is a file on a page.
      const parts = entries.filter((e) => /^[^/]+\.zip$/i.test(e.path))
      refuseMissingPart(parts.map((e) => e.path))
      if (!parts.length) zips.push({ zip, entries })
      for (const entry of parts) {
        if (entry.compression) packed.push({ zip, entry })
        else {
          const part = await storedZip(zip, entry)
          zips.push({ zip: part, entries: await listZip(part) })
        }
      }
    }
    // A compressed part is read twice: to unpack it, then for its files.
    total = zips.reduce((sum, { zip }) => sum + zip.size, 0) + packed.reduce((sum, { entry }) => sum + entry.packed + entry.size, 0)
    for (const { zip, entry } of packed) {
      const part = await openZip(await toDisk(zip, entry))
      zips.push({ zip: part, entries: await listZip(part) })
    }

    const all = zips
      .flatMap(({ zip, entries }) => entries.map((entry) => ({ zip, entry, path: entry.path.replace(EXPORT_ROOT, '') })))
      .filter((f) => f.path !== 'index.html')
    if (!all.some((f) => pageId(f.path))) {
      // An HTML export can hold its databases' tables too.
      if (all.some((f) => f.path.endsWith('.html'))) throw new Error('This is an HTML export. In Notion, export again with “Markdown & CSV” as the format; nothing was imported.')
      if (!all.some((f) => databaseId(f.path))) throw new Error('This is not a Notion “Markdown & CSV” export, so nothing was imported.')
    }

    const entries: (ExportEntry | ExportFile)[] = []
    for (const { zip, entry, path } of all) {
      if (pageId(path) || databaseId(path)) {
        const pieces: Uint8Array[] = []
        for await (const piece of unpack(zip, entry, read)) pieces.push(piece)
        entries.push({ path, bytes: Buffer.concat(pieces) })
      } else {
        const file = await toDisk(zip, entry)
        entries.push({ path, file, size: entry.size, hash: await fileHash(file) })
      }
    }
    onRead(1)
    return entries
  } finally {
    for (const file of files) await file.close()
  }
}

/**
 * Throws, for the DM to read, when the parts of an export among `names` don't count up from 1: its links would become
 * plain text, and importing again would list its Notes as gone. Nothing in an export says how many parts it has, so a
 * missing last part can't be noticed.
 */
function refuseMissingPart(names: string[]) {
  const exports = new Map<string, number[]>()
  for (const [, name, number] of names.map((n) => PART.exec(n) ?? [])) if (name) exports.set(name, [...(exports.get(name) ?? []), Number(number)])
  for (const numbers of exports.values()) {
    const gap = [...new Set(numbers)].sort((a, b) => a - b).findIndex((number, i) => number !== i + 1)
    if (gap >= 0) throw new Error(`Part ${gap + 1} of this export is missing. Put every part in one folder, or download the export from Notion again; nothing was imported.`)
  }
}

/** The picked zip, or, when it is one part of an export, every part in its folder: a browser may have unpacked the outer zip. */
async function withOtherParts(zipPath: string): Promise<string[]> {
  const prefix = PART.exec(basename(zipPath))?.[1]
  if (!prefix) return [zipPath]
  const folder = dirname(zipPath)
  return (await readdir(folder)).filter((name) => PART.exec(name)?.[1] === prefix).map((name) => join(folder, name))
}
