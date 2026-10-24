import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'

/** Current `.dndsplit` format version. Bump it and add a migration when the JSON shape changes. */
export const FORMAT_VERSION = 2

const PROJECT_JSON = 'project.json'
const EXTENSION_BY_MIME: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }

export interface ProjectFile<State> {
  /** The version the file was written in, so callers can migrate older state. */
  formatVersion: number
  state: State
  mapImage: Uint8Array | null
}

/** Writes a `.dndsplit` file: a zip holding the Project JSON plus a copy of the Map image (ADR-0005). */
export function writeProjectFile<State>(state: State, mapImage: { bytes: Uint8Array; mime: string } | null): Uint8Array {
  const files: Record<string, Uint8Array> = {}
  let mapFile: string | null = null
  if (mapImage) {
    mapFile = `map.${EXTENSION_BY_MIME[mapImage.mime] ?? 'bin'}`
    // Images are already compressed; storing them avoids slow, pointless deflate on every autosave.
    files[mapFile] = mapImage.bytes
  }
  files[PROJECT_JSON] = strToU8(JSON.stringify({ formatVersion: FORMAT_VERSION, mapFile, state }))
  return zipSync(
    Object.fromEntries(Object.entries(files).map(([name, data]) => [name, [data, { level: name === PROJECT_JSON ? 6 : 0 }]])),
  )
}

export function readProjectFile<State>(bytes: Uint8Array): ProjectFile<State> {
  let files: Record<string, Uint8Array>
  let json: { formatVersion?: unknown; mapFile?: unknown; state?: State }
  try {
    files = unzipSync(bytes)
    json = JSON.parse(strFromU8(files[PROJECT_JSON]))
  } catch {
    throw new Error('Not a DnD Splitter Project file')
  }
  if (typeof json.formatVersion !== 'number' || !json.state) throw new Error('Not a DnD Splitter Project file')
  if (json.formatVersion > FORMAT_VERSION) {
    throw new Error(`This Project was saved by a newer version of DnD Splitter (format ${json.formatVersion})`)
  }
  const mapImage = typeof json.mapFile === 'string' ? files[json.mapFile] : null
  if (typeof json.mapFile === 'string' && !mapImage) throw new Error('Project file is missing its Map image')
  return { formatVersion: json.formatVersion, state: json.state, mapImage }
}
