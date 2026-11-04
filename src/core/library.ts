/**
 * The Library Schema (ADR-0011): DnD Splitter's own versioned JSON format for the Library's `library.json`.
 * Parsing is lenient per Stat Block: one bad entry is reported and skipped, never hiding the others.
 */

export const LIBRARY_SCHEMA_VERSION = 1
export const LIBRARY_FILE = 'library.json'
export const LIBRARY_IMAGES_DIR = 'images'

export const CREATURE_SIZES = ['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan'] as const
export type CreatureSize = (typeof CREATURE_SIZES)[number]

/** One kind of monster or NPC in the Library. */
export interface StatBlock {
  id: string
  name: string
  size: CreatureSize
  ac: number
  hp: number
  /** As written in a stat block, such as "30 ft., fly 60 ft.". */
  speed: string
  /** `#rrggbb`. */
  colour?: string
  /** A path inside the Library folder, or a web URL still to be downloaded. */
  image?: string
  /** Free-text traits and actions. */
  text?: string
}

export interface LibraryEntryError {
  /** Position of the entry in `statBlocks`. */
  index: number
  /** The entry's id or name when it has one, to tell the DM which entry is wrong. */
  label: string
  message: string
}

export type ParsedLibrary =
  | { ok: true; statBlocks: StatBlock[]; errors: LibraryEntryError[] }
  /** The whole file is unusable: not JSON, not a Library, or a newer schema. */
  | { ok: false; error: string }

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

export function emptyLibraryJson(): string {
  return `${JSON.stringify({ schemaVersion: LIBRARY_SCHEMA_VERSION, statBlocks: [] }, null, 2)}\n`
}

export function parseLibrary(json: string): ParsedLibrary {
  let root: unknown
  try {
    root = JSON.parse(json)
  } catch (error) {
    return { ok: false, error: `${LIBRARY_FILE} is not valid JSON: ${(error as Error).message}` }
  }
  if (!isRecord(root)) return { ok: false, error: `${LIBRARY_FILE} must hold an object with schemaVersion and statBlocks` }
  if (root.schemaVersion !== LIBRARY_SCHEMA_VERSION) {
    const newer = typeof root.schemaVersion === 'number' && root.schemaVersion > LIBRARY_SCHEMA_VERSION
    return {
      ok: false,
      error: newer
        ? `${LIBRARY_FILE} uses schemaVersion ${root.schemaVersion}, made by a newer DnD Splitter`
        : `${LIBRARY_FILE} needs "schemaVersion": ${LIBRARY_SCHEMA_VERSION}`,
    }
  }
  if (!Array.isArray(root.statBlocks)) return { ok: false, error: `${LIBRARY_FILE} needs a "statBlocks" list` }

  const statBlocks: StatBlock[] = []
  const errors: LibraryEntryError[] = []
  const seen = new Set<string>()
  root.statBlocks.forEach((entry, index) => {
    const result = readStatBlock(entry)
    const label = entryLabel(entry, index)
    if (typeof result === 'string') errors.push({ index, label, message: result })
    else if (seen.has(result.id)) errors.push({ index, label, message: `Another Stat Block already has the id "${result.id}"` })
    else {
      seen.add(result.id)
      statBlocks.push(result)
    }
  })
  return { ok: true, statBlocks, errors }
}

function entryLabel(entry: unknown, index: number): string {
  if (isRecord(entry)) {
    if (typeof entry.id === 'string' && entry.id) return entry.id
    if (typeof entry.name === 'string' && entry.name) return entry.name
  }
  return `Entry ${index + 1}`
}

const isPositiveWhole = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value > 0

/** The Stat Block, or what is wrong with it. */
function readStatBlock(entry: unknown): StatBlock | string {
  if (!isRecord(entry)) return 'Must be an object'
  const { id, name, size, ac, hp, speed, colour, image, text } = entry
  if (typeof id !== 'string' || !id.trim()) return 'Needs an "id"'
  if (typeof name !== 'string' || !name.trim()) return 'Needs a "name"'
  if (typeof size !== 'string' || !(CREATURE_SIZES as readonly string[]).includes(size)) return `"size" must be one of ${CREATURE_SIZES.join(', ')}`
  if (!isPositiveWhole(ac)) return '"ac" must be a whole number above 0'
  if (!isPositiveWhole(hp)) return '"hp" must be a whole number above 0'
  if (typeof speed !== 'string' || !speed.trim()) return 'Needs a "speed", such as "30 ft."'
  if (colour !== undefined && (typeof colour !== 'string' || !/^#[0-9a-f]{6}$/i.test(colour))) return '"colour" must look like #rrggbb'
  if (image !== undefined && (typeof image !== 'string' || !isUsableImageRef(image))) return '"image" must be a web URL or a path inside the Library folder'
  if (text !== undefined && typeof text !== 'string') return '"text" must be text'
  const statBlock: StatBlock = { id, name, size: size as CreatureSize, ac, hp, speed }
  if (colour !== undefined) statBlock.colour = colour.toLowerCase()
  if (image !== undefined) statBlock.image = image
  if (text !== undefined) statBlock.text = text
  return statBlock
}

export function isImageUrl(image: string): boolean {
  return /^https?:\/\//i.test(image)
}

/** A web URL, or a relative path that stays inside the Library folder. */
function isUsableImageRef(image: string): boolean {
  if (isImageUrl(image)) return true
  if (!image || image.startsWith('/') || image.startsWith('\\') || /^[a-z]:/i.test(image) || /^[a-z]+:/i.test(image)) return false
  return !image.split(/[\\/]/).includes('..')
}

/** Where a Stat Block's prepared Token Image lives, relative to the Library folder. */
export function preparedImagePath(statBlockId: string): string {
  return `${LIBRARY_IMAGES_DIR}/${statBlockId.replace(/[^\w-]+/g, '_')}.webp`
}

/**
 * Whether a Stat Block's image still has to be shrunk and stored as WebP in `images/` (ADR-0012): a web URL, or a
 * local file that is not a WebP inside `images/`.
 */
export function imageNeedsPreparing(image: string | undefined): boolean {
  if (!image) return false
  if (isImageUrl(image)) return true
  const normalised = image.replace(/\\/g, '/')
  return !(normalised.startsWith(`${LIBRARY_IMAGES_DIR}/`) && normalised.toLowerCase().endsWith('.webp'))
}

/**
 * Points one Stat Block's `image` at `path` and returns the new file text, keeping every other field and entry as
 * written, unknown fields included.
 */
export function withStatBlockImage(json: string, statBlockId: string, path: string): string {
  const root = JSON.parse(json) as Record<string, unknown>
  const entries = root.statBlocks as unknown[]
  const entry = entries.find((e) => isRecord(e) && e.id === statBlockId)
  if (!isRecord(entry)) throw new Error(`No Stat Block with the id "${statBlockId}"`)
  entry.image = path
  return `${JSON.stringify(root, null, 2)}\n`
}

/** The size to shrink an image to so its longest side is at most `max` pixels; never enlarges. */
export function fitWithin(width: number, height: number, max = 512): { width: number; height: number } {
  const longest = Math.max(width, height)
  if (longest <= max) return { width, height }
  const scale = max / longest
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/** The Library panel's search: every word must appear in the name, ignoring case. */
export function searchStatBlocks<T extends StatBlock>(statBlocks: T[], query: string): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const matches = statBlocks.filter((s) => words.every((w) => s.name.toLowerCase().includes(w)))
  return matches.sort((a, b) => a.name.localeCompare(b.name))
}
