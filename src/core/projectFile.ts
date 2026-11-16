import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'

/** Current `.dndsplit` format version. Bump it and add a step to MIGRATIONS when the JSON shape changes. */
export const FORMAT_VERSION = 12

/** The Project JSON as stored in a file, before it is read into a Session. */
type StoredState = Record<string, unknown>

/**
 * `MIGRATIONS[n]` turns format `n` state into format `n + 1`. Reading a file runs every step from its version up
 * to FORMAT_VERSION, so callers only ever see current-format state.
 */
const MIGRATIONS: Record<number, (state: StoredState, hasMap: boolean) => StoredState> = {
  // Format 2 saves the last Send (ADR 0006). Format 1 did not, so treat what the Project held as what players had
  // seen; with no Map there was nothing to see.
  1: (state, hasMap) => {
    const prep = state.prep as { calibration: unknown; areas: unknown }
    const gridOverlay = state.gridOverlay as { player: boolean }
    const sent = hasMap
      ? {
          calibration: prep.calibration,
          areas: prep.areas,
          revealedAreaIds: state.revealedAreaIds,
          viewport: state.viewport,
          gridOverlay: gridOverlay.player,
        }
      : null
    return structuredClone({ ...state, sent })
  },
  // Format 3 keeps one set of Effect Markers (ADR 0008): players see the current ones, so the Sent copy goes.
  2: (state) => {
    const sent = state.sent as Record<string, unknown> | null
    if (!sent) return state
    const { markers: _sentMarkers, ...rest } = sent
    return { ...state, sent: rest }
  },
  // Format 4 adds Inverse Areas. An Area without the flag is a normal one, so nothing changes; the bump only stops
  // older versions from opening a Project whose Inverse Areas they would show inside out.
  3: (state) => state,
  // Format 5 saves the Player Zoom with the Player Viewport (ADR 0009). Earlier Projects were always at Table Scale.
  4: (state) => {
    const atTableScale = (viewport: unknown) => ({ ...(viewport as object), zoom: 1 })
    const sent = state.sent as Record<string, unknown> | null
    return {
      ...state,
      viewport: atTableScale(state.viewport),
      sent: sent && { ...sent, viewport: atTableScale(sent.viewport) },
    }
  },
  // Format 6 saves the Backdrop colour. Earlier Projects have none; the Session samples one once the Map's pixels
  // arrive, without making it an Unsent Change. The bump stops older versions from dropping a picked colour.
  5: (state) => state,
  // Format 7 adds Tokens (ADR-0010), with the Stat Blocks they were placed from. Earlier Projects have none.
  6: (state) => {
    const sent = state.sent as Record<string, unknown> | null
    return {
      ...state,
      prep: { ...(state.prep as object), tokens: [] },
      sent: sent && { ...sent, tokens: [] },
      statBlocks: [],
    }
  },
  // Format 8 keeps each Token's own Stat Block copy, keyed by copy id, instead of one copy per Library Stat Block.
  // A format 7 copy keeps its Library id as its copy id.
  7: (state) => {
    const withCopyId = (tokens: unknown) => (tokens as Record<string, unknown>[]).map((t) => ({ ...t, statBlockCopyId: t.statBlockId }))
    const prep = state.prep as Record<string, unknown>
    const sent = state.sent as Record<string, unknown> | null
    const statBlocks = state.statBlocks as { id: string }[]
    return {
      ...state,
      prep: { ...prep, tokens: withCopyId(prep.tokens) },
      sent: sent && { ...sent, tokens: withCopyId(sent.tokens) },
      statBlocks: Object.fromEntries(statBlocks.map((s) => [s.id, s])),
    }
  },
  // Format 9 adds the combat tracker (ADR-0013): the Combat going on, the Project's PCs and monster HP the DM changed.
  // Earlier Projects have none, so every Token is on its Stat Block's HP.
  8: (state) => ({ ...state, prep: { ...(state.prep as object), combat: null, pcs: [], lairActions: [], tokenHp: {} } }),
  // Format 10 can flip the Turn Order Strip's text (ADR-0014). Earlier Projects are unflipped, so nothing changes; the
  // bump stops older versions from dropping a flip they do not know.
  9: (state) => state,
  // Format 11 replaces the "group by Stat Block" switch with Groups made by hand (ADR-0015). A grouped Combat's runs of
  // adjacent monsters of one Stat Block, which shared a turn, become Groups, so the turn order and rolls stay as saved.
  10: (state) => {
    const prep = state.prep as { combat: Record<string, unknown> | null }
    if (!prep.combat) return state
    const { grouped, ...combat } = prep.combat
    const combatants = structuredClone(combat.combatants) as { kind: string; statBlockId?: string; groupId?: string }[]
    let idCounter = state.idCounter as number
    const groups: { id: string }[] = []
    if (grouped) {
      for (let i = 0; i < combatants.length; ) {
        let end = i + 1
        const first = combatants[i]
        while (first.kind === 'monster' && end < combatants.length && combatants[end].kind === 'monster' && combatants[end].statBlockId === first.statBlockId) end++
        if (end - i >= 2) {
          const id = `group-${++idCounter}`
          groups.push({ id })
          for (const c of combatants.slice(i, end)) c.groupId = id
        }
        i = end
      }
    }
    return { ...state, idCounter, prep: { ...prep, combat: { ...combat, combatants, ...(groups.length ? { groups } : {}) } } }
  },
  // Format 12 saves the Recent Spells of the Spell search (ADR-0022). Earlier Projects have none.
  11: (state) => ({ ...state, recentSpells: [] }),
}

function migrate(state: StoredState, fromVersion: number, hasMap: boolean): StoredState {
  let migrated = state
  for (let version = fromVersion; version < FORMAT_VERSION; version++) migrated = MIGRATIONS[version](migrated, hasMap)
  return migrated
}

const PROJECT_JSON = 'project.json'
/** Token Images live in this folder of the zip, one `<id>.webp` each (ADR-0012). */
const TOKEN_IMAGES_DIR = 'token-images/'
const EXTENSION_BY_MIME: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }

export interface ProjectFile<State> {
  /** Already migrated to FORMAT_VERSION. */
  state: State
  mapImage: Uint8Array | null
  /** Token Images by id. */
  tokenImages: Record<string, Uint8Array>
}

/**
 * Writes a `.dndsplit` file: a zip holding the Project JSON plus a copy of the Map image (ADR-0005) and of each
 * Token Image (WebP, by id).
 */
export function writeProjectFile<State>(
  state: State,
  mapImage: { bytes: Uint8Array; mime: string } | null,
  tokenImages: Record<string, Uint8Array> = {},
): Uint8Array {
  const files: Record<string, Uint8Array> = {}
  for (const [id, bytes] of Object.entries(tokenImages)) files[`${TOKEN_IMAGES_DIR}${id}.webp`] = bytes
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
  let json: { formatVersion?: unknown; mapFile?: unknown; state?: StoredState }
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
  const tokenImages: Record<string, Uint8Array> = {}
  for (const [name, data] of Object.entries(files)) {
    if (name.startsWith(TOKEN_IMAGES_DIR) && name.endsWith('.webp')) tokenImages[name.slice(TOKEN_IMAGES_DIR.length, -'.webp'.length)] = data
  }
  return { state: migrate(json.state, json.formatVersion, !!mapImage) as State, mapImage, tokenImages }
}
