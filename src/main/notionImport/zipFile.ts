import type { FileHandle } from 'node:fs/promises'
import { crc32 } from 'node:zlib'
import { strFromU8, Unzip, UnzipInflate } from 'fflate'

/**
 * Reads a zip from disk a piece at a time, so its size doesn't matter (#372). fflate's streaming `Unzip` unpacks, but
 * finding the files is up to us, from the list at the zip's end:
 * - `Unzip` reads front to back. For a zip that was itself written as a stream, which states a file's size only after
 *   the file, it looks for the next file's magic number, and takes one inside a zip in the zip (a Notion export) for it.
 * - `Unzip` never notices that a zip is cut off, or a file damaged.
 * - Zip64 (over 4 GB or 65,535 files): `Unzip` reads a file's Zip64 sizes; the list's Zip64 fields are read here.
 */

/** A zip in an open file: the whole file, or the part of it from `start` that holds a zip stored in a zip. */
export interface ZipSource {
  file: FileHandle
  start: number
  size: number
}

/** A file in a zip, as the zip's list has it. */
export interface ZipEntry {
  path: string
  /** 0: stored as it is. 8: deflated. */
  compression: number
  /** Its size in the zip, and unpacked. */
  packed: number
  size: number
  crc: number
  /** Where its header starts in the zip. */
  at: number
}

const CHUNK = 256 * 1024
const MAX_32 = 0xffffffff
/** The zip's closing record, without its comment, which can be up to 65,535 bytes. */
const END_SIZE = 22

const damaged = (cause?: unknown) => new Error('This zip is damaged or cut off. Download it from Notion again; nothing was imported.', { cause })

const u64 = (view: DataView, at: number) => Number(view.getBigUint64(at, true))
const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)

async function bytesAt({ file, start, size }: ZipSource, at: number, length: number): Promise<Uint8Array> {
  if (at < 0 || length < 0 || at + length > size) throw damaged()
  const bytes = new Uint8Array(length)
  for (let got = 0; got < length; ) {
    const { bytesRead } = await file.read(bytes, got, length - got, start + at + got)
    if (!bytesRead) throw damaged()
    got += bytesRead
  }
  return bytes
}

/** The files in a zip, without folders and what a Mac adds when it zips. Throws, for the DM to read, when it is no whole zip. */
export async function listZip(source: ZipSource): Promise<ZipEntry[]> {
  const { count, at, size } = await findList(source)
  const bytes = await bytesAt(source, at, size)
  const entries: ZipEntry[] = []
  try {
    const view = viewOf(bytes)
    let p = 0
    for (let n = 0; n < count; n++) {
      if (view.getUint32(p, true) !== 0x02014b50) throw damaged()
      const name = p + 46
      const extra = name + view.getUint16(p + 28, true)
      const next = extra + view.getUint16(p + 30, true)
      const utf8 = view.getUint16(p + 8, true) & 0x800
      const entry: ZipEntry = {
        path: strFromU8(bytes.subarray(name, extra), !utf8).replaceAll('\\', '/'),
        compression: view.getUint16(p + 10, true),
        crc: view.getUint32(p + 16, true),
        packed: view.getUint32(p + 20, true),
        size: view.getUint32(p + 24, true),
        at: view.getUint32(p + 42, true),
      }
      readZip64Field(entry, view, extra, next)
      if (!entry.path.endsWith('/') && !entry.path.startsWith('__MACOSX/')) entries.push(entry)
      p = next + view.getUint16(p + 32, true)
    }
    if (p !== size) throw damaged()
  } catch (error) {
    throw damaged(error)
  }
  return entries
}

/** Where the zip's list of files is. */
async function findList(source: ZipSource): Promise<{ count: number; at: number; size: number }> {
  const tailSize = Math.min(source.size, END_SIZE + 0xffff)
  const tail = viewOf(await bytesAt(source, source.size - tailSize, tailSize))
  let end = tailSize - END_SIZE
  while (end >= 0 && !(tail.getUint32(end, true) === 0x06054b50 && end + END_SIZE + tail.getUint16(end + 20, true) === tailSize)) end--
  if (end < 0) {
    const zip = source.size >= 4 && viewOf(await bytesAt(source, 0, 4)).getUint32(0, true) === 0x04034b50
    throw zip ? damaged() : new Error('This file is not a zip, or it is damaged, so nothing was imported.')
  }
  let listEnd = source.size - tailSize + end
  let list = { count: tail.getUint16(end + 10, true), size: tail.getUint32(end + 12, true), at: tail.getUint32(end + 16, true) }
  const locator = listEnd >= 20 ? viewOf(await bytesAt(source, listEnd - 20, 20)) : null
  if (locator?.getUint32(0, true) === 0x07064b50) {
    listEnd = u64(locator, 8)
    const record = viewOf(await bytesAt(source, listEnd, 56))
    if (record.getUint32(0, true) !== 0x06064b50) throw damaged()
    list = { count: u64(record, 32), size: u64(record, 40), at: u64(record, 48) }
  }
  // Also catches a download cut off right after a zip inside it, whose own list then stands at the end.
  if (list.at + list.size !== listEnd) throw damaged()
  return list
}

/** Fills in the numbers of `entry` that don't fit in 32 bits, from its Zip64 field: only those, in this order. */
function readZip64Field(entry: ZipEntry, view: DataView, from: number, to: number) {
  for (let p = from; p + 4 <= to; p += 4 + view.getUint16(p + 2, true)) {
    if (view.getUint16(p, true) !== 1) continue
    let value = p + 4
    for (const key of ['size', 'packed', 'at'] as const) {
      if (entry[key] !== MAX_32) continue
      entry[key] = u64(view, value)
      value += 8
    }
    return
  }
}

/** Where an entry's own bytes start in the zip, after its header. */
async function dataStart(source: ZipSource, entry: ZipEntry): Promise<number> {
  const header = viewOf(await bytesAt(source, entry.at, 30))
  if (header.getUint32(0, true) !== 0x04034b50) throw damaged()
  return entry.at + 30 + header.getUint16(26, true) + header.getUint16(28, true)
}

/** The zip a stored entry holds, read where it is. */
export async function storedZip(source: ZipSource, entry: ZipEntry): Promise<ZipSource> {
  const at = await dataStart(source, entry)
  if (at + entry.packed > source.size) throw damaged()
  return { file: source.file, start: source.start + at, size: entry.packed }
}

/** An entry's bytes, piece by piece, checked at the end: throws, for the DM to read, when they are not what was zipped. */
export async function* unpack(source: ZipSource, entry: ZipEntry, onRead: (bytes: number) => void): AsyncGenerator<Uint8Array> {
  const start = await dataStart(source, entry)
  let pieces: Uint8Array[] = []
  const unzip = new Unzip((file) => {
    file.ondata = (error, data) => {
      if (error) throw error
      if (data.length) pieces.push(data)
    }
    file.start()
  })
  unzip.register(UnzipInflate)
  let size = 0
  let crc = 0
  for (let at = 0; at < entry.packed; ) {
    const chunk = await bytesAt(source, start + at, Math.min(CHUNK, entry.packed - at))
    try {
      unzip.push(at ? chunk : Buffer.concat([headerFor(entry), chunk]))
    } catch (error) {
      throw damaged(error)
    }
    at += chunk.length
    for (const piece of pieces) {
      size += piece.length
      crc = crc32(piece, crc)
      yield piece
    }
    pieces = []
    onRead(chunk.length)
  }
  if (size !== entry.size || crc !== entry.crc) throw damaged()
}

/** A header for one entry that states its sizes, in the Zip64 way so any size fits, whatever its own header leaves out. */
function headerFor(entry: ZipEntry): Uint8Array {
  const header = new Uint8Array(50)
  const view = viewOf(header)
  view.setUint32(0, 0x04034b50, true)
  view.setUint16(8, entry.compression, true)
  view.setUint32(18, MAX_32, true)
  view.setUint32(22, MAX_32, true)
  view.setUint16(28, 20, true)
  view.setUint16(30, 1, true)
  view.setUint16(32, 16, true)
  view.setBigUint64(34, BigInt(entry.size), true)
  view.setBigUint64(42, BigInt(entry.packed), true)
  return header
}
