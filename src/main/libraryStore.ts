import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import {
  addSpell,
  addStatBlocks,
  type AddedStatBlocks,
  deleteSpell,
  deleteStatBlock,
  duplicateStatBlock,
  emptyLibraryJson,
  imageNeedsPreparing,
  isImageUrl,
  LIBRARY_FILE,
  LIBRARY_IMAGES_DIR,
  parseLibrary,
  preparedImagePath,
  updateSpell,
  updateStatBlock,
  withStatBlockImage,
  type StatBlock,
} from '../core/library'
import { type ImportReport, type LibraryConverter, type ConverterExport } from '../core/converters/converter'
import type { LibraryView } from '../shared/api'
import { writeFileAtomic } from './projectStore'

/** Downloads give up after this long, so a dead server never hangs a Reload. */
const DOWNLOAD_TIMEOUT_MS = 15_000
/** Larger downloads are refused: a Token Image ends up at 512 px anyway (ADR-0012). */
const MAX_SOURCE_BYTES = 25 * 1024 * 1024

export type FetchImpl = (url: string, init?: { signal?: AbortSignal }) => Promise<Response>

/** Makes `folder` a Library: creates it and an empty `library.json` (or `seed`) when they are missing. */
export function ensureLibraryFolder(folder: string, seed: string = emptyLibraryJson()) {
  mkdirSync(folder, { recursive: true })
  const file = join(folder, LIBRARY_FILE)
  if (!existsSync(file)) writeFileAtomic(file, new TextEncoder().encode(seed))
}

/** The Library folder on disk (ADR-0011): `library.json` plus `images/`. */
export class LibraryStore {
  constructor(
    readonly folder: string,
    private readonly fetchImpl: FetchImpl = fetch,
  ) {}

  private get file() {
    return join(this.folder, LIBRARY_FILE)
  }

  private readJson(): string {
    return readFileSync(this.file, 'utf8')
  }

  load(): LibraryView {
    let json: string
    try {
      json = this.readJson()
    } catch (error) {
      return { folder: this.folder, error: `Could not read ${LIBRARY_FILE}: ${(error as Error).message}`, statBlocks: [], entryErrors: [], spells: [], spellErrors: [] }
    }
    const parsed = parseLibrary(json)
    if (!parsed.ok) return { folder: this.folder, error: parsed.error, statBlocks: [], entryErrors: [], spells: [], spellErrors: [] }
    return {
      folder: this.folder,
      error: null,
      statBlocks: parsed.statBlocks.map((statBlock) => ({
        ...statBlock,
        imageState: !statBlock.image ? 'none' : imageNeedsPreparing(statBlock.image) ? 'pending' : this.localExists(statBlock.image) ? 'ready' : 'missing',
      })),
      entryErrors: parsed.errors,
      spells: parsed.spells,
      spellErrors: parsed.spellErrors,
    }
  }

  /** A path inside the Library folder; refuses anything that would reach outside it. */
  private inside(relative: string): string {
    const root = resolve(this.folder)
    const full = resolve(root, relative)
    if (!full.startsWith(root + sep)) throw new Error(`${relative} is outside the Library folder`)
    return full
  }

  private localExists(relative: string): boolean {
    try {
      return existsSync(this.inside(relative))
    } catch {
      return false
    }
  }

  private imageOf(statBlockId: string): string {
    const parsed = parseLibrary(this.readJson())
    const statBlock = parsed.ok ? parsed.statBlocks.find((s) => s.id === statBlockId) : undefined
    if (!statBlock?.image) throw new Error(`No image for the Stat Block "${statBlockId}"`)
    return statBlock.image
  }

  /** The original bytes of an image still to be prepared: downloaded from its URL, or read from the folder. */
  async imageSource(statBlockId: string): Promise<Uint8Array> {
    const image = this.imageOf(statBlockId)
    if (!isImageUrl(image)) return new Uint8Array(readFileSync(this.inside(image)))
    let response: Response
    try {
      response = await this.fetchImpl(image, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) })
    } catch (error) {
      throw new Error(`Could not download ${image}: ${(error as Error).message}`)
    }
    if (!response.ok) throw new Error(`Could not download ${image}: ${response.status} ${response.statusText}`.trim())
    const length = Number(response.headers.get('content-length') ?? 0)
    if (length > MAX_SOURCE_BYTES) throw new Error(`${image} is too large`)
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (bytes.byteLength > MAX_SOURCE_BYTES) throw new Error(`${image} is too large`)
    return bytes
  }

  /** Stores a prepared WebP Token Image in `images/` and points the Stat Block at it. */
  storePreparedImage(statBlockId: string, webp: Uint8Array) {
    if (!isWebp(webp)) throw new Error('A prepared Token Image must be WebP')
    const json = this.readJson()
    const path = preparedImagePath(statBlockId)
    const rewritten = withStatBlockImage(json, statBlockId, path)
    mkdirSync(join(this.folder, LIBRARY_IMAGES_DIR), { recursive: true })
    writeFileAtomic(this.inside(path), webp)
    this.writeJson(rewritten)
  }

  private writeJson(json: string) {
    writeFileAtomic(this.file, new TextEncoder().encode(json))
  }

  /** Every image path the Library's entries name, read as written in the file. */
  private imagesInUse(): Set<string> {
    const root = JSON.parse(this.readJson()) as { statBlocks?: unknown[] }
    const images = (root.statBlocks ?? []).map((e) => (typeof e === 'object' && e && 'image' in e ? (e as { image: unknown }).image : undefined))
    return new Set(images.filter((i): i is string => typeof i === 'string').map(normaliseImagePath))
  }

  /** Deletes an image from `images/` once no Stat Block names it any more (ADR-0012). */
  private dropIfUnused(image: string | undefined) {
    if (!image || isImageUrl(image)) return
    const path = normaliseImagePath(image)
    if (!path.startsWith(`${LIBRARY_IMAGES_DIR}/`) || this.imagesInUse().has(path)) return
    try {
      rmSync(this.inside(path), { force: true })
    } catch {
      // A path outside the folder is never deleted.
    }
  }

  private imageField(statBlockId: string): string | undefined {
    const parsed = parseLibrary(this.readJson())
    return parsed.ok ? parsed.statBlocks.find((s) => s.id === statBlockId)?.image : undefined
  }

  /**
   * Adds Stat Blocks to the Library, as the editor and the importers do; see `addStatBlocks` in core. A taken name
   * is added as a copy. Writes `library.json` safely (temporary file, then rename) and keeps unknown fields.
   */
  addStatBlocks(entries: unknown[]): Omit<AddedStatBlocks, 'json'> {
    const { json, added, rejected } = addStatBlocks(this.readJson(), entries)
    if (added.length) this.writeJson(json)
    return { added, rejected }
  }

  /** Replaces a Stat Block with an edited one, keeping unknown fields; throws, writing nothing, when it is invalid. */
  updateStatBlock(statBlockId: string, edited: unknown) {
    const before = this.imageField(statBlockId)
    this.writeJson(updateStatBlock(this.readJson(), statBlockId, edited))
    this.dropIfUnused(before)
  }

  /** Adds a copy of a Stat Block with its own copy of a stored Token Image; returns the copy's id. */
  duplicateStatBlock(statBlockId: string): string {
    const { json, id } = duplicateStatBlock(this.readJson(), statBlockId)
    const image = this.imageField(statBlockId)
    if (image && !imageNeedsPreparing(image) && this.localExists(image)) {
      const path = preparedImagePath(id)
      copyFileSync(this.inside(image), this.inside(path))
      this.writeJson(withStatBlockImage(json, id, path))
    } else this.writeJson(json)
    return id
  }

  /** Removes a Stat Block, and its stored Token Image when nothing else uses it. */
  deleteStatBlock(statBlockId: string) {
    const image = this.imageField(statBlockId)
    this.writeJson(deleteStatBlock(this.readJson(), statBlockId))
    this.dropIfUnused(image)
  }

  /** Adds one of the DM's own Spells (ADR-0022) and returns its id; throws, writing nothing, when it is invalid or its name is taken. */
  addSpell(fields: unknown): string {
    const { json, id } = addSpell(this.readJson(), fields)
    this.writeJson(json)
    return id
  }

  /** Replaces a Spell with an edited one, keeping its id and unknown fields; throws, writing nothing, when it is invalid. */
  updateSpell(spellId: string, edited: unknown) {
    this.writeJson(updateSpell(this.readJson(), spellId, edited))
  }

  /** Removes a Spell; Effect Markers already placed with it keep their own copy. */
  deleteSpell(spellId: string) {
    this.writeJson(deleteSpell(this.readJson(), spellId))
  }

  /**
   * Imports a file in an outside format (ADR-0011) into the Library. A name already in use is added as a copy, so
   * nothing in the Library is overwritten. Throws, changing nothing, when the file or `library.json` is unusable.
   * Web URL images stay as they are for the next Reload to download and shrink (ADR-0012).
   */
  importFile(converter: LibraryConverter, text: string): ImportReport {
    const converted = converter.importFile(text)
    if (!converted.ok) throw new Error(converted.error)
    const imported = converted.entries.filter((e) => e.statBlock)
    // The converter's id is made from the entry's name; leaving it out lets the Library make it from the final name,
    // so a copy gets "goblin-copy" rather than keeping a free "goblin" next to the DM's own Goblin with another id.
    const { added, rejected } = this.addStatBlocks(imported.map((e) => withoutId(e.statBlock!)))
    const rejectedAt = new Map(rejected.map((r) => [r.index, r.message]))
    const accepted = imported.filter((_, i) => !rejectedAt.has(i))
    return {
      added: accepted.map((e, i) => ({ index: e.index, label: e.label, id: added[i]!.id, name: added[i]!.name, notes: e.notes })),
      skipped: [
        ...converted.entries.filter((e) => !e.statBlock).map((e) => ({ index: e.index, label: e.label, reason: e.skipped ?? 'Skipped' })),
        ...imported.flatMap((e, i) => (rejectedAt.has(i) ? [{ index: e.index, label: e.label, reason: rejectedAt.get(i)! }] : [])),
      ].sort((a, b) => a.index - b.index),
    }
  }

  /** The Library, or only the Stat Blocks with the given ids, as a file in an outside format. */
  exportFile(converter: LibraryConverter, ids?: string[]): ConverterExport {
    const parsed = parseLibrary(this.readJson())
    if (!parsed.ok) throw new Error(parsed.error)
    const chosen = ids ? parsed.statBlocks.filter((s) => ids.includes(s.id)) : parsed.statBlocks
    return converter.exportFile(chosen)
  }

  /** A ready Token Image's bytes, for showing it on the DM Screen. */
  imageBytes(statBlockId: string): Uint8Array {
    const image = this.imageOf(statBlockId)
    if (imageNeedsPreparing(image)) throw new Error(`The image of "${statBlockId}" is not ready yet`)
    return new Uint8Array(readFileSync(this.inside(image)))
  }
}

const withoutId = ({ id: _id, ...fields }: StatBlock) => fields

const normaliseImagePath = (image: string) => image.replace(/\\/g, '/').replace(/^\.\//, '')

function isWebp(bytes: Uint8Array): boolean {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to))
  return bytes.byteLength > 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP'
}
