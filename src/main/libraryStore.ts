import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import {
  emptyLibraryJson,
  imageNeedsPreparing,
  isImageUrl,
  LIBRARY_FILE,
  LIBRARY_IMAGES_DIR,
  parseLibrary,
  preparedImagePath,
  withStatBlockImage,
} from '../core/library'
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
      return { folder: this.folder, error: `Could not read ${LIBRARY_FILE}: ${(error as Error).message}`, statBlocks: [], entryErrors: [] }
    }
    const parsed = parseLibrary(json)
    if (!parsed.ok) return { folder: this.folder, error: parsed.error, statBlocks: [], entryErrors: [] }
    return {
      folder: this.folder,
      error: null,
      statBlocks: parsed.statBlocks.map((statBlock) => ({
        ...statBlock,
        imageState: !statBlock.image ? 'none' : imageNeedsPreparing(statBlock.image) ? 'pending' : this.localExists(statBlock.image) ? 'ready' : 'missing',
      })),
      entryErrors: parsed.errors,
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
    writeFileAtomic(this.file, new TextEncoder().encode(rewritten))
  }

  /** A ready Token Image's bytes, for showing it on the DM Screen. */
  imageBytes(statBlockId: string): Uint8Array {
    const image = this.imageOf(statBlockId)
    if (imageNeedsPreparing(image)) throw new Error(`The image of "${statBlockId}" is not ready yet`)
    return new Uint8Array(readFileSync(this.inside(image)))
  }
}

function isWebp(bytes: Uint8Array): boolean {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to))
  return bytes.byteLength > 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP'
}
