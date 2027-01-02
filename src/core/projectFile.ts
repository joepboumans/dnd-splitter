import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { damageColour, isDamageType } from './areaEffects'
import { CONDITION_ICONS_DIR } from './conditions'
import { MARKER_TEXTURES_DIR } from './markerTexture'
import { mapImageId } from './contentId'
import { NO_WINDOWS } from './windowArrangement'

/** Current `.dndsplit` format version. Bump it and add a step to MIGRATIONS when the JSON shape changes. */
export const FORMAT_VERSION = 32

/** The Project JSON as stored in a file, before it is read into a Session. */
type StoredState = Record<string, unknown>

/** The one Map image a file before format 12 held, by its id. */
type OldMap = { imageId: string } | null

/**
 * `MIGRATIONS[n]` turns format `n` state into format `n + 1`. Reading a file runs every step from its version up
 * to FORMAT_VERSION, so callers only ever see current-format state.
 */
const MIGRATIONS: Record<number, (state: StoredState, map: OldMap) => StoredState> = {
  // Format 2 saves the last Send (ADR 0006). Format 1 did not, so treat what the Project held as what players had
  // seen; with no Map there was nothing to see.
  1: (state, map) => {
    const hasMap = !!map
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
  // Format 5 saves the Table Zoom with the Table View rectangle (ADR 0009), stored as `viewport`, its old name, in every
  // format. Earlier Projects were always at Table Scale.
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
  // Format 12 builds the Map from Map Pieces (ADR-0017), each image stored on its own. The one Map image becomes the
  // first Map Piece, lying pixel for pixel on the Grid it was calibrated with, so nothing on the Map moves.
  11: (state, map) => {
    const prep = state.prep as { calibration: unknown }
    const sent = state.sent as { calibration: unknown } | null
    if (!map) return { ...state, mapId: null, prep: { ...prep, pieces: [] }, sent: sent && { ...sent, pieces: [] } }
    const idCounter = (state.idCounter as number) + 1
    const name = typeof state.projectName === 'string' && state.projectName.trim() ? state.projectName : 'Map Piece 1'
    const piece = (calibration: unknown) => ({
      id: `mappiece-${idCounter}`,
      name,
      imageId: map.imageId,
      calibration: structuredClone(calibration),
      col: 0,
      row: 0,
      rotation: 0,
    })
    return {
      ...state,
      idCounter,
      mapId: map.imageId,
      prep: { ...prep, pieces: [piece(prep.calibration)] },
      sent: sent && { ...sent, pieces: [piece(sent.calibration)] },
    }
  },
  // Format 13 saves the Recent Spells of the Spell search (ADR-0022). Earlier Projects have none.
  12: (state) => ({ ...state, recentSpells: [] }),
  // Format 14 keeps Token Paths (ADR-0026) and each monster's movement this turn. Earlier Projects have none, so nothing
  // changes; the bump stops older versions from dropping an unsent Path.
  13: (state) => state,
  // Format 15 saves Concentrating marks, their notices and each Effect Marker's caster. Earlier Projects have none, so
  // nothing changes; the bump stops older versions from dropping them.
  14: (state) => state,
  // Format 16 keeps a copy of the Custom Conditions the Project's Combatants were given (ADR-0025). Earlier Projects
  // had none.
  15: (state) => ({ ...state, customConditions: [] }),
  // Format 17 keeps Friendly monsters and PC colours (ADR-0027). Earlier Projects have none, so nothing changes; the
  // bump stops older versions from dropping them.
  16: (state) => state,
  // Format 18 holds several Maps (ADR-0029). The one Map becomes the first, named after the Project, with its Reveal
  // State, Table View rectangle, player grid overlay and last Send; it is both open and, if it was Sent, shown. A
  // Project without a Map gets the blank Map (id '') a new Project starts with.
  17: (state) => {
    const { prep, mapId, revealedAreaIds, viewport, gridOverlay, sent, ...rest } = state as Record<string, unknown> & {
      prep: Record<string, unknown>
      gridOverlay?: { dm: boolean; player: boolean }
    }
    const { combat, pcs, lairActions, ...map } = prep
    const id = typeof mapId === 'string' ? mapId : ''
    const name = typeof state.projectName === 'string' && state.projectName.trim() ? state.projectName : 'Untitled'
    return {
      ...rest,
      prep: { maps: [{ id, name, ...map }], combat, pcs, lairActions },
      mapLive: { [id]: { revealedAreaIds: revealedAreaIds ?? [], viewport, gridOverlay: gridOverlay?.player ?? false, sent: sent ?? null } },
      openMapId: id,
      shownMapId: sent ? id : null,
      dmGridOverlay: gridOverlay?.dm ?? true,
    }
  },
  // Format 19 carries the uploaded Condition Icons its Combatants use (ADR-0032): each Custom Condition's `icon`, the
  // 5e conditions' replacements in `fiveEIcons` and the images in `condition-icons/`. Earlier Projects have none.
  18: (state) => ({ ...state, fiveEIcons: {} }),
  // Format 20 keeps Health hidden on the Token, across Combats, and each Send's HP for the Wounds players see outside
  // Combat (#269). An ongoing Combat's hidden monsters hide their Tokens. Players saw marks only in Combat, so each Send
  // takes the HP of the ongoing Combat's Tokens as it is now and none for the rest: their damage is an Unsent Change.
  19: (state) => {
    type T = { id: string; healthHidden?: true }
    const prep = state.prep as { maps: { id: string; tokens?: T[]; tokenHp?: Record<string, unknown> }[]; combat?: { combatants: { tokenId?: string; healthHidden?: true }[] } | null }
    const hidden = new Set<string>()
    const fighting = new Set<string>()
    for (const c of prep.combat?.combatants ?? []) {
      if (c.tokenId) fighting.add(c.tokenId)
      if (c.healthHidden && c.tokenId) hidden.add(c.tokenId)
      delete c.healthHidden
    }
    const mapLive = (state.mapLive ?? {}) as Record<string, { sent: { tokens?: T[]; tokenHp?: unknown } | null }>
    for (const [id, live] of Object.entries(mapLive)) {
      const hp = prep.maps.find((m) => m.id === id)?.tokenHp ?? {}
      if (live.sent) live.sent.tokenHp = structuredClone(Object.fromEntries(Object.entries(hp).filter(([tokenId]) => fighting.has(tokenId))))
    }
    for (const t of [...prep.maps.flatMap((m) => m.tokens ?? []), ...Object.values(mapLive).flatMap((l) => l.sent?.tokens ?? [])]) if (hidden.has(t.id)) t.healthHidden = true
    return state
  },
  // Format 21 keeps the Project's Notes folder (#272). Earlier Projects had none.
  20: (state) => ({ ...state, notesFolder: null }),
  // Format 22 keeps Note Pins (#317). A Map's one pinned Note (#295) stays as `notePath` here, since its centre needs the
  // Map images' sizes: Session.load makes it a Note Pin there. The bump stops older versions from dropping pins.
  21: (state) => state,
  // Format 23 keeps Handouts (#319) on Note Pins and in each Send, their images under handout-images/. The bump stops older
  // versions from dropping them.
  22: (state) => state,
  // Format 24 gives each shown Handout its own spot (#324). Earlier ones were at their pin.
  23: (state) => {
    const prep = state.prep as { maps: { pins?: { x: number; y: number; handout?: { x?: number; y?: number } }[] }[] }
    for (const pin of prep.maps.flatMap((m) => m.pins ?? [])) if (pin.handout) pin.handout = { x: pin.x, y: pin.y, ...pin.handout }
    return state
  },
  // Format 25 keeps Show HP and AC (#327) on a shown Handout and in each Send. The bump stops older versions from
  // dropping it.
  24: (state) => state,
  // Format 26 carries the uploaded Marker Textures its Effect Markers use (#286), their images under marker-textures/.
  // The bump stops older versions from dropping them.
  25: (state) => ({ ...state, markerTextures: { spells: {}, damageTypes: {} } }),
  // Format 27 keeps PCs' Character Sheets (#277). Earlier Projects have none, so nothing changes; the bump stops older
  // versions from dropping them.
  26: (state) => state,
  // Format 28 lets a Marker Texture be a built-in one, in a colour of the DM's (#451). The bump stops older versions from
  // dropping those.
  27: (state) => state,
  // Format 29 stores a colour on a Token or Effect Marker only when the DM picked it (#424, ADR-0037). Earlier formats
  // stored the default like a picked one, so exactly the colour it was given when placed counts as not picked: its Stat
  // Block's or its damage type's, else the one default colour there was. A Token's Sent copy goes along, so this is no
  // Unsent Change.
  28: (state) => {
    type Coloured = { colour?: string; statBlockCopyId?: string; damageType?: unknown }
    type Tokens = { tokens?: Coloured[] }
    const { maps } = state.prep as { maps: (Tokens & { markers?: Coloured[]; endedMarkers?: Coloured[] })[] }
    const statBlocks = (state.statBlocks ?? {}) as Record<string, { colour?: string } | undefined>
    const sents = Object.values((state.mapLive ?? {}) as Record<string, { sent: Tokens | null }>).map((live) => live.sent)
    const tokens = [...maps, ...sents].flatMap((m) => m?.tokens ?? [])
    const markers = [...maps.flatMap((m) => [...(m.markers ?? []), ...(m.endedMarkers ?? [])]), ...((state.deletedShownMarkers ?? []) as Coloured[])]
    for (const t of tokens) if (t.colour === (statBlocks[t.statBlockCopyId ?? '']?.colour ?? '#b33a3a')) delete t.colour
    for (const m of markers) if (m.colour === (isDamageType(m.damageType) ? damageColour(m.damageType) : '#ff7a1a')) delete m.colour
    return state
  },
  // Format 30 gives each Path an id of its own (#245), so one that was travelled is told from the same one drawn again.
  // The Sent ones go: they were kept whatever the Fog, and nothing travels when a Project opens.
  29: (state) => {
    type Tokens = { tokens?: { id: string; path?: unknown }[] }
    const { maps } = state.prep as { maps: Tokens[] }
    for (const t of maps.flatMap((m) => m.tokens ?? [])) if (t.path) t.path = { id: `path-of-${t.id}`, points: t.path }
    for (const { sent } of Object.values((state.mapLive ?? {}) as Record<string, { sent: Tokens | null }>)) for (const t of sent?.tokens ?? []) delete t.path
    return state
  },
  // Format 31 saves the window arrangement (#401): the Vault window and the Item windows. Earlier Projects open with the
  // Vault closed and no windows.
  30: (state) => ({ ...state, windowArrangement: NO_WINDOWS }),
  // Format 32 saves where each Story Board was left, open or closed (#530). Earlier Projects have none, so nothing changes; the bump
  // stops older versions from opening one: they show a Story Board as a Note, save over it as text, and can show its pin to players.
  31: (state) => state,
}

function migrate(state: StoredState, fromVersion: number, map: OldMap): StoredState {
  let migrated = state
  for (let version = fromVersion; version < FORMAT_VERSION; version++) migrated = MIGRATIONS[version](migrated, map)
  return migrated
}

const PROJECT_JSON = 'project.json'
/** Token Images live in this folder of the zip, one `<id>.webp` each (ADR-0012). */
const TOKEN_IMAGES_DIR = 'token-images/'
/** Map Piece images live in this folder, one `<id>.<ext>` each (ADR-0017). */
const MAP_IMAGES_DIR = 'map-images/'
/** Uploaded Condition Icons live in this folder, one 128 px `<id>.webp` each (ADR-0032). */
const CONDITION_ICONS_PREFIX = `${CONDITION_ICONS_DIR}/`
/** Sent Handouts' images (#319) live in this folder, one file per id, as read from the Notes folder. */
const HANDOUT_IMAGES_DIR = 'handout-images/'
/** Uploaded Marker Textures' sprite sheets (#286) live in this folder, one `<id>.png` each. */
const MARKER_TEXTURES_PREFIX = `${MARKER_TEXTURES_DIR}/`
const EXTENSION_BY_MIME: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }

export interface ProjectFile<State> {
  /** Already migrated to FORMAT_VERSION. */
  state: State
  /** Map Piece images by id. */
  mapImages: Record<string, Uint8Array>
  /** Token Images by id. */
  tokenImages: Record<string, Uint8Array>
  /** Uploaded Condition Icons by id. */
  conditionIcons: Record<string, Uint8Array>
  /** Sent Handouts' images by id. */
  handoutImages: Record<string, Uint8Array>
  /** Uploaded Marker Textures' sprite sheets by id. */
  markerTextureImages: Record<string, Uint8Array>
}

/**
 * Writes a `.dndsplit` file: a zip holding the Project JSON plus a copy of each Map Piece image (ADR-0005,
 * ADR-0017), of each Token Image (WebP), of each uploaded Condition Icon (WebP, ADR-0032) and of each uploaded Marker
 * Texture (PNG, #286), by id.
 */
export function writeProjectFile<State>(
  state: State,
  mapImages: Record<string, { bytes: Uint8Array; mime: string }> = {},
  tokenImages: Record<string, Uint8Array> = {},
  conditionIcons: Record<string, Uint8Array> = {},
  handoutImages: Record<string, Uint8Array> = {},
  markerTextureImages: Record<string, Uint8Array> = {},
): Uint8Array {
  const files: Record<string, Uint8Array> = {}
  for (const [id, bytes] of Object.entries(handoutImages)) files[`${HANDOUT_IMAGES_DIR}${id}`] = bytes
  for (const [id, bytes] of Object.entries(tokenImages)) files[`${TOKEN_IMAGES_DIR}${id}.webp`] = bytes
  for (const [id, bytes] of Object.entries(conditionIcons)) files[`${CONDITION_ICONS_PREFIX}${id}.webp`] = bytes
  for (const [id, bytes] of Object.entries(markerTextureImages)) files[`${MARKER_TEXTURES_PREFIX}${id}.png`] = bytes
  // Images are already compressed; storing them avoids slow, pointless deflate on every autosave.
  for (const [id, { bytes, mime }] of Object.entries(mapImages)) files[`${MAP_IMAGES_DIR}${id}.${EXTENSION_BY_MIME[mime] ?? 'bin'}`] = bytes
  files[PROJECT_JSON] = strToU8(JSON.stringify({ formatVersion: FORMAT_VERSION, state }))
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
  // Before format 12 a Project held one Map image, named by `mapFile`.
  const oldMapImage = typeof json.mapFile === 'string' ? files[json.mapFile] : null
  if (typeof json.mapFile === 'string' && !oldMapImage) throw new Error('Project file is missing its Map image')
  const oldMap = oldMapImage ? { imageId: mapImageId(oldMapImage) } : null
  const tokenImages: Record<string, Uint8Array> = {}
  const conditionIcons: Record<string, Uint8Array> = {}
  const handoutImages: Record<string, Uint8Array> = {}
  const markerTextureImages: Record<string, Uint8Array> = {}
  const mapImages: Record<string, Uint8Array> = oldMap ? { [oldMap.imageId]: oldMapImage! } : {}
  for (const [name, data] of Object.entries(files)) {
    if (name.startsWith(TOKEN_IMAGES_DIR) && name.endsWith('.webp')) tokenImages[name.slice(TOKEN_IMAGES_DIR.length, -'.webp'.length)] = data
    if (name.startsWith(CONDITION_ICONS_PREFIX) && name.endsWith('.webp')) conditionIcons[name.slice(CONDITION_ICONS_PREFIX.length, -'.webp'.length)] = data
    if (name.startsWith(MARKER_TEXTURES_PREFIX) && name.endsWith('.png')) markerTextureImages[name.slice(MARKER_TEXTURES_PREFIX.length, -'.png'.length)] = data
    if (name.startsWith(HANDOUT_IMAGES_DIR) && name.length > HANDOUT_IMAGES_DIR.length) handoutImages[name.slice(HANDOUT_IMAGES_DIR.length)] = data
    if (name.startsWith(MAP_IMAGES_DIR) && name.includes('.', MAP_IMAGES_DIR.length)) {
      mapImages[name.slice(MAP_IMAGES_DIR.length, name.lastIndexOf('.'))] = data
    }
  }
  return { state: migrate(json.state, json.formatVersion, oldMap) as State, mapImages, tokenImages, conditionIcons, handoutImages, markerTextureImages }
}
