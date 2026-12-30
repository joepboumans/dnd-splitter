// The Project state Session keeps, shared by its area files (ADR-0034).
import type { ChosenMarkerTextures } from '../markerTexture'
import type { DamageType } from '../areaEffects'
import type { CharacterSheet } from '../characterSheet'
import type { SheetTracking } from '../sheetTracking'
import type { Calibration, ClearingStroke, DisplaySettings, EffectKind, EffectMarkerExpiry, FogEdge, NotePin, Point, Rotation, ShapeInput } from '../types'
import type { Combat, Hp } from '../combat'
import type { CreatureSize, StatBlock } from '../library'
import type { CustomCondition, FiveECondition } from '../conditions'
import type { ImageSize } from '../mapPieces'
import type { WindowArrangement } from '../windowArrangement'

export interface Shape {
  id: string
  kind: ShapeInput['kind']
  /** Corners in Map pixels, already snapped to the Grid. */
  points: Point[]
}

export interface Area {
  id: string
  name: string
  shapes: Shape[]
  /** Set only on an Inverse Area, so Areas saved before Inverse Areas existed read as normal ones. */
  inverse?: true
}

export interface EffectMarker {
  id: string
  kind: EffectKind
  origin: Point
  sizeFt: number
  widthFt: number
  rotation: number
  /** Only one the DM picked; what it shows without is worked out by `shownColour` (ADR-0037). */
  colour?: string
  label: string
  hiddenFromPlayers: boolean
  /** Set when it ends with a turn in Combat (ADR-0013); saved Projects from before have none. */
  expiry?: EffectMarkerExpiry
  /** The Token whose spell or feature placed it, when its duration named one: offered for removal when its Concentrating ends. */
  casterTokenId?: string
  /** The PC whose concentration Spell placed it in Combat (#442), offered likewise; a PC has no Token. */
  casterPcId?: string
  /** The Spell it was placed from and the damage it deals (#285); saved Projects from before have neither. */
  spellId?: string
  damageType?: DamageType
}

/** A monster or NPC on the Map (ADR-0010). */
export interface Token {
  id: string
  /** The Library Stat Block it was placed from; Tokens are numbered per Library Stat Block. */
  statBlockId: string
  /** The copy of the Stat Block it was placed with (see `statBlocks`), which later Library edits never change. */
  statBlockCopyId: string
  /** Its place in the numbering of its Stat Block's Tokens: Goblin 1, Goblin 2. */
  number: number
  name: string
  label: string
  /** Only one the DM picked; without, `tokenColour` gives its Stat Block's (ADR-0037). */
  colour?: string
  size: CreatureSize
  /** Map pixels: a Square centre, or the centre of the block it covers, unless placed Off-Grid. */
  centre: Point
  /** The Token Image (see `tokenImages`), copied from its Stat Block when placed. */
  imageId?: string
  hiddenFromPlayers: boolean
  /** Set when the DM hides its Health Description from players; lasts across Combats. */
  healthHidden?: true
  /**
   * Its Path (ADR-0026), from where the move started to `centre`. Live: an Unsent Change, dropped by a later drag and at
   * Send. Sent: the Path players see it travel, kept by later Sends that leave the Token there (see `sentPath`).
   */
  path?: TokenPath
}

/** A Path the DM planned. Its id is its own, so the same waypoints drawn again are another Path (format 30, #245). */
export interface TokenPath {
  id: string
  points: Point[]
}

/** A Stat Block as copied into the Project when a Token is placed: the Library's image path means nothing here. */
export type ProjectStatBlock = Omit<StatBlock, 'image'>

/**
 * Where the Table View rectangle is: its top-left corner in Squares from the Grid origin, its rotation and its Table Zoom.
 * The corner is on whole Squares at Table Scale (ADR 0003) and anywhere at other zoom levels (ADR 0009).
 */
export interface TableViewRectPosition {
  col: number
  row: number
  rotation: Rotation
  zoom: number
}

/**
 * The colour shown past the Map edge where a revealed Inverse Area reaches. Sampled from the Map edge unless the DM
 * picked it (`custom`).
 */
export interface Backdrop {
  colour: string
  custom?: true
}

/**
 * One image of the Map (ADR-0017), placed on the Grid by its own Calibration (in its image's pixels), a whole-Square
 * position and a turn: see mapPieces.ts.
 */
export interface MapPiece {
  id: string
  name: string
  imageId: string
  calibration: Calibration
  col: number
  row: number
  rotation: Rotation
}

/** A Map Piece image as imported. */
export interface StoredMapImage extends ImageSize {
  bytes: Uint8Array
  mime: string
}

/** A player character: a name, an optional colour and an optional Character Sheet, kept in the Project between Combats. */
export interface Pc {
  id: string
  name: string
  /** `#rrggbb` for its Turn Order Strip card (ADR-0027); unset: `DEFAULT_PC_COLOUR`. */
  colour?: string
  /** Its imported Character Sheet (#277), for the DM only. */
  sheet?: CharacterSheet
  /** What the DM tracks on that sheet (#413), for the DM only; unset when that is nothing. */
  tracking?: SheetTracking
}

/** A lair action the DM typed for the place itself, kept in the Project like PCs. */
export interface LairAction {
  id: string
  name: string
  text: string
  /** The Lair Actions or Stat Block it was added from (ADR-0031), heading its group in the Lair; unset when typed. */
  heading?: string
}

/**
 * One Map of the Project (ADR-0029): what the DM prepares on it. Undo covers it. Its Reveal State, Table View rectangle,
 * grid overlay and last Send are in its `MapLive`.
 */
export interface MapState {
  /** The id of its first image (a content hash), made unique within the Project. */
  id: string
  name: string
  /** The Grid, in Map pixels. */
  calibration: Calibration
  /** The Map's pieces in drawing order, the front one last; empty only on the blank Map of a Project not yet imported. */
  pieces: MapPiece[]
  areas: Area[]
  /** The Fog tool's strokes, in order (ADR-0030); unset: none, as in Projects saved before Clearings. */
  clearings?: ClearingStroke[]
  /** Unset: `DEFAULT_FOG_EDGE`, as in Projects saved before Fog Edges. */
  fogEdge?: FogEdge
  markers: EffectMarker[]
  /** Unset until the Map's pixels arrive to sample it from (see provideMapPixels). */
  backdrop?: Backdrop
  tokens: Token[]
  /**
   * Monster HP by Token id, for its Tokens whose HP the DM has changed; the others are on their Stat Block's HP. Kept
   * apart from `tokens` because the tracker is live: Send and Revert never touch it.
   */
  tokenHp: Record<string, Hp>
  /** Effect Markers whose duration ran out in this Combat, kept so Previous turn can bring them back (ADR-0013). Unset: none. */
  endedMarkers?: EffectMarker[]
  /** Its Note Pins (#317); unset: none. */
  pins?: NotePin[]
  /** Format 21's one Note pinned to the Map (#295): Session.load turns it into a Note Pin at the Map's centre. */
  notePath?: string
}

/** Everything undo/redo covers: every Map's prep edits and the Project's combat tracker (ADR-0029). */
export interface PrepState {
  /**
   * The Project's Maps, in the order of their tabs. A Project not yet imported holds one blank Map without Map Pieces,
   * which no view lists; importing replaces it.
   */
  maps: MapState[]
  /**
   * The Combat going on, or null (ADR-0013). Live like Effect Markers: never an Unsent Change, kept by Revert. It
   * belongs to the Project: its monster Combatants name Tokens on any of the Maps.
   */
  combat: Combat | null
  pcs: Pc[]
  /** The Project's own lair actions; they join the Lair of every Combat. */
  lairActions: LairAction[]
}

/**
 * One undo step. Prep edits record only `prep`; a Revert also records the Reveal State, Table View rectangle and
 * Table View window grid overlay it discarded, so undoing it brings those back too.
 */
export interface HistoryStep {
  prep: PrepState
  /**
   * The Map the step touched, which undoing or redoing it opens first (ADR-0029); null for a step on the Project's own
   * parts, such as Combat or the PCs, which leaves the open Map as it is.
   */
  mapId: string | null
  /** The Map open when the step was taken: opened instead when `mapId` is gone, as after undoing Add Map. */
  openMapId: string
  live?: LiveState
}

/** DM View state of one Map outside PrepState that Revert discards. */
export interface LiveState {
  revealedAreaIds: string[]
  tableViewRect: TableViewRectPosition
  gridOverlay: boolean
}

/**
 * One Map's state outside undo: its Reveal State, its Table View rectangle and Table View window grid overlay, and its last Send.
 * Kept for a deleted Map too, so undo brings it back as it was, and players keep seeing a deleted shown Map until the
 * next Send.
 */
export interface MapLive {
  /** Ids of revealed Areas. Kept out of PrepState so undo never re-hides anything. */
  revealed: Set<string>
  tableViewRect: TableViewRectPosition
  gridOverlay: boolean
  /** The Map's last Send, so its Unsent Changes are counted against it; null until it is first Sent. */
  sent: SentState | null
}

/**
 * What the Table View window shows: the shown Map's state at its last Send (ADR 0006). Effect Markers are not in it:
 * players always see the shown Map's current ones (ADR 0008).
 */
export interface SentState {
  calibration: Calibration
  pieces: MapPiece[]
  areas: Area[]
  revealedAreaIds: string[]
  /** Unset: none, as in Projects saved before Clearings. */
  clearings?: ClearingStroke[]
  /** Unset: `DEFAULT_FOG_EDGE`. */
  fogEdge?: FogEdge
  /** The Table View rectangle, under the old key the Project file keeps (#362). */
  viewport: TableViewRectPosition
  gridOverlay: boolean
  /** Unset when the Backdrop colour had not been sampled yet at that Send. */
  backdrop?: Backdrop
  tokens: Token[]
  /**
   * The Map's `tokenHp` at that Send, for the Wounds players see outside Combat; a Combatant's follows its live HP
   * (ADR-0013). Unset only before format 20 loads.
   */
  tokenHp?: Record<string, Hp>
  /** The Handouts players got at that Send (#319); unset: none. */
  handouts?: SentHandout[]
}

/**
 * A Handout as Sent: its Note Pin's id and Note (so Revert can bring back a removed pin; never sent to players), where
 * and how wide, and its content, the images by id (`Session.handoutImages`).
 */
export interface SentHandout {
  pinId: string
  path: string
  x: number
  y: number
  width: number
  /** Show HP and AC (#327); never sent to players. */
  stats?: true
  html: string | null
  images: string[]
}

/** A Map's `MapLive` as the Project file stores it. */
export interface SavedMapLive {
  revealedAreaIds: string[]
  viewport: TableViewRectPosition
  gridOverlay: boolean
  sent: SentState | null
}

/** The JSON part of a `.dndsplit` file (format 18, ADR-0029). */
export interface SavedState {
  projectName: string
  /** The Project's Notes folder, an absolute path, or null (format 21, #272). */
  notesFolder: string | null
  prep: PrepState
  /** Each Map's state outside undo, by Map id: every Map in `prep`, and the shown Map even when deleted. */
  mapLive: Record<string, SavedMapLive>
  openMapId: string
  /** The Map players see, or null while the Table View window is black. */
  shownMapId: string | null
  display: DisplaySettings
  /** The DM View's grid overlay; each Map keeps the Table View window's. */
  dmGridOverlay: boolean
  idCounter: number
  /** The Stat Block copies the Tokens were placed with, live and Sent, on every Map, by copy id. */
  statBlocks: Record<string, ProjectStatBlock>
  /** The Effect Markers of the shown Map as it was deleted, which players keep seeing until the next Send. */
  deletedShownMarkers?: EffectMarker[]
  /** The Recent Spells' names, most recent first (format 12). */
  recentSpells: string[]
  /**
   * A copy of every Custom Condition on a Combatant, once per name (format 16, ADR-0025). Written for other readers of
   * the file; on load the copy is taken from the Combatants' chips again. Each names the id of its uploaded Condition
   * Icon, if it has one (format 19, ADR-0032).
   */
  customConditions: CustomCondition[]
  /** The uploaded icon id replacing each 5e condition's built-in icon, for those on a Combatant (format 19). */
  fiveEIcons: Partial<Record<FiveECondition, string>>
  /** The Marker Textures the DM chose that its Effect Markers use: uploads (format 26, #286), built-in ones (format 28, #451). */
  markerTextures: ChosenMarkerTextures
  /** The Vault window and the Item windows (format 31, #401). */
  windowArrangement: WindowArrangement
}

/** Sets an optional list, or unsets it when empty, so "none" is always stored the same way. */
export function setOrUnset<O extends object, K extends keyof O>(owner: O, key: K, list: NonNullable<O[K]> & unknown[]) {
  if (list.length) owner[key] = list
  else delete owner[key]
}

/**
 * What an area file may use of Session (ADR-0034). `prep` and `openMap` are functions because undo replaces the state
 * they return. It holds only what Session itself keeps: the Project state, ids, dice, the Effect Marker drag and the
 * Token pools outside undo, plus `dropForgottenIcon` until the Condition Icons move out of Session.
 */
export interface SessionContext {
  prep(): PrepState
  openMap(): MapState
  newId(prefix: string): string
  rollD20(): number
  dropForgottenIcon(key: string): void
  drag: MarkerDrag
  /** The Stat Block copies Tokens were placed with, by copy id (see `Token.statBlockCopyId`). Never replaced. */
  statBlocks: Map<string, ProjectStatBlock>
  /** Token Images by id. Never replaced. */
  tokenImages: Map<string, Uint8Array>
}

/**
 * The Effect Marker the DM is dragging, as players see it (ADR 0008): transient, kept out of PrepState, Unsent Changes,
 * the DM View model and the saved Project.
 */
export interface MarkerDrag {
  /** The dragged marker as players see it, or null. */
  shown: EffectMarker | null
  /**
   * The id a dragged-out Effect Marker is shown to players with, and that `addEffectMarker` then gives it, so
   * releasing the drag does not fade it out and back in. Taken from the id counter when first needed; kept until a
   * marker is placed, so a cancelled drag and the next one share it.
   */
  reservedId: string | null
}

/** The Effect Markers on every Map. */
export function allMarkers(prep: PrepState): EffectMarker[] {
  return prep.maps.flatMap((m) => m.markers)
}

/** Every Effect Marker a Project file holds: on every Map, those Previous turn can bring back, and a deleted shown Map's. */
export function storedMarkers({ prep, deletedShownMarkers }: { prep: PrepState; deletedShownMarkers?: EffectMarker[] | null }): EffectMarker[] {
  return [...allMarkers(prep), ...prep.maps.flatMap((m) => m.endedMarkers ?? []), ...(deletedShownMarkers ?? [])]
}

/** The Map an Effect Marker is on. */
export function mapOfMarker(prep: PrepState, id: string): MapState | undefined {
  return prep.maps.find((m) => m.markers.some((x) => x.id === id))
}

/** A Token on any Map: Combat carries across Maps, so a Combatant's Token may be on another (ADR-0029). */
export function anyToken(prep: PrepState, id: string): Token {
  const token = mapOfToken(prep, id)?.tokens.find((t) => t.id === id)
  if (!token) throw new Error(`No Token with id ${id}`)
  return token
}

/** The Map a Token is on. */
export function mapOfToken(prep: PrepState, id: string): MapState | undefined {
  return prep.maps.find((m) => m.tokens.some((t) => t.id === id))
}

export function statBlockOf(ctx: SessionContext, t: Token): ProjectStatBlock {
  // Every Token's copy is kept while the Project is open, and loading checks the file has it.
  const statBlock = ctx.statBlocks.get(t.statBlockCopyId)
  if (!statBlock) throw new Error(`No Stat Block for the Token ${t.name}`)
  return statBlock
}

/** A Token's HP: as the DM set it, else its Stat Block's. */
export function tokenHp(ctx: SessionContext, t: Token): Hp {
  const fromStatBlock = statBlockOf(ctx, t).hp
  return mapOfToken(ctx.prep(), t.id)?.tokenHp[t.id] ?? { current: fromStatBlock, max: fromStatBlock, temp: 0 }
}
