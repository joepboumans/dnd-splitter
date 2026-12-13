import { circleOverlapsClearings, validStroke } from './clearings'
import { changedFogEdge, DEFAULT_FOG_EDGE, storedFogEdge } from './fogEdge'
import { addEdgeSums, emptyEdgeSums, isBackdropColour, sumsColour } from './backdrop'
import {
  applyHpChange,
  dexModifier,
  initiativeModifier,
  healthDescription,
  LAIR_INITIATIVE,
  DEFAULT_PC_COLOUR,
  LAIR_NAME,
  nextTurn,
  inGivenOrder,
  placeByInitiative,
  previousTurn,
  refreshAtTurnStart,
  sortByInitiative,
  activeCombatant,
  combatantGroup,
  type Combat,
  type Combatant,
  type CombatGroup,
  type HealthDescription,
  type Hp,
  type LairCombatant,
  type MonsterCombatant,
  type PcCombatant,
} from './combat'
import { moveBlock } from './dragOrder'
import { addMove, stepMovement, takingTurn } from './movement'
import { contentId, mapImageId } from './contentId'
import { concentrationLabel, concentrationOf, concentrationSaveDc, oneMarkEach, withoutOffersOf, withoutSaves, type Concentration, type ConcentrationNotice } from './concentration'
import { clampConditionIconSize, conditionIconId, conditionIconKey, conditionIconTargets, conditionLabel, conditionName, customConditionKey, FIVE_E_CONDITIONS, fiveELabel, isFiveECondition, playerCondition, type Condition, type ConditionIconTarget, type CustomCondition, type FiveECondition } from './conditions'
import { parseDd2vtt } from './dd2vtt'
import { PingList, pointClearOfFog } from './ping'
import { effectMarkerView, isMarkerChange, normaliseRotation } from './effectMarkers'
import { fromSquares, normaliseCalibration, snapToGrid, snapToHalfSquare, toSquares, type SquarePosition } from './grid'
import { isWebp, readImageInfo } from './imageInfo'
import { readProjectFile, writeProjectFile } from './projectFile'
import { withRecentSpell } from './spells'
import { groupMembers, groupSummary, placeAfterGroup, placeGroupByInitiative, rollGroupInitiative, tidyGroups } from './groups'
import { boundaryAfter, stepTurnEnds, turnsLeft, type TurnBoundary } from './turnExpiry'
import { calibrationFromMapSize } from './mapSize'
import { frontPieceAt, mapToPiece, pieceBounds, pieceOrigin, pieceScale, pieceToMap, placeCentredAt, placeRightOf, unionRect, type ImageSize } from './mapPieces'
import { clampZoom, fitMapZoom, isTableScale, minPlayerZoom } from './playerZoom'
import { pixelsPerInch } from './tableScale'
import { STRIP_SIZES } from './stripSize'
import { STRIP_EDGES, stripEdgeOf } from './turnOrderStrip'
import { DEFAULT_TOKEN_COLOUR, isOnGrid, snapTokenCentre, tokenClearOfFog, tokenLabel, tokenSquares } from './tokens'
import type { CreatureSize, StatBlock } from './library'
import type {
  AreaView,
  Calibration,
  CombatantView,
  CombatView,
  GroupSpec,
  PingTarget,
  PingView,
  GroupView,
  EndedView,
  Command,
  LairView,
  TurnDuration,
  ConditionView,
  ConcentrationView,
  ConcentrationNoticeView,
  PlayerConditionView,
  StripConditionView,
  ClearingStroke,
  CommandResult,
  DisplaySettings,
  DmScreenModel,
  FogEdge,
  MapTabView,
  EffectDuration,
  EffectKind,
  EffectMarkerChanges,
  EffectMarkerExpiry,
  EffectMarkerInput,
  EffectMarkerView,
  HealthMark,
  InProgressEffectMarker,
  MapInfo,
  MapPieceView,
  MapPixels,
  PlayerScreenModel,
  PlayerTokenView,
  PlayerViewportView,
  Point,
  Rect,
  Rotation,
  ShapeInput,
  StripCombatantView,
  StripGroupView,
  TokenChanges,
  TokenConditionMark,
  TokenView,
  TurnOrderStripView,
  UnsentChanges,
} from './types'

export const DEFAULT_DISPLAY: DisplaySettings = { diagonalCm: 58, widthPx: 1920, heightPx: 1080 }
export const DEFAULT_CALIBRATION: Calibration = { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 }

interface Shape {
  id: string
  kind: ShapeInput['kind']
  /** Corners in Map pixels, already snapped to the Grid. */
  points: Point[]
}

interface Area {
  id: string
  name: string
  shapes: Shape[]
  /** Set only on an Inverse Area, so Areas saved before Inverse Areas existed read as normal ones. */
  inverse?: true
}

interface EffectMarker {
  id: string
  kind: EffectKind
  origin: Point
  sizeFt: number
  widthFt: number
  rotation: number
  colour: string
  label: string
  hiddenFromPlayers: boolean
  /** Set when it ends with a turn in Combat (ADR-0013); saved Projects from before have none. */
  expiry?: EffectMarkerExpiry
  /** The Token whose spell or feature placed it, when its duration named one: offered for removal when its Concentrating ends. */
  casterTokenId?: string
}

/** A monster or NPC on the Map (ADR-0010). */
interface Token {
  id: string
  /** The Library Stat Block it was placed from; Tokens are numbered per Library Stat Block. */
  statBlockId: string
  /** The copy of the Stat Block it was placed with (see `statBlocks`), which later Library edits never change. */
  statBlockCopyId: string
  /** Its place in the numbering of its Stat Block's Tokens: Goblin 1, Goblin 2. */
  number: number
  name: string
  label: string
  colour: string
  size: CreatureSize
  /** Map pixels: a Square centre, or the centre of the block it covers, unless placed Off-Grid. */
  centre: Point
  /** The Token Image (see `tokenImages`), copied from its Stat Block when placed. */
  imageId?: string
  hiddenFromPlayers: boolean
  /**
   * Its Path (ADR-0026), from where the move started to `centre`. Live: an Unsent Change, dropped by a later drag and at
   * Send. Sent: the Path that Send moved it along, which players see it travel.
   */
  path?: Point[]
}

/** A Stat Block as copied into the Project when a Token is placed: the Library's image path means nothing here. */
type ProjectStatBlock = Omit<StatBlock, 'image'>

const MAX_UNDO_STEPS = 500

/**
 * Where the Player Viewport is: its top-left corner in Squares from the Grid origin, its rotation and its Player Zoom.
 * The corner is on whole Squares at Table Scale (ADR 0003) and anywhere at other zoom levels (ADR 0009).
 */
interface ViewportPosition {
  col: number
  row: number
  rotation: Rotation
  zoom: number
}

/**
 * How Session treats each Command. A Record, so a new Command does not compile until it says how it is handled here.
 *
 * `undo`: whether it is a prep edit that goes through undo/redo, and which Map its undo step touches:
 * - `none`: not undoable.
 * - `openMap`: the open Map.
 * - `project`: a Project part (Combat, PCs, lair actions, the Map list), so undoing it leaves the open Map open.
 * - `itsMap`: a Map the command names or finds, which may not be the open one (see `touchedMap`).
 *
 * `endsMarkerDrag`: an in-progress Effect Marker is out of date afterwards: the command commits or discards the drag,
 * or changes which Effect Markers exist. Clearing it here, rather than waiting for the DM Screen to say so, means a
 * commit and its "stop showing the drag" can never reach the Player Screen in the wrong order. It is cleared only once
 * the command has succeeded: a refused commit changes nothing, and the DM Screen then cancels the drag itself.
 */
interface CommandTraits {
  undo: 'none' | 'openMap' | 'project' | 'itsMap'
  endsMarkerDrag?: true
}

const COMMAND_TRAITS: Record<Command['type'], CommandTraits> = {
  importImageMap: { undo: 'none', endsMarkerDrag: true },
  importDd2vtt: { undo: 'none', endsMarkerDrag: true },
  addMap: { undo: 'itsMap', endsMarkerDrag: true },
  renameMap: { undo: 'project' },
  reorderMaps: { undo: 'project' },
  removeMap: { undo: 'itsMap', endsMarkerDrag: true },
  openMap: { undo: 'none', endsMarkerDrag: true },
  addMapPiece: { undo: 'openMap' },
  moveMapPiece: { undo: 'openMap' },
  turnMapPiece: { undo: 'openMap' },
  reorderMapPiece: { undo: 'openMap' },
  removeMapPiece: { undo: 'openMap' },
  setCalibration: { undo: 'openMap' },
  calibrateFromCorners: { undo: 'openMap' },
  calibrateFromMapSize: { undo: 'openMap' },
  addArea: { undo: 'openMap' },
  renameArea: { undo: 'openMap' },
  removeArea: { undo: 'openMap' },
  setAreaInverse: { undo: 'openMap' },
  addShape: { undo: 'openMap' },
  replaceShape: { undo: 'openMap' },
  moveShapeCorner: { undo: 'openMap' },
  removeShape: { undo: 'openMap' },
  setRevealed: { undo: 'none' },
  addClearingStroke: { undo: 'openMap' },
  fogEverything: { undo: 'openMap' },
  setFogEdge: { undo: 'openMap' },
  addEffectMarker: { undo: 'openMap', endsMarkerDrag: true },
  updateEffectMarker: { undo: 'openMap', endsMarkerDrag: true },
  removeEffectMarker: { undo: 'itsMap', endsMarkerDrag: true },
  showInProgressEffectMarker: { undo: 'none' },
  ping: { undo: 'none' },
  addToken: { undo: 'openMap' },
  moveToken: { undo: 'openMap' },
  moveTokenAlongPath: { undo: 'openMap' },
  moveTokenToMap: { undo: 'itsMap' },
  nudge: { undo: 'openMap', endsMarkerDrag: true },
  updateToken: { undo: 'openMap' },
  removeToken: { undo: 'openMap' },
  movePlayerViewport: { undo: 'none' },
  rotatePlayerViewport: { undo: 'none' },
  centrePlayerViewport: { undo: 'none' },
  zoomPlayerViewport: { undo: 'none' },
  fitPlayerViewportToMap: { undo: 'none' },
  setDisplay: { undo: 'none' },
  setGridOverlay: { undo: 'none' },
  addRecentSpell: { undo: 'none' },
  setBackdropColour: { undo: 'openMap' },
  resetBackdropColour: { undo: 'openMap' },
  provideMapPixels: { undo: 'none' },
  // Combat (ADR-0013): every tracker change shares the one Undo history.
  startCombat: { undo: 'project' },
  endCombat: { undo: 'project' },
  addToCombat: { undo: 'project' },
  removeCombatant: { undo: 'project' },
  setInitiative: { undo: 'project' },
  moveCombatant: { undo: 'project' },
  moveGroup: { undo: 'project' },
  nextTurn: { undo: 'project' },
  previousTurn: { undo: 'project' },
  groupCombatants: { undo: 'project' },
  joinGroup: { undo: 'project' },
  leaveGroup: { undo: 'project' },
  ungroup: { undo: 'project' },
  renameGroup: { undo: 'project' },
  changeHp: { undo: 'itsMap' },
  setHp: { undo: 'itsMap' },
  setHealthHidden: { undo: 'project' },
  setFriendly: { undo: 'project' },
  setGroupFriendly: { undo: 'project' },
  addPc: { undo: 'project' },
  renamePc: { undo: 'project' },
  setPcColour: { undo: 'project' },
  removePc: { undo: 'project' },
  setReactionUsed: { undo: 'project' },
  setLegendaryActionsUsed: { undo: 'project' },
  setLairUsed: { undo: 'project' },
  addLairAction: { undo: 'project' },
  addLairActions: { undo: 'project' },
  updateLairAction: { undo: 'project' },
  removeLairAction: { undo: 'project' },
  addCondition: { undo: 'project' },
  removeCondition: { undo: 'project' },
  setConditionDuration: { undo: 'project' },
  setConcentration: { undo: 'project' },
  clearConcentration: { undo: 'project' },
  setConcentrationDuration: { undo: 'project' },
  loseConcentration: { undo: 'project' },
  dismissConcentrationNotice: { undo: 'project' },
  send: { undo: 'none' },
  blackOutPlayerScreen: { undo: 'none', endsMarkerDrag: true },
  revert: { undo: 'none' },
  undo: { undo: 'none', endsMarkerDrag: true },
  redo: { undo: 'none', endsMarkerDrag: true },
}

export const DEFAULT_MARKER_COLOUR = '#ff7a1a'

/**
 * The colour shown past the Map edge where a revealed Inverse Area reaches. Sampled from the Map edge unless the DM
 * picked it (`custom`).
 */
interface Backdrop {
  colour: string
  custom?: true
}

/**
 * One image of the Map (ADR-0017), placed on the Grid by its own Calibration (in its image's pixels), a whole-Square
 * position and a turn: see mapPieces.ts.
 */
interface MapPiece {
  id: string
  name: string
  imageId: string
  calibration: Calibration
  col: number
  row: number
  rotation: Rotation
}

/** A Map Piece image as imported. */
interface StoredMapImage extends ImageSize {
  bytes: Uint8Array
  mime: string
}

/** A player character: a name and an optional colour, kept in the Project between Combats. */
interface Pc {
  id: string
  name: string
  /** `#rrggbb` for its Turn Order Strip card (ADR-0027); unset: `DEFAULT_PC_COLOUR`. */
  colour?: string
}

/** A lair action the DM typed for the place itself, kept in the Project like PCs. */
interface LairAction {
  id: string
  name: string
  text: string
  /** The Lair Actions or Stat Block it was added from (ADR-0031), heading its group in the Lair; unset when typed. */
  heading?: string
}

/**
 * One Map of the Project (ADR-0029): what the DM prepares on it. Undo covers it. Its Reveal State, Player Viewport,
 * grid overlay and last Send are in its `MapLive`.
 */
interface MapState {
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
}

/** Everything undo/redo covers: every Map's prep edits and the Project's combat tracker (ADR-0029). */
interface PrepState {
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
 * One undo step. Prep edits record only `prep`; a Revert also records the Reveal State, Player Viewport and
 * Player Screen grid overlay it discarded, so undoing it brings those back too.
 */
interface HistoryStep {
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

/** DM Screen state of one Map outside PrepState that Revert discards. */
interface LiveState {
  revealedAreaIds: string[]
  viewport: ViewportPosition
  gridOverlay: boolean
}

/**
 * One Map's state outside undo: its Reveal State, its Player Viewport and Player Screen grid overlay, and its last Send.
 * Kept for a deleted Map too, so undo brings it back as it was, and players keep seeing a deleted shown Map until the
 * next Send.
 */
interface MapLive {
  /** Ids of revealed Areas. Kept out of PrepState so undo never re-hides anything. */
  revealed: Set<string>
  viewport: ViewportPosition
  gridOverlay: boolean
  /** The Map's last Send, so its Unsent Changes are counted against it; null until it is first Sent. */
  sent: SentState | null
}

/**
 * What the Player Screen shows: the shown Map's state at its last Send (ADR 0006). Effect Markers are not in it:
 * players always see the shown Map's current ones (ADR 0008).
 */
interface SentState {
  calibration: Calibration
  pieces: MapPiece[]
  areas: Area[]
  revealedAreaIds: string[]
  /** Unset: none, as in Projects saved before Clearings. */
  clearings?: ClearingStroke[]
  /** Unset: `DEFAULT_FOG_EDGE`. */
  fogEdge?: FogEdge
  viewport: ViewportPosition
  gridOverlay: boolean
  /** Unset when the Backdrop colour had not been sampled yet at that Send. */
  backdrop?: Backdrop
  tokens: Token[]
}

/** A Map's `MapLive` as the Project file stores it. */
interface SavedMapLive {
  revealedAreaIds: string[]
  viewport: ViewportPosition
  gridOverlay: boolean
  sent: SentState | null
}

/** The JSON part of a `.dndsplit` file (format 18, ADR-0029). */
interface SavedState {
  projectName: string
  prep: PrepState
  /** Each Map's state outside undo, by Map id: every Map in `prep`, and the shown Map even when deleted. */
  mapLive: Record<string, SavedMapLive>
  openMapId: string
  /** The Map players see, or null while the Player Screen is black. */
  shownMapId: string | null
  display: DisplaySettings
  /** The DM Screen's grid overlay; each Map keeps the Player Screen's. */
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
}

export interface SessionOptions {
  /** Rolls a d20 for monster initiative; a test can hand in fixed rolls. */
  rollD20?: () => number
  /** The wall-clock time in ms, which Pings start at and run out by; a test can hand in its own clock. */
  now?: () => number
}

const rollD20 = () => 1 + Math.floor(Math.random() * 20)

/** The id of the blank Map a Project holds before its first import. */
const BLANK_MAP_ID = ''

export class Session {
  private readonly rollD20: () => number

  private readonly now: () => number

  constructor(options: SessionOptions = {}) {
    this.rollD20 = options.rollD20 ?? rollD20
    this.now = options.now ?? Date.now
    this.pings = new PingList(this.now)
  }

  private projectName = 'Untitled'
  /**
   * Map Piece images by id, a content hash, for every Map. Kept out of PrepState so undo never copies image bytes;
   * only ever added to while the Project is open, so undo and Revert can always bring back a removed Map Piece or Map.
   * Saving drops the unused.
   */
  private mapImages = new Map<string, StoredMapImage>()
  private prep: PrepState = emptyPrep()
  /** The Map the DM Screen shows and edits (ADR-0029); every Map-level command acts on it. */
  private openMapId = BLANK_MAP_ID
  /** The Map players see: the one last Sent, or null while the Player Screen is black. May have been deleted since. */
  private shownMapId: string | null = null
  /**
   * The Effect Markers the shown Map had when it left the Project (deleted, or its adding undone), which players keep
   * seeing until the next Send; null while the shown Map is in the Project. Kept out of undo, like the Sent states.
   */
  private deletedShownMarkers: EffectMarker[] | null = null
  /** Each Map's Reveal State, Player Viewport, player grid overlay and last Send, by Map id (see `MapLive`). */
  private mapLive = new Map<string, MapLive>([[BLANK_MAP_ID, newLive()]])
  private display: DisplaySettings = { ...DEFAULT_DISPLAY }
  /** The DM Screen's grid overlay, the same on every Map. */
  private dmGridOverlay = true
  private idCounter = 0
  /**
   * The Effect Marker the DM is dragging, as players see it (ADR 0008), or null. Transient: kept out of PrepState,
   * Unsent Changes, the DM Screen model and the saved Project.
   */
  private inProgress: EffectMarker | null = null
  /**
   * The id a dragged-out Effect Marker is shown to players with, and that `addEffectMarker` then gives it, so
   * releasing the drag does not fade it out and back in. Taken from the id counter when first needed; kept until a
   * marker is placed, so a cancelled drag and the next one share it.
   */
  private reservedMarkerId: string | null = null
  /** Map Piece images' pixels by image id, for sampling the Backdrop colour; provided by the DM Screen, never saved. */
  private mapPixels = new Map<string, MapPixels>()
  /**
   * Token Images by id, a content hash, one pool for every Map. Kept out of PrepState so undo never copies image bytes;
   * only ever added to while the Project is open, so undo can always bring back a Token's image. Saving drops the
   * unused ones.
   */
  private tokenImages = new Map<string, Uint8Array>()
  /**
   * The Stat Block copies Tokens were placed with, by copy id, a content hash, one pool for every Map: Tokens placed
   * from the same unchanged Stat Block share one copy, and editing it in the Library makes a new copy for the Tokens
   * placed after. Kept out of PrepState for the same reason as `tokenImages`: undo never loses the Stat Block of a
   * Token that Revert or redo can bring back.
   */
  private statBlocks = new Map<string, ProjectStatBlock>()
  /**
   * Uploaded Condition Icons (ADR-0032): their 128 px WebP bytes by id, and the icon each target uses, by
   * `conditionIconKey`: the Library's on this computer, which win, and the opened Project's own. Never changed by undo;
   * saving keeps those in use.
   */
  private conditionIcons = new Map<string, Uint8Array>()
  private libraryIcons = new Map<string, string>()
  private projectIcons = new Map<string, string>()
  /** Keys of removed Custom Conditions whose chips keep their image until the name is added with none left. */
  private forgottenIcons = new Set<string>()
  /** Names of the Spells most recently placed from the Spell search, most recent first. Kept out of undo. */
  private recentSpells: string[] = []
  /** The running Pings: kept out of PrepState, undo, Revert and the saved Project. */
  private readonly pings: PingList

  private undoStack: HistoryStep[] = []
  private redoStack: HistoryStep[] = []
  /** The selection the last command nudged, while a run of arrow-key moves goes on; any other command ends the run. */
  private nudgeRun: string | null = null

  /** The open Map's state (ADR-0029): its Map Pieces, Areas, Tokens and Effect Markers. */
  private get openMapState(): MapState {
    return this.prep.maps.find((m) => m.id === this.openMapId)!
  }

  private get openFogEdge(): FogEdge {
    return this.openMapState.fogEdge ?? DEFAULT_FOG_EDGE
  }

  /** The open Map's state outside undo. */
  private get view(): MapLive {
    return this.liveOf(this.openMapId)
  }

  private liveOf(mapId: string): MapLive {
    let live = this.mapLive.get(mapId)
    if (!live) this.mapLive.set(mapId, (live = newLive()))
    return live
  }

  /** Whether a Map was imported: before that the Project holds only its blank Map. */
  private hasMaps(): boolean {
    return this.prep.maps[0].pieces.length > 0
  }

  private mapById(id: string): MapState {
    const map = this.hasMaps() ? this.prep.maps.find((m) => m.id === id) : undefined
    if (!map) throw new Error(`No Map with id ${id}`)
    return map
  }

  /** The last Send of the shown Map: what the Player Screen shows, or null while it is black. */
  private shownSent(): SentState | null {
    return this.shownMapId === null ? null : (this.mapLive.get(this.shownMapId)?.sent ?? null)
  }

  private mapTab(map: MapState): MapTabView {
    const inCombat = new Set(this.prep.combat?.combatants.flatMap((c) => (c.kind === 'monster' ? [c.tokenId] : [])))
    const inCombatCount = map.tokens.filter((t) => inCombat.has(t.id)).length
    return { id: map.id, name: map.name, tokenCount: map.tokens.length, areaCount: map.areas.length, inCombatCount }
  }

  /** The shown Map, unless the Player Screen is black or the shown Map was deleted since. */
  private shownMap(): MapState | undefined {
    return this.prep.maps.find((m) => m.id === this.shownMapId)
  }

  /** Once the shown Map leaves the Project, players keep the Effect Markers it had then until the next Send. */
  private keepDeletedShownMarkers(shownBefore: MapState | undefined) {
    if (this.shownMapId === null || this.shownMap()) this.deletedShownMarkers = null
    else if (shownBefore?.id === this.shownMapId) this.deletedShownMarkers = structuredClone(shownBefore.markers)
  }

  /** Applies one command. A command that throws leaves the Project unchanged. */
  dispatch(command: Command): CommandResult {
    const run = command.type === 'nudge' ? nudgeKey(command) : null
    const continuesRun = run !== null && run === this.nudgeRun
    this.nudgeRun = null
    const shownBefore = this.shownMap()
    const result = this.run(command, continuesRun)
    this.keepDeletedShownMarkers(shownBefore)
    this.nudgeRun = run
    if (COMMAND_TRAITS[command.type].endsMarkerDrag) this.inProgress = null
    this.markShownCards()
    return result
  }

  /** `continuesRun`: the command is one more nudge in a run, so it joins the run's undo step. */
  private run(input: Command, continuesRun = false): CommandResult {
    if (input.type === 'undo') return this.stepHistory(this.undoStack, this.redoStack)
    if (input.type === 'redo') return this.stepHistory(this.redoStack, this.undoStack)
    if (input.type === 'revert') return this.revert()
    // Importing into a Project that has Maps adds one (ADR-0029) rather than starting over.
    const command: Command =
      (input.type === 'importImageMap' || input.type === 'importDd2vtt') && this.hasMaps()
        ? { type: 'addMap', bytes: input.bytes, format: input.type === 'importDd2vtt' ? 'dd2vtt' : 'image', ...(input.name !== undefined ? { name: input.name } : {}) }
        : input
    if (COMMAND_TRAITS[command.type].undo === 'none') return this.apply(command)
    // A Fog Edge that stays what it is makes no undo step, so Redo is kept.
    if (command.type === 'setFogEdge' && sameJson(changedFogEdge(this.openFogEdge, command.changes), this.openFogEdge)) return {}

    const before = structuredClone(this.prep)
    const openBefore = this.openMapId
    const touched = this.touchedMap(command)
    let result: CommandResult
    try {
      this.clearNewMarks(command)
      result = this.apply(command)
    } catch (error) {
      this.prep = before
      this.openMapId = openBefore
      throw error
    }
    // Add Map touches the Map it adds, which only exists now.
    if (!continuesRun) this.pushUndo({ prep: before, mapId: command.type === 'addMap' ? this.openMapId : touched, openMapId: openBefore })
    return result
  }

  /** The Map an edit is about to touch, for its undo step (see `HistoryStep.mapId`). */
  private touchedMap(command: Command): string | null {
    if (command.type === 'removeMap') return command.mapId
    // Move to Map touches both Maps; undoing it opens the one the Token left.
    if (command.type === 'changeHp' || command.type === 'setHp' || command.type === 'moveTokenToMap') return this.mapOfToken(command.tokenId)?.id ?? null
    if (command.type === 'removeEffectMarker') return this.mapOfMarker(command.markerId)?.id ?? this.openMapId
    return COMMAND_TRAITS[command.type].undo === 'project' ? null : this.openMapId
  }

  /** A monster that joined by itself (ADR-0015) stops being marked new once the DM changes it or its Token. */
  private clearNewMarks(command: Command) {
    const combat = this.prep.combat
    if (!combat) return
    const { combatantIds, tokenIds } = changedCombatants(command, combat)
    for (const c of combat.combatants) {
      if (c.kind === 'monster' && c.isNew && (combatantIds.includes(c.id) || tokenIds.includes(c.tokenId))) delete c.isNew
    }
  }

  private pushUndo(step: HistoryStep) {
    this.undoStack.push(step)
    if (this.undoStack.length > MAX_UNDO_STEPS) this.undoStack.shift()
    this.redoStack = []
  }

  /**
   * Discards exactly the open Map's Unsent Changes, as one undo step, so the DM Screen shows players' view of it again.
   * Area names, which players never see, and Effect Markers, which players already see as they are (ADR 0008), stay as
   * they are. Does nothing before the Map's first Send or when nothing of it is unsent.
   */
  private revert(): CommandResult {
    const sent = this.view.sent
    const unsent = this.unsentChanges()
    if (!sent || unsent.count - (unsent.otherMapShown ? 1 : 0) === 0) return {}
    const map = this.openMapState
    const before: HistoryStep = { prep: structuredClone(this.prep), mapId: map.id, openMapId: map.id, live: this.liveState(map.id) }
    const reverted: MapState = structuredClone({
      id: map.id,
      name: map.name,
      calibration: sent.calibration,
      pieces: sent.pieces,
      areas: revertedAreas(map.areas, sent.areas),
      ...(sent.clearings ? { clearings: sent.clearings } : {}),
      ...(sent.fogEdge ? { fogEdge: sent.fogEdge } : {}),
      markers: map.markers,
      ...(sent.backdrop ? { backdrop: sent.backdrop } : {}),
      tokens: revertedTokens(map.tokens, sent.tokens),
      // The tracker is live (ADR-0013), so Revert leaves HP, and the Combat less any Combatant whose Token is gone again.
      tokenHp: map.tokenHp,
    })
    this.prep.maps = this.prep.maps.map((m) => (m === map ? reverted : m))
    this.restoreLive(map.id, { revealedAreaIds: [...sent.revealedAreaIds], viewport: { ...sent.viewport }, gridOverlay: sent.gridOverlay })
    this.dropCombatantsWithoutTokens()
    this.pushUndo(before)
    return {}
  }

  private liveState(mapId: string): LiveState {
    const live = this.liveOf(mapId)
    return { revealedAreaIds: [...live.revealed], viewport: { ...live.viewport }, gridOverlay: live.gridOverlay }
  }

  private restoreLive(mapId: string, state: LiveState) {
    const live = this.liveOf(mapId)
    live.revealed = new Set(state.revealedAreaIds)
    live.viewport = { ...state.viewport }
    live.gridOverlay = state.gridOverlay
  }

  /** Serialises the Project to `.dndsplit` bytes. Undo history is not saved. */
  save(): Uint8Array {
    const saved = (id: string, map: MapState | undefined): SavedMapLive => {
      const live = this.liveOf(id)
      const revealedAreaIds = [...live.revealed].filter((a) => map?.areas.some((x) => x.id === a))
      return { revealedAreaIds, viewport: { ...live.viewport }, gridOverlay: live.gridOverlay, sent: live.sent }
    }
    const mapLive: Record<string, SavedMapLive> = {}
    for (const map of this.prep.maps) mapLive[map.id] = saved(map.id, map)
    if (this.shownMapId !== null && !mapLive[this.shownMapId]) mapLive[this.shownMapId] = saved(this.shownMapId, undefined)
    const state: SavedState = {
      projectName: this.projectName,
      prep: this.prep,
      mapLive,
      openMapId: this.openMapId,
      shownMapId: this.shownMapId,
      display: this.display,
      dmGridOverlay: this.dmGridOverlay,
      idCounter: this.idCounter,
      statBlocks: {},
      recentSpells: [...this.recentSpells],
      customConditions: this.customConditions(),
      fiveEIcons: {},
      ...(this.deletedShownMarkers ? { deletedShownMarkers: this.deletedShownMarkers } : {}),
    }
    const sents = Object.values(mapLive).flatMap((l) => (l.sent ? [l.sent] : []))
    // Only what a Token uses is saved: Stat Blocks of deleted Tokens and images no Token shows any more are dropped.
    const tokens = [...this.prep.maps.flatMap((m) => m.tokens), ...sents.flatMap((s) => s.tokens)]
    for (const { statBlockCopyId } of tokens) state.statBlocks[statBlockCopyId] = this.statBlocks.get(statBlockCopyId)!
    const tokenImages: Record<string, Uint8Array> = {}
    for (const { imageId } of tokens) {
      const bytes = imageId && this.tokenImages.get(imageId)
      if (bytes) tokenImages[imageId] = bytes
    }
    const mapImages: Record<string, StoredMapImage> = {}
    for (const { imageId } of [...this.prep.maps.flatMap((m) => m.pieces), ...sents.flatMap((s) => s.pieces)]) mapImages[imageId] = this.mapImages.get(imageId)!
    // Only the uploaded Condition Icons a Combatant uses now are saved (ADR-0032).
    const conditionIcons: Record<string, Uint8Array> = {}
    for (const c of this.prep.combat?.conditions ?? []) {
      const target = playerCondition(c)
      const icon = target && this.iconOf(target)
      if (!icon) continue
      conditionIcons[icon] = this.conditionIcons.get(icon)!
      if (target.kind === '5e') state.fiveEIcons[target.condition] = icon
    }
    return writeProjectFile(state, mapImages, tokenImages, conditionIcons)
  }

  static load(bytes: Uint8Array, options: SessionOptions = {}): Session {
    const { state, mapImages, tokenImages, conditionIcons } = readProjectFile<SavedState>(bytes)
    const session = new Session(options)
    for (const [id, image] of Object.entries(mapImages)) session.mapImages.set(id, { ...readImageInfo(image), bytes: image })
    const sents = Object.values(state.mapLive).flatMap((l) => (l.sent ? [l.sent] : []))
    for (const piece of [...state.prep.maps.flatMap((m) => m.pieces), ...sents.flatMap((s) => s.pieces)]) {
      if (!session.mapImages.has(piece.imageId)) throw new Error(`Project file is missing the image of Map Piece ${piece.name}`)
    }
    for (const map of [...state.prep.maps, ...sents]) if (map.fogEdge !== undefined) map.fogEdge = storedFogEdge(map.fogEdge)
    session.projectName = state.projectName
    session.prep = state.prep
    session.openMapId = state.prep.maps.some((m) => m.id === state.openMapId) ? state.openMapId : state.prep.maps[0].id
    session.shownMapId = state.shownMapId
    session.deletedShownMarkers = state.deletedShownMarkers ?? null
    session.mapLive = new Map(
      Object.entries(state.mapLive).map(([id, l]) => [id, { revealed: new Set(l.revealedAreaIds), viewport: { ...l.viewport }, gridOverlay: l.gridOverlay, sent: l.sent }]),
    )
    // A hand-edited or damaged file's Condition Icon size is kept in range, or dropped for the default.
    const { conditionIconSize: iconSize, ...display } = state.display
    session.display = Number.isFinite(iconSize) ? { ...display, conditionIconSize: clampConditionIconSize(iconSize!) } : display
    session.dmGridOverlay = state.dmGridOverlay
    session.idCounter = state.idCounter
    session.tokenImages = new Map(Object.entries(tokenImages))
    session.statBlocks = new Map(Object.entries(state.statBlocks))
    session.recentSpells = [...state.recentSpells]
    // An icon whose image is missing from the file falls back to the built-in icon or the two letters.
    for (const { target, icon } of conditionIconTargets(state.customConditions, state.fiveEIcons)) {
      const image = conditionIcons[icon]
      if (image) session.projectIcons.set(conditionIconKey(target), session.keepIconImage(image))
    }
    for (const t of [...session.prep.maps.flatMap((m) => m.tokens), ...sents.flatMap((s) => s.tokens)]) {
      if (!session.statBlocks.has(t.statBlockCopyId)) throw new Error(`Project file is missing the Stat Block of ${t.name}`)
      // A Token whose image is missing from the file is drawn as a plain circle.
      if (t.imageId && !session.tokenImages.has(t.imageId)) delete t.imageId
    }
    session.markShownCards()
    return session
  }

  /**
   * The Project's copy of the Custom Conditions on its Combatants now (ADR-0025), once per name with the description
   * of the latest one put on, for merging into the Library on open.
   */
  customConditions(): CustomCondition[] {
    const byKey = new Map<string, CustomCondition>()
    for (const c of this.prep.combat?.conditions ?? []) {
      if (c.kind !== 'custom') continue
      const key = customConditionKey(c.name)
      const name = byKey.get(key)?.name ?? c.name
      const icon = this.iconOf({ kind: 'custom', name })
      byKey.set(key, { name, ...(c.description ? { description: c.description } : {}), ...(icon ? { icon } : {}) })
    }
    return [...byKey.values()]
  }

  /**
   * Draws `image`, a 128 px WebP, as the Condition Icon of a Custom Condition or in place of a 5e condition's built-in
   * icon (ADR-0032), on every Token that has it, on both screens; null goes back to the built-in icon or the two
   * letters. Not undoable and not an Unsent Change: the icons follow the Library, and the Combat Tracker is live. An
   * icon set here is the Library's, so it goes when another Library is chosen; null takes off the Project's own too.
   */
  setConditionIcon(target: ConditionIconTarget, image: Uint8Array | null) {
    const key = conditionIconKey(target)
    if (image) return void this.libraryIcons.set(key, this.keepIconImage(image))
    this.libraryIcons.delete(key)
    this.projectIcons.delete(key)
  }

  /**
   * The Library's icons (ADR-0032, as ADR-0025 does for descriptions), in place of any Library's used before: on this
   * computer each one wins over the opened Project's for the same target; the Project's is used where it has none.
   */
  useLibraryConditionIcons(icons: { target: ConditionIconTarget; image: Uint8Array }[]) {
    this.libraryIcons.clear()
    for (const { target, image } of icons) if (isWebp(image)) this.setConditionIcon(target, image)
  }

  /**
   * A Custom Condition was taken off the Library's list: its icon is forgotten once no Combatant uses it. Until then it
   * is the Project's own, so the chips keep it.
   */
  forgetCustomCondition(name: string) {
    const target = { kind: 'custom' as const, name }
    const key = conditionIconKey(target)
    const icon = this.iconOf(target)
    if (!icon) return
    this.libraryIcons.delete(key)
    this.projectIcons.set(key, icon)
    this.forgottenIcons.add(key)
    this.dropForgottenIcon(key)
  }

  /** Drops a removed Custom Condition's icon if no Combatant uses it now. */
  private dropForgottenIcon(key: string) {
    if (!this.forgottenIcons.has(key)) return
    if (this.prep.combat?.conditions?.some((c) => c.kind === 'custom' && conditionIconKey(c) === key)) return
    this.forgottenIcons.delete(key)
    this.projectIcons.delete(key)
  }

  /** Holds an uploaded icon's image, and gives its id. */
  private keepIconImage(image: Uint8Array): string {
    if (!isWebp(image)) throw new Error('A Condition Icon must be WebP')
    const id = conditionIconId(image)
    if (!this.conditionIcons.has(id)) this.conditionIcons.set(id, new Uint8Array(image))
    return id
  }

  /** An uploaded Condition Icon's WebP bytes, for renderers to load, or null if the Session has none by that id. */
  conditionIconBytes(id: string): Uint8Array | null {
    return this.conditionIcons.get(id) ?? null
  }

  /** The uploaded icon drawn for a target, or null for the built-in icon or the two letters. */
  private iconOf(target: ConditionIconTarget): string | null {
    const key = conditionIconKey(target)
    return this.libraryIcons.get(key) ?? this.projectIcons.get(key) ?? null
  }

  /** The uploads drawn in place of built-in 5e icons, by condition. */
  private fiveEIcons(): Partial<Record<FiveECondition, string>> {
    return Object.fromEntries(FIVE_E_CONDITIONS.flatMap((condition) => {
      const icon = this.iconOf({ kind: '5e', condition })
      return icon ? [[condition, icon]] : []
    }))
  }

  /** A Token Image's WebP bytes, for renderers to load, or null if the Project has no image with that id. */
  tokenImageBytes(imageId: string): Uint8Array | null {
    return this.tokenImages.get(imageId) ?? null
  }

  /** A Map Piece image as imported, for renderers to load, or null if the Project has no image with that id. */
  mapImageBytes(imageId: string): Uint8Array | null {
    return this.mapImages.get(imageId)?.bytes ?? null
  }

  /** Undoes or redoes one step, first opening the Map it touched (ADR-0029). */
  private stepHistory(from: HistoryStep[], to: HistoryStep[]): CommandResult {
    const target = from.pop()
    if (target) {
      const live = target.live && target.mapId !== null ? { live: this.liveState(target.mapId) } : {}
      to.push({ prep: this.prep, mapId: target.mapId, openMapId: this.openMapId, ...live })
      const shown = this.prep.combat?.shownIds ?? []
      this.prep = target.prep
      const exists = (id: string | null): id is string => id !== null && this.prep.maps.some((m) => m.id === id)
      this.openMapId = [target.mapId, this.openMapId, target.openMapId].find(exists) ?? this.prep.maps[0].id
      if (target.live && target.mapId !== null) this.restoreLive(target.mapId, target.live)
      // A step taken before a Map Piece's pixels arrived holds the colour sampled without them.
      this.resampleBackdrop()
      // Undo never takes a card off the Turn Order Strip while its Combatant fights on: players have seen it.
      const combat = this.prep.combat
      if (combat && shown.length) {
        const kept = shown.filter((id) => combat.combatants.some((c) => c.id === id))
        combat.shownIds = [...new Set([...(combat.shownIds ?? []), ...kept])]
      }
    }
    return {}
  }

  /** Marks the cards players can see now as shown (ADR-0015): monster Combatants whose Token on the shown Map they see. */
  private markShownCards() {
    const combat = this.prep.combat
    const sent = this.shownSent()
    if (!combat || !sent) return
    const revealed = new Set(sent.revealedAreaIds)
    const seen = new Set(sent.tokens.filter((t) => tokenVisibleToPlayers(t, sent.areas, revealed, sent.calibration, sent.clearings)).map((t) => t.id))
    const shown = new Set(combat.shownIds ?? [])
    const before = shown.size
    for (const c of combat.combatants) if (c.kind === 'monster' && seen.has(c.tokenId)) shown.add(c.id)
    if (shown.size !== before) combat.shownIds = [...shown]
  }

  private apply(command: Command): CommandResult {
    switch (command.type) {
      case 'importImageMap':
        this.newProject(command.bytes, { ...DEFAULT_CALIBRATION }, command.name)
        return {}
      case 'importDd2vtt': {
        const parsed = parseDd2vtt(command.bytes)
        this.newProject(parsed.image, parsed.calibration, command.name)
        return {}
      }
      case 'addMap':
        return { createdId: this.addMap(command.bytes, command.format ?? 'image', command.name) }
      case 'renameMap': {
        const name = command.name.trim()
        if (!name) throw new Error('A Map needs a name')
        this.mapById(command.mapId).name = name
        return {}
      }
      case 'reorderMaps': {
        const map = this.mapById(command.mapId)
        if (!Number.isFinite(command.toIndex)) throw new Error('A Map moves to a place in the order')
        const others = this.prep.maps.filter((m) => m !== map)
        others.splice(Math.max(0, Math.min(others.length, Math.round(command.toIndex))), 0, map)
        this.prep.maps = others
        return {}
      }
      case 'removeMap': {
        const map = this.mapById(command.mapId)
        if (this.prep.maps.length === 1) throw new Error('A Project keeps at least one Map')
        const index = this.prep.maps.indexOf(map)
        this.prep.maps = this.prep.maps.filter((m) => m !== map)
        if (this.openMapId === map.id) this.openMapId = (this.prep.maps[index] ?? this.prep.maps[index - 1]).id
        // Its Tokens' Combatants go with them; players keep seeing it, if it is the shown Map, until the next Send.
        this.dropCombatantsWithoutTokens()
        return {}
      }
      case 'openMap':
        this.openMapId = this.mapById(command.mapId).id
        this.fillMissingBackdrops()
        return {}
      case 'addMapPiece':
        return { createdId: this.addMapPiece(command.bytes, command.format, command.name) }
      case 'moveMapPiece': {
        const piece = this.mapPiece(command.mapPieceId)
        if (!Number.isFinite(command.col) || !Number.isFinite(command.row)) throw new Error('A Map Piece goes on a Grid intersection')
        piece.col = Math.round(command.col)
        piece.row = Math.round(command.row)
        return {}
      }
      case 'turnMapPiece': {
        const piece = this.mapPiece(command.mapPieceId)
        if (![0, 90, 180, 270].includes(command.rotation)) throw new Error('A Map Piece turns in steps of 90°')
        const centre = this.pieceCentre(piece)
        piece.rotation = command.rotation
        Object.assign(piece, placeCentredAt(piece, this.imageOf(piece), this.openMapState.calibration, centre))
        return {}
      }
      case 'reorderMapPiece': {
        const piece = this.mapPiece(command.mapPieceId)
        const others = this.openMapState.pieces.filter((p) => p !== piece)
        this.openMapState.pieces = command.to === 'front' ? [...others, piece] : [piece, ...others]
        return {}
      }
      case 'removeMapPiece': {
        const piece = this.mapPiece(command.mapPieceId)
        if (this.openMapState.pieces.length === 1) throw new Error('A Map keeps at least one Map Piece; Import Map starts over with another')
        this.openMapState.pieces = this.openMapState.pieces.filter((p) => p !== piece)
        this.resampleBackdrop()
        return {}
      }
      case 'setCalibration':
        this.calibratePiece(this.pieceToCalibrate(command.mapPieceId), command.calibration)
        return {}
      case 'calibrateFromCorners': {
        if (!(command.squares > 0)) throw new Error('Squares between corners must be positive')
        const piece = this.pieceToCalibrate(command.mapPieceId, command.a)
        // The corners are clicked on the Map; the piece's Calibration is in its own image's pixels.
        const a = mapToPiece(command.a, piece, this.openMapState.calibration)
        const b = mapToPiece(command.b, piece, this.openMapState.calibration)
        const span = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y))
        this.calibratePiece(piece, { pixelsPerSquare: span / command.squares, offsetX: a.x, offsetY: a.y })
        return {}
      }
      case 'calibrateFromMapSize': {
        const piece = this.pieceToCalibrate(command.mapPieceId)
        this.calibratePiece(piece, calibrationFromMapSize(this.imageOf(piece), command.a, command.b))
        return {}
      }
      case 'addArea': {
        const area: Area = { id: this.newId('area'), name: command.name, shapes: command.shapes.map((s) => this.makeShape(s)) }
        if (command.inverse) area.inverse = true
        this.openMapState.areas.push(area)
        return { createdId: area.id }
      }
      case 'renameArea':
        this.area(command.areaId).name = command.name
        return {}
      case 'removeArea':
        this.area(command.areaId)
        // Its Reveal State stays put, so undoing the delete restores what players had seen.
        this.openMapState.areas = this.openMapState.areas.filter((a) => a.id !== command.areaId)
        return {}
      case 'setAreaInverse': {
        const area = this.area(command.areaId)
        if (command.inverse) area.inverse = true
        else delete area.inverse
        return {}
      }
      case 'addShape': {
        const shape = this.makeShape(command.shape)
        this.area(command.areaId).shapes.push(shape)
        return { createdId: shape.id }
      }
      case 'replaceShape': {
        const area = this.area(command.areaId)
        const index = this.shapeIndex(area, command.shapeId)
        area.shapes[index] = { ...this.makeShape(command.shape), id: command.shapeId }
        return {}
      }
      case 'moveShapeCorner': {
        const area = this.area(command.areaId)
        const shape = area.shapes[this.shapeIndex(area, command.shapeId)]
        if (!(command.cornerIndex >= 0 && command.cornerIndex < shape.points.length)) throw new Error('No such corner')
        shape.points[command.cornerIndex] = command.offGrid ? finitePoint(command.to) : this.snapToGrid(command.to)
        // A rectangle with a moved corner is no longer a rectangle.
        shape.kind = 'polygon'
        return {}
      }
      case 'removeShape': {
        const area = this.area(command.areaId)
        area.shapes.splice(this.shapeIndex(area, command.shapeId), 1)
        return {}
      }
      case 'addEffectMarker': {
        const marker = this.newMarker(command.marker.kind)
        this.applyMarkerChanges(marker, command.marker)
        // Only a marker that can be placed uses up an id.
        marker.id = this.reservedMarkerId ?? this.newId('marker')
        this.reservedMarkerId = null
        // Before it is on the Map, so a mark this replaces never offers the new marker for removal.
        this.concentrateOn(marker, command.marker.concentration)
        this.openMapState.markers.push(marker)
        return { createdId: marker.id }
      }
      case 'updateEffectMarker':
        this.applyMarkerChanges(this.marker(command.markerId), command.changes)
        return {}
      case 'removeEffectMarker': {
        // On any Map: a Concentrating caster's markers are offered for removal wherever they are (ADR-0029).
        const map = this.mapOfMarker(command.markerId)
        if (!map) throw new Error(`No Effect Marker with id ${command.markerId}`)
        map.markers = map.markers.filter((m) => m.id !== command.markerId)
        return {}
      }
      case 'addToken': {
        const tokenId = this.addToken(command.statBlock, command.tokenImage, command.at, command.offGrid)
        // During Combat it joins at once (ADR-0015), marked new until the DM changes it.
        const combat = this.prep.combat
        if (combat) {
          this.addToCombat(combat, [tokenId], [])
          const joined = combat.combatants.find((c) => c.kind === 'monster' && c.tokenId === tokenId)
          if (joined?.kind === 'monster') joined.isNew = true
        }
        return { createdId: tokenId }
      }
      case 'moveToken': {
        const token = this.token(command.tokenId)
        const from = token.centre
        token.centre = command.offGrid ? finitePoint(command.to) : snapTokenCentre(command.to, token.size, this.openMapState.calibration)
        delete token.path
        // A drag counts as the shortest Square route from where it started (ADR-0026).
        this.countMove(token, [from, token.centre])
        return {}
      }
      case 'moveTokenAlongPath':
        this.moveAlongPath(this.token(command.tokenId), command.waypoints)
        return {}
      case 'moveTokenToMap':
        this.moveTokenToMap(command.tokenId, command.mapId)
        return {}
      case 'nudge':
        this.nudge(command.tokenIds, command.markerId ?? null, command.by)
        return {}
      case 'updateToken':
        applyTokenChanges(this.token(command.tokenId), command.changes)
        return {}
      case 'removeToken':
        this.token(command.tokenId)
        this.openMapState.tokens = this.openMapState.tokens.filter((t) => t.id !== command.tokenId)
        this.dropCombatantsWithoutTokens()
        delete this.openMapState.tokenHp[command.tokenId]
        return {}
      case 'startCombat':
        return this.startCombat(command)
      case 'endCombat':
        this.combat()
        this.prep.combat = null
        for (const map of this.prep.maps) delete map.endedMarkers
        return {}
      case 'addToCombat':
        if (command.lair) delete this.combat().lairOut
        this.addToCombat(this.combat(), command.tokenIds ?? [], command.pcIds ?? [])
        if (command.lair) this.joinLair(this.combat())
        tidyGroups(this.combat())
        return {}
      case 'removeCombatant': {
        const c = this.combatant(command.combatantId)
        if (c.kind === 'lair') this.combat().lairOut = true
        this.removeCombatant(c.id)
        return {}
      }
      case 'setInitiative': {
        const combat = this.combat()
        const c = this.combatant(command.combatantId)
        if (command.initiative === null ? c.kind !== 'pc' : !Number.isInteger(command.initiative)) throw new Error('Initiative must be a whole number')
        if (c.kind === 'monster' && c.groupId) {
          for (const m of groupMembers(combat.combatants, c.groupId)) m.initiative = command.initiative as number
          combat.combatants = placeGroupByInitiative(combat.combatants, c.groupId)
        } else {
          c.initiative = command.initiative as number
          combat.combatants = placeByInitiative(combat.combatants, c)
        }
        tidyGroups(combat)
        return {}
      }
      case 'moveCombatant': {
        // Lands exactly where it was dropped (ADR-0018): in `groupId`'s Group, or none; left out, it keeps its own.
        const combat = this.combat()
        const c = this.combatant(command.combatantId)
        const own = combatantGroup(c)
        const groupId = command.groupId === undefined ? own : command.groupId
        if (groupId !== own) {
          if (c.kind !== 'monster') throw new Error('Only monsters join a Group')
          if (groupId) {
            const group = this.group(groupId)
            c.initiative = groupMembers(combat.combatants, group.id)[0].initiative
            c.groupId = group.id
          } else delete c.groupId
        }
        combat.combatants = moveBlock(combat.combatants, (x) => x === c, command.toIndex, combatantGroup)
        tidyGroups(combat)
        return {}
      }
      case 'moveGroup': {
        // The whole Group moves as one block, between rows or Groups, keeping its initiative (ADR-0018).
        const combat = this.combat()
        const group = this.group(command.groupId)
        combat.combatants = moveBlock(combat.combatants, (x) => combatantGroup(x) === group.id, command.toIndex, combatantGroup)
        return {}
      }
      case 'groupCombatants':
        return { createdId: this.groupCombatants(command.combatantIds) }
      case 'joinGroup': {
        const combat = this.combat()
        const group = this.group(command.groupId)
        const c = this.combatant(command.combatantId)
        if (c.kind !== 'monster') throw new Error('Only monsters join a Group')
        if (c.groupId === group.id) return {}
        const [first] = groupMembers(combat.combatants, group.id)
        c.initiative = first.initiative
        // A Group is Friendly as a whole (ADR-0027): the newcomer follows it.
        setFlag(c, 'friendly', first.kind === 'monster' && !!first.friendly)
        c.groupId = group.id
        combat.combatants = placeAfterGroup(combat.combatants, group.id, c.id)
        tidyGroups(combat)
        return {}
      }
      case 'leaveGroup': {
        const combat = this.combat()
        const c = this.combatant(command.combatantId)
        if (c.kind !== 'monster' || !c.groupId) throw new Error('Not in a Group')
        const groupId = c.groupId
        delete c.groupId
        combat.combatants = placeAfterGroup(combat.combatants, groupId, c.id)
        tidyGroups(combat)
        return {}
      }
      case 'ungroup': {
        const combat = this.combat()
        const group = this.group(command.groupId)
        for (const m of groupMembers(combat.combatants, group.id)) delete m.groupId
        tidyGroups(combat)
        return {}
      }
      case 'renameGroup': {
        const group = this.group(command.groupId)
        const name = command.name.trim()
        if (name) group.name = name
        else delete group.name
        return {}
      }
      case 'nextTurn':
      case 'previousTurn': {
        const combat = this.combat()
        const step = command.type === 'nextTurn' ? nextTurn : previousTurn
        const before = combat.activeId
        const leaving = activeCombatant(combat)
        Object.assign(combat, step(combat, (c) => this.isDead(c)))
        if (combat.activeId !== before) stepMovement(combat, leaving, activeCombatant(combat), command.type === 'nextTurn')
        // A turn starting gives back its reaction, legendary actions and lair action; stepping back never does.
        if (command.type === 'nextTurn' && combat.activeId !== before) refreshAtTurnStart(activeCombatant(combat))
        this.stepDurations(combat, command.type === 'nextTurn')
        return {}
      }
      case 'addCondition':
        return { createdId: this.addCondition(command) }
      case 'removeCondition': {
        const combat = this.combat()
        this.condition(command.conditionId)
        combat.conditions = combat.conditions!.filter((c) => c.id !== command.conditionId)
        return {}
      }
      case 'setConditionDuration': {
        const condition = this.condition(command.conditionId)
        if (command.ends) condition.ends = this.turnBoundary(command.ends)
        else delete condition.ends
        return {}
      }
      case 'setConcentration': {
        this.combat()
        const combatantId = this.combatant(command.combatantId).id
        return { createdId: this.markConcentrating(combatantId, command.spell, command.ends && this.turnBoundary(command.ends)) }
      }
      case 'loseConcentration': {
        const notice = this.concentrationNotice(command.noticeId)
        if (notice.kind !== 'save') throw new Error('Only a Concentration save can be lost')
        this.endConcentration(notice.combatantId)
        return {}
      }
      case 'dismissConcentrationNotice': {
        const combat = this.combat()
        this.concentrationNotice(command.noticeId)
        setOrUnset(combat, 'concentrationNotices', combat.concentrationNotices!.filter((n) => n.id !== command.noticeId))
        return {}
      }
      case 'clearConcentration': {
        const c = this.combatant(command.combatantId)
        if (!concentrationOf(this.prep.combat, c.id)) throw new Error('Not Concentrating')
        this.endConcentration(c.id)
        return {}
      }
      case 'setConcentrationDuration': {
        const mark = concentrationOf(this.prep.combat, this.combatant(command.combatantId).id)
        if (!mark) throw new Error('Not Concentrating')
        if (command.ends) mark.ends = this.turnBoundary(command.ends)
        else delete mark.ends
        return {}
      }
      case 'changeHp': {
        if (!Number.isInteger(command.delta)) throw new Error('Damage and healing must be whole numbers')
        this.mapOfToken(command.tokenId)!.tokenHp[command.tokenId] = applyHpChange(this.tokenHp(this.anyToken(command.tokenId)), command.delta)
        this.afterHpChange(command.tokenId, -command.delta)
        return {}
      }
      case 'setHp': {
        const hp = { ...this.tokenHp(this.anyToken(command.tokenId)), ...command.hp }
        if (![hp.current, hp.max, hp.temp].every((v) => Number.isInteger(v) && v >= 0)) throw new Error('HP must be a whole number, 0 or more')
        if (hp.max < 1) throw new Error('Max HP must be at least 1')
        this.mapOfToken(command.tokenId)!.tokenHp[command.tokenId] = { ...hp, current: Math.min(hp.current, hp.max) }
        this.afterHpChange(command.tokenId, 0)
        return {}
      }
      case 'setHealthHidden': {
        const c = this.combatant(command.combatantId)
        if (c.kind !== 'monster') throw new Error('Only monsters have a Health Description')
        if (command.hidden) c.healthHidden = true
        else delete c.healthHidden
        return {}
      }
      case 'addPc': {
        const pc = { id: this.newId('pc'), name: pcName(command.name) }
        this.prep.pcs.push(pc)
        if (this.prep.combat) this.addToCombat(this.prep.combat, [], [pc.id])
        return { createdId: pc.id }
      }
      case 'renamePc':
        this.pc(command.pcId).name = pcName(command.name)
        return {}
      case 'setPcColour': {
        const pc = this.pc(command.pcId)
        if (command.colour === null) delete pc.colour
        else if (!/^#[0-9a-f]{6}$/i.test(command.colour)) throw new Error('A PC colour is #rrggbb')
        else pc.colour = command.colour.toLowerCase()
        return {}
      }
      case 'setFriendly': {
        const c = this.combatant(command.combatantId)
        if (c.kind !== 'monster') throw new Error('Only monsters can be marked Friendly')
        // A Group is Friendly as a whole (ADR-0027).
        if (c.groupId) this.setGroupFriendly(c.groupId, command.friendly)
        else setFlag(c, 'friendly', command.friendly)
        return {}
      }
      case 'setGroupFriendly':
        this.setGroupFriendly(this.group(command.groupId).id, command.friendly)
        return {}
      case 'removePc': {
        this.pc(command.pcId)
        this.prep.pcs = this.prep.pcs.filter((p) => p.id !== command.pcId)
        const c = this.prep.combat?.combatants.find((x) => x.kind === 'pc' && x.pcId === command.pcId)
        if (c) this.removeCombatant(c.id)
        return {}
      }
      case 'setReactionUsed': {
        const c = this.combatant(command.combatantId)
        if (c.kind === 'lair') throw new Error('The Lair has no reaction to tick')
        if (command.used) c.reactionUsed = true
        else delete c.reactionUsed
        return {}
      }
      case 'setLegendaryActionsUsed': {
        const c = this.combatant(command.combatantId)
        const perRound = c.kind === 'monster' ? legendaryPerRound(this.statBlockOfCombatant(c)) : null
        if (c.kind !== 'monster' || perRound === null) throw new Error('Only a monster with legendary actions has legendary actions to count')
        if (!Number.isInteger(command.used) || command.used < 0 || command.used > perRound) throw new Error(`Legendary actions used must be 0 to ${perRound}`)
        if (command.used) c.legendaryUsed = command.used
        else delete c.legendaryUsed
        return {}
      }
      case 'setLairUsed': {
        const lair = this.combat().combatants.find((c) => c.kind === 'lair')
        if (!lair) throw new Error('There is no Lair in this Combat')
        if (command.used) lair.used = true
        else delete lair.used
        return {}
      }
      case 'addLairAction': {
        const action = { id: this.newId('lair-action'), ...lairActionText(command.name, command.text) }
        this.prep.lairActions.push(action)
        if (this.prep.combat) this.joinLair(this.prep.combat)
        return { createdId: action.id }
      }
      case 'addLairActions': {
        const heading = command.heading.trim()
        if (!heading) throw new Error('Lair actions added together need a heading')
        const actions = command.actions.map((a) => ({ id: this.newId('lair-action'), ...lairActionText(a.name, a.text), heading }))
        this.prep.lairActions.push(...actions)
        if (this.prep.combat) this.joinLair(this.prep.combat)
        return {}
      }
      case 'updateLairAction': {
        const action = this.lairAction(command.lairActionId)
        Object.assign(action, lairActionText(command.name ?? action.name, command.text ?? action.text))
        return {}
      }
      case 'removeLairAction':
        this.lairAction(command.lairActionId)
        this.prep.lairActions = this.prep.lairActions.filter((a) => a.id !== command.lairActionId)
        this.dropEmptyLair()
        return {}
      case 'showInProgressEffectMarker':
        this.inProgress = command.inProgress && this.resolveInProgress(command.inProgress)
        return {}
      case 'ping':
        this.ping(command.target)
        return {}
      case 'movePlayerViewport':
        this.moveViewportTo(this.squarePosition(toSquares(command.topLeft, this.openMapState.calibration)))
        return {}
      case 'rotatePlayerViewport': {
        const r = this.liveViewportView().mapRect
        this.view.viewport.rotation = command.rotation
        this.centreViewportOn({ x: r.x + r.width / 2, y: r.y + r.height / 2 })
        return {}
      }
      case 'centrePlayerViewport':
        this.centreViewportOn(command.centre)
        return {}
      case 'zoomPlayerViewport': {
        const r = this.liveViewportView().mapRect
        this.view.viewport.zoom = clampZoom(command.zoom, this.minZoom())
        if (isTableScale(this.view.viewport.zoom)) this.view.viewport.zoom = 1
        this.centreViewportOn({ x: r.x + r.width / 2, y: r.y + r.height / 2 })
        return {}
      }
      case 'fitPlayerViewportToMap': {
        const fit = this.fitZoom()
        const edge = this.mapEdge(this.openMapState.pieces, this.openMapState.calibration)
        if (fit === null || !edge) throw new Error('Import a Map first')
        this.view.viewport.zoom = clampZoom(fit, this.minZoom())
        if (isTableScale(this.view.viewport.zoom)) this.view.viewport.zoom = 1
        this.centreViewportOn({ x: edge.x + edge.width / 2, y: edge.y + edge.height / 2 })
        return {}
      }
      case 'setDisplay': {
        const next = { ...this.display }
        if (command.diagonalCm !== undefined) next.diagonalCm = command.diagonalCm
        if (command.widthPx !== undefined) next.widthPx = command.widthPx
        if (command.heightPx !== undefined) next.heightPx = command.heightPx
        if (command.stripEdge !== undefined) {
          if (!STRIP_EDGES.includes(command.stripEdge)) throw new Error('The Turn Order Strip goes on the top, right, bottom or left edge')
          next.stripEdge = command.stripEdge
        }
        if (command.stripFlipped !== undefined) next.stripFlipped = command.stripFlipped === true
        if (command.stripSize !== undefined) {
          if (!STRIP_SIZES.includes(command.stripSize)) {
            const sizes = STRIP_SIZES.map((s) => `${s}×`)
            throw new Error(`The Turn Order Strip size is ${sizes.slice(0, -1).join(', ')} or ${sizes[sizes.length - 1]}`)
          }
          next.stripSize = command.stripSize
        }
        if (command.conditionIconSize !== undefined) {
          if (!Number.isFinite(command.conditionIconSize)) throw new Error('The Condition Icon size is a share of a Square')
          next.conditionIconSize = clampConditionIconSize(command.conditionIconSize)
        }
        for (const v of [next.diagonalCm, next.widthPx, next.heightPx]) {
          if (!(v > 0) || !Number.isFinite(v)) throw new Error('Display diagonal and resolution must be positive')
        }
        this.display = next
        return {}
      }
      case 'setGridOverlay':
        if (command.screen === 'dm') this.dmGridOverlay = command.visible
        else this.view.gridOverlay = command.visible
        return {}
      case 'addRecentSpell':
        if (!command.name.trim()) throw new Error('A Spell needs a name')
        this.recentSpells = withRecentSpell(this.recentSpells, command.name)
        return {}
      case 'setBackdropColour':
        if (!isBackdropColour(command.colour)) throw new Error('Backdrop colour must look like #rrggbb')
        this.openMapState.backdrop = { colour: command.colour.toLowerCase(), custom: true }
        return {}
      case 'resetBackdropColour': {
        const colour = this.sampleBackdrop(this.openMapState.pieces, this.openMapState.calibration)
        if (!colour) throw new Error('The Map image is still loading; try again in a moment')
        this.openMapState.backdrop = { colour }
        return {}
      }
      case 'provideMapPixels':
        if (!this.shownImageIds().has(command.imageId)) return {}
        this.mapPixels.set(command.imageId, command.pixels)
        this.resampleBackdrop()
        this.fillMissingBackdrops()
        return {}
      case 'send':
        // Players switch to the open Map, if they saw another (ADR-0029).
        this.view.sent = this.snapshotForSend()
        this.shownMapId = this.openMapId
        // Players see each Path once, on this Send (ADR-0026).
        for (const t of this.openMapState.tokens) delete t.path
        return {}
      case 'blackOutPlayerScreen':
        for (const live of this.mapLive.values()) live.sent = null
        this.shownMapId = null
        return {}
      case 'addClearingStroke':
        this.openMapState.clearings = [...(this.openMapState.clearings ?? []), validStroke(command.stroke)]
        return {}
      case 'fogEverything':
        if (!this.openMapState.clearings?.length) throw new Error('This Map has no Clearings to fog')
        delete this.openMapState.clearings
        return {}
      case 'setFogEdge':
        this.openMapState.fogEdge = changedFogEdge(this.openFogEdge, command.changes)
        return {}
      case 'setRevealed':
        command.areaIds.forEach((id) => this.area(id))
        for (const id of command.areaIds) {
          if (command.revealed) this.view.revealed.add(id)
          else this.view.revealed.delete(id)
        }
        return {}
      default:
        throw new Error(`Unknown command: ${(command as Command).type}`)
    }
  }

  /**
   * The Backdrop colour sampled from the outermost Squares of every Map Piece, each weighed by the Map area it covers,
   * or null without a Map or until every Map Piece's pixels have arrived.
   */
  private sampleBackdrop(pieces: MapPiece[], grid: Calibration): string | null {
    if (pieces.length === 0) return null
    const sums = emptyEdgeSums()
    for (const piece of pieces) {
      const pixels = this.mapPixels.get(piece.imageId)
      if (!pixels) return null
      addEdgeSums(sums, pixels, this.imageOf(piece), piece.calibration, pieceScale(piece, grid) ** 2)
    }
    return sumsColour(sums)
  }

  /**
   * After calibration, a Map Piece added or removed, or an undo or redo, a sampled Backdrop colour is sampled again
   * from the Map Pieces present; one the DM picked stays. Until every Map Piece's pixels are in, the colour stays as
   * it is, and provideMapPixels samples it once they are: so the sampled colour is derived from the Map Pieces,
   * never a step of its own.
   */
  private resampleBackdrop() {
    if (this.openMapState.backdrop?.custom) return
    const colour = this.sampleBackdrop(this.openMapState.pieces, this.openMapState.calibration)
    if (colour) this.openMapState.backdrop = { colour }
  }

  /**
   * Samples a Backdrop colour wherever there is none yet: a Map just imported or opened, or a Project saved before
   * Backdrops existed. Each Map's last Send gets one sampled with its own Calibration, so this never makes an Unsent Change.
   */
  private fillMissingBackdrops() {
    if (!this.openMapState.backdrop) {
      const colour = this.sampleBackdrop(this.openMapState.pieces, this.openMapState.calibration)
      if (colour) this.openMapState.backdrop = { colour }
    }
    for (const { sent } of this.mapLive.values()) {
      if (!sent || sent.backdrop) continue
      const colour = this.sampleBackdrop(sent.pieces, sent.calibration)
      if (colour) sent.backdrop = { colour }
    }
  }

  /** The DM Screen's state as players would see it if Sent now. */
  private snapshotForSend(): SentState {
    return structuredClone({
      calibration: this.openMapState.calibration,
      pieces: this.openMapState.pieces,
      areas: this.openMapState.areas,
      revealedAreaIds: [...this.view.revealed],
      ...(this.openMapState.clearings ? { clearings: this.openMapState.clearings } : {}),
      ...(this.openMapState.fogEdge ? { fogEdge: this.openMapState.fogEdge } : {}),
      viewport: this.viewportPosition(),
      gridOverlay: this.view.gridOverlay,
      ...(this.openMapState.backdrop ? { backdrop: this.openMapState.backdrop } : {}),
      tokens: this.openMapState.tokens,
    })
  }

  /** Where the DM Screen's Player Viewport is, in the shape a Send and the Project file store it. */
  private viewportPosition(): ViewportPosition {
    return { ...this.view.viewport }
  }

  /**
   * What the Player Screen shows: the shown Map's last Send plus its current Effect Markers, or null (black) before the
   * first Send, so Effect Markers appear only once there is a Map to show them on.
   */
  playerModel(): PlayerScreenModel | null {
    const sent = this.shownSent()
    if (!sent) return null
    // The display describes the physical Player Display, so it applies at once rather than on Send.
    const squarePx = squarePxFor(this.display)
    const revealed = new Set(sent.revealedAreaIds)
    const tokens = sent.tokens.filter((t) => tokenVisibleToPlayers(t, sent.areas, revealed, sent.calibration, sent.clearings))
    const conditions = this.combatConditions(new Set(tokens.map((t) => t.id)))
    const tokenViews = tokens.map((t) => this.playerTokenWithMarks(t, sent.calibration))
    return {
      map: this.mapInfo(this.shownMapId!, sent.pieces, sent.calibration),
      calibration: { ...sent.calibration },
      viewport: viewportView(sent.calibration, sent.viewport, this.display),
      display: { ...this.display, squarePx, scale: squarePx / sent.calibration.pixelsPerSquare },
      areas: sent.areas.map((a) => ({
        id: a.id,
        fogged: !revealed.has(a.id),
        inverse: !!a.inverse,
        polygons: a.shapes.map((s) => s.points.map((p) => ({ ...p }))),
      })),
      clearings: structuredClone(sent.clearings ?? []),
      fogEdge: { ...(sent.fogEdge ?? DEFAULT_FOG_EDGE) },
      tokens: tokenViews,
      // Live (ADR-0013), but only for Tokens players see, so a Condition never gives away a hidden or fogged one.
      combatConditions: conditions,
      // Effect Markers are live (ADR 0008), but their feet are measured with the Sent Calibration, like the Map,
      // Grid and Table Scale players see, so a marker matches the players' Squares and minis.
      effectMarkers: this.markersPlayersSee().map((m) => this.markerView(m, sent.calibration)),
      gridOverlay: sent.gridOverlay,
      backdropColour: sent.backdrop?.colour ?? null,
      combat: this.prep.combat && this.stripView(this.prep.combat, sent.tokens),
      pings: this.pingsPlayersSee(),
    }
  }

  /**
   * The Turn Order Strip players see (ADR-0013): live, but only with Combatants whose Token is among `tokens` (Sent and
   * seen by players), drawn as Sent. Health Descriptions and Conditions are live; initiative is never shown.
   */
  private stripView(combat: Combat, sentTokens: Token[]): TurnOrderStripView {
    const sent = new Map(sentTokens.map((t) => [t.id, t]))
    const shown = new Set(combat.shownIds ?? [])
    const active = activeCombatant(combat)
    const seen = combat.combatants.filter((c) => c.kind !== 'monster' || shown.has(c.id))
    // Drawn as Sent, like the Map: a monster by the Token Label players last saw.
    const names = new Map(seen.map((c) => [c.id, c.kind === 'monster' ? (sent.get(c.tokenId)?.label ?? this.anyToken(c.tokenId).label) : this.combatantFacts(c).name]))
    const groupOf = (id: string) => {
      const c = combat.combatants.find((x) => x.id === id)
      return (c?.kind === 'monster' && c.groupId) || null
    }
    const combatants = seen.map((c): StripCombatantView => {
      const facts = this.combatantFacts(c)
      const groupId = groupOf(c.id)
      const concentrating = concentrationOf(this.prep.combat, c.id) ? { concentrating: true as const } : {}
      // With the icon each is drawn with, as on its Token (ADR-0032); when and on whose turn it ends stay the DM's.
      const conditions: StripConditionView[] = this.tokenConditions(c.id)
      const base = { id: c.id, kind: c.kind, name: names.get(c.id)!, active: c === active, conditions, ...concentrating, dead: facts.dead, groupId }
      if (c.kind === 'pc') return { ...base, health: null, friendly: false, colour: this.pc(c.pcId).colour ?? DEFAULT_PC_COLOUR }
      if (c.kind === 'lair') return { ...base, health: null, friendly: false }
      return { ...base, health: c.healthHidden ? null : facts.health, friendly: !!c.friendly }
    })
    const groups = (combat.groups ?? []).flatMap((g): StripGroupView[] => {
      const seen = groupMembers(combat.combatants, g.id).filter((m) => shown.has(m.id))
      if (!seen.length) return []
      // A default name only from the members players have seen, so it never gives away one they have not.
      return [{ id: g.id, name: groupSummary(g, seen, (m) => this.statBlockOfCombatant(m).name).name, friendly: isFriendlyGroup(groupMembers(combat.combatants, g.id)) }]
    })
    return { round: combat.round, edge: stripEdgeOf(this.display), flipped: this.display.stripFlipped === true, size: this.display.stripSize ?? 1, combatants, groups }
  }

  /**
   * The shown Map's current Effect Markers (ADR-0029: no other Map's reach players), or those it had when deleted, with the in-progress one in its
   * place (or added last) while the DM drags on the shown Map, less those hidden from players.
   */
  private markersPlayersSee(): EffectMarker[] {
    const shown = this.shownMap()
    if (!shown) return (this.deletedShownMarkers ?? []).filter((m) => !m.hiddenFromPlayers)
    const dragged = shown.id === this.openMapId ? this.inProgress : null
    const markers = shown.markers.map((m) => (m.id === dragged?.id ? dragged : m))
    if (dragged && !shown.markers.some((m) => m.id === dragged.id)) markers.push(dragged)
    return markers.filter((m) => !m.hiddenFromPlayers)
  }

  /**
   * The full in-progress Effect Marker, checked like a committed one so players never see one that could not be
   * placed. A new one gets the reserved id `addEffectMarker` will give it (see `reservedMarkerId`).
   */
  private resolveInProgress(inProgress: InProgressEffectMarker): EffectMarker {
    if (isMarkerChange(inProgress)) {
      const marker = structuredClone(this.marker(inProgress.markerId))
      const { hiddenFromPlayers: _ignored, ...changes } = inProgress.changes as EffectMarkerChanges
      this.applyMarkerChanges(marker, changes)
      return marker
    }
    const marker = this.newMarker(inProgress.marker.kind)
    this.applyMarkerChanges(marker, inProgress.marker)
    this.reservedMarkerId ??= this.newId('marker')
    marker.id = this.reservedMarkerId
    return marker
  }

  /** Starts a Ping on the open Map; one on a Token replaces the Ping already running on it. */
  private ping(target: PingTarget) {
    let own: PingTarget
    if ('tokenId' in target) {
      this.token(target.tokenId)
      own = { tokenId: target.tokenId }
    } else {
      if (!Number.isFinite(target.point.x) || !Number.isFinite(target.point.y)) throw new Error('Not a Map point')
      own = { point: { x: target.point.x, y: target.point.y } }
    }
    this.pings.add(own, this.openMapId)
  }

  /**
   * The running Pings players see (ADR-0016's rule for Tokens): on the shown Map, on a Token players see or a point
   * inside a revealed Area or a Clearing, as last Sent; none while the open Map is not the shown one.
   */
  private pingsPlayersSee(): PingView[] {
    const sent = this.shownSent()
    if (!sent || this.openMapId !== this.shownMapId) return []
    const revealed = new Set(sent.revealedAreaIds)
    const revealedAreas = sent.areas.filter((a) => revealed.has(a.id))
    const seenTokens = new Set(sent.tokens.filter((t) => tokenVisibleToPlayers(t, sent.areas, revealed, sent.calibration, sent.clearings)).map((t) => t.id))
    const seen = (p: PingView) => ('tokenId' in p.target ? seenTokens.has(p.target.tokenId) : pointClearOfFog(p.target.point, revealedAreas, sent.clearings))
    return this.pings.on(this.shownMapId).filter(seen)
  }

  dmModel(): DmScreenModel {
    const seen = new Set(this.pingsPlayersSee().map((p) => p.id))
    return {
      projectName: this.projectName,
      maps: this.hasMaps() ? this.prep.maps.map((m) => this.mapTab(m)) : [],
      openMapId: this.hasMaps() ? this.openMapId : null,
      shownMapId: this.shownMapId,
      map: this.mapInfo(this.openMapState.id, this.openMapState.pieces, this.openMapState.calibration),
      calibration: { ...this.openMapState.calibration },
      areas: this.openMapState.areas.map((a) => this.areaView(a)),
      clearings: structuredClone(this.openMapState.clearings ?? []),
      fogEdge: { ...this.openFogEdge },
      tokens: this.openMapState.tokens.map((t) => this.tokenView(t)),
      effectMarkers: this.openMapState.markers.map((m) => this.markerView(m, this.openMapState.calibration)),
      pings: this.pings.on(this.openMapId).map((p) => ({ ...p, seenByPlayers: seen.has(p.id) })),
      viewport: this.liveViewportView(),
      playerZoom: { sent: this.shownSent()?.viewport.zoom ?? null, min: this.minZoom(), fit: this.fitZoom() },
      display: { ...this.display },
      gridOverlay: { dm: this.dmGridOverlay, player: this.view.gridOverlay },
      backdrop: { colour: this.openMapState.backdrop?.colour ?? null, custom: !!this.openMapState.backdrop?.custom },
      combat: this.prep.combat && this.combatView(this.prep.combat),
      pcs: this.prep.pcs.map((p) => ({ id: p.id, name: p.name, colour: p.colour ?? null, inCombat: !!this.prep.combat?.combatants.some((c) => c.kind === 'pc' && c.pcId === p.id) })),
      lairActions: this.prep.lairActions.map((a) => ({ ...a })),
      recentSpells: [...this.recentSpells],
      fiveEIcons: this.fiveEIcons(),
      mapPixelsNeeded: [...this.shownImageIds()].filter((id) => !this.mapPixels.has(id)),
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
      unsent: this.unsentChanges(),
    }
  }

  /**
   * Compares the open Map with its last Send, counting only what players would see change, plus one when players see
   * another Map (ADR-0029). Effect Markers never count: players already see them (ADR 0008).
   */
  private unsentChanges(): UnsentChanges {
    const none: UnsentChanges = {
      count: 0,
      nothingSent: false,
      otherMapShown: false,
      areaIds: [],
      removed: 0,
      tokenIds: [],
      removedTokens: 0,
      clearings: false,
      fogEdge: false,
      calibration: false,
      mapPieces: false,
      playerViewport: false,
      gridOverlay: false,
      backdrop: false,
    }
    if (!this.hasMaps()) return none
    const sent = this.view.sent
    if (!sent) {
      // Players have never seen this Map, so the Map itself is unsent, plus every Area on it.
      const areaIds = this.openMapState.areas.map((a) => a.id)
      const tokenIds = this.openMapState.tokens.map((t) => t.id)
      return { ...none, nothingSent: true, areaIds, tokenIds, count: 1 + areaIds.length + tokenIds.length }
    }

    const sentRevealed = new Set(sent.revealedAreaIds)
    const sentAreas = new Map(sent.areas.map((a) => [a.id, a]))
    const areaIds = this.openMapState.areas
      .filter((a) => {
        const was = sentAreas.get(a.id)
        return (
          !was ||
          sentRevealed.has(a.id) !== this.view.revealed.has(a.id) ||
          !!was.inverse !== !!a.inverse ||
          !sameJson(was.shapes, a.shapes)
        )
      })
      .map((a) => a.id)
    const liveAreaIds = new Set(this.openMapState.areas.map((a) => a.id))
    const removed = sent.areas.filter((a) => !liveAreaIds.has(a.id)).length

    const sentTokens = new Map(sent.tokens.map((t) => [t.id, t]))
    // A Path counts even where it ends where the Token was: players would see it travel (ADR-0026).
    const tokenIds = this.openMapState.tokens.filter((t) => t.path || !sameJson(playerFacing(sentTokens.get(t.id)), playerFacing(t))).map((t) => t.id)
    const liveTokenIds = new Set(this.openMapState.tokens.map((t) => t.id))
    const removedTokens = sent.tokens.filter((t) => !liveTokenIds.has(t.id)).length

    // A Map Piece's Calibration counts as calibration; where pieces lie, and which there are, as Map Pieces.
    const calibrations = (pieces: MapPiece[]) => pieces.map((p) => [p.id, p.calibration])
    const placements = (pieces: MapPiece[]) => pieces.map(({ calibration: _calibration, ...placement }) => placement)
    const sentPieceIds = new Set(sent.pieces.map((p) => p.id))
    const calibration =
      !sameJson(sent.calibration, this.openMapState.calibration) ||
      !sameJson(calibrations(sent.pieces.filter((p) => this.openMapState.pieces.some((q) => q.id === p.id))), calibrations(this.openMapState.pieces.filter((p) => sentPieceIds.has(p.id))))
    const mapPieces = !sameJson(placements(sent.pieces), placements(this.openMapState.pieces))
    const playerViewport = !sameJson(sent.viewport, this.viewportPosition())
    const gridOverlay = sent.gridOverlay !== this.view.gridOverlay
    const backdrop = (sent.backdrop?.colour ?? null) !== (this.openMapState.backdrop?.colour ?? null)
    const clearings = !sameJson(sent.clearings ?? [], this.openMapState.clearings ?? [])
    const fogEdge = !sameJson(sent.fogEdge ?? DEFAULT_FOG_EDGE, this.openFogEdge)
    const otherMapShown = this.shownMapId !== this.openMapId
    const flags = [otherMapShown, clearings, fogEdge, calibration, mapPieces, playerViewport, gridOverlay, backdrop].filter(Boolean).length
    return {
      count: areaIds.length + removed + tokenIds.length + removedTokens + flags,
      nothingSent: false,
      otherMapShown,
      areaIds,
      removed,
      tokenIds,
      removedTokens,
      clearings,
      fogEdge,
      calibration,
      mapPieces,
      playerViewport,
      gridOverlay,
      backdrop,
    }
  }

  /** Starts the Project over with one Map, made from an image: the first import (ADR-0029). */
  private newProject(imageBytes: Uint8Array, calibration: Calibration, name?: string) {
    const image = { ...readImageInfo(imageBytes), bytes: imageBytes }
    const imageId = mapImageId(imageBytes)
    this.mapImages = new Map([[imageId, image]])
    this.projectName = name ?? 'Untitled'
    this.prep = { ...emptyPrep(), maps: [this.newMap(imageId, this.projectName, calibration, imageId)] }
    this.openMapId = imageId
    this.shownMapId = null
    this.mapLive = new Map([[imageId, newLive()]])
    this.statBlocks = new Map()
    this.tokenImages = new Map()
    this.recentSpells = []
    this.undoStack = []
    this.redoStack = []
    // Re-importing the same image keeps its pixels: the DM Screen already has it, so it would not provide them again.
    const pixels = this.mapPixels.get(imageId)
    this.mapPixels = new Map(pixels ? [[imageId, pixels]] : [])
    this.fillMissingBackdrops()
  }

  /**
   * Adds a Map to the Project from an image or `.dd2vtt`, as the first import makes one, and opens it (ADR-0029). Its
   * id is its image's, made unique among every Map the Project has had. Returns its id.
   */
  private addMap(bytes: Uint8Array, format: 'image' | 'dd2vtt', name?: string): string {
    const parsed = format === 'dd2vtt' ? parseDd2vtt(bytes) : { image: bytes, calibration: { ...DEFAULT_CALIBRATION } }
    const image = { ...readImageInfo(parsed.image), bytes: parsed.image }
    const imageId = mapImageId(parsed.image)
    if (!this.mapImages.has(imageId)) this.mapImages.set(imageId, image)
    let id = imageId
    for (let n = 2; this.mapLive.has(id) || this.prep.maps.some((m) => m.id === id); n++) id = `${imageId}-${n}`
    this.prep.maps.push(this.newMap(id, name?.trim() || `Map ${this.prep.maps.length + 1}`, parsed.calibration, imageId))
    this.mapLive.set(id, newLive())
    this.openMapId = id
    this.fillMissingBackdrops()
    return id
  }

  /** A Map of one Map Piece, which lies pixel for pixel on the Grid: the Grid is its own Calibration. */
  private newMap(id: string, name: string, calibration: Calibration, imageId: string): MapState {
    const piece: MapPiece = { id: this.newId('mappiece'), name, imageId, calibration: { ...calibration }, col: 0, row: 0, rotation: 0 }
    return { ...emptyMap(id, name, calibration), pieces: [piece] }
  }

  /** Adds a Map Piece just right of the Map, level with its top (ADR-0017). */
  private addMapPiece(bytes: Uint8Array, format: 'image' | 'dd2vtt', name?: string): string {
    const edge = this.mapEdge(this.openMapState.pieces, this.openMapState.calibration)
    if (!edge) throw new Error('Import a Map first')
    const grid = this.openMapState.calibration
    const parsed = format === 'dd2vtt' ? parseDd2vtt(bytes) : { image: bytes, calibration: { pixelsPerSquare: grid.pixelsPerSquare, offsetX: 0, offsetY: 0 } }
    const imageId = mapImageId(parsed.image)
    if (!this.mapImages.has(imageId)) this.mapImages.set(imageId, { ...readImageInfo(parsed.image), bytes: parsed.image })
    const calibration = normaliseCalibration(parsed.calibration)
    const piece: MapPiece = {
      id: this.newId('mappiece'),
      name: name ?? `Map Piece ${this.openMapState.pieces.length + 1}`,
      imageId,
      calibration,
      ...placeRightOf(edge, { calibration }, grid),
      rotation: 0,
    }
    this.openMapState.pieces.push(piece)
    this.resampleBackdrop()
    return piece.id
  }

  private mapPiece(id: string): MapPiece {
    const piece = this.openMapState.pieces.find((p) => p.id === id)
    if (!piece) throw new Error(`No Map Piece with id ${id}`)
    return piece
  }

  private imageOf(piece: MapPiece): StoredMapImage {
    return this.mapImages.get(piece.imageId)!
  }

  /** The middle of a Map Piece's image, in Map pixels. */
  private pieceCentre(piece: MapPiece): Point {
    const image = this.imageOf(piece)
    return pieceToMap({ x: image.width / 2, y: image.height / 2 }, piece, this.openMapState.calibration)
  }

  /** The Map Piece a calibration command is for: the one named, else the front one under `at`, else the only one. */
  private pieceToCalibrate(id: string | undefined, at?: Point): MapPiece {
    if (id !== undefined) return this.mapPiece(id)
    const pieces = this.openMapState.pieces
    if (pieces.length === 0) throw new Error('Import a Map first')
    if (pieces.length === 1) return pieces[0]
    const under = at && frontPieceAt(pieces, at, (p) => pieceBounds(p, this.imageOf(p), this.openMapState.calibration))
    if (!under) throw new Error('Pick the Map Piece to calibrate')
    return under
  }

  /**
   * Gives a Map Piece a new Calibration. The only Map Piece of a Map stays where it is and the Grid is fitted to it,
   * as before Map Pieces. With several, the Grid stays and the piece is scaled to it, keeping its middle in place
   * as near as whole Squares allow, so the other Map Pieces and everything on the Map stay put.
   */
  private calibratePiece(piece: MapPiece, input: Calibration) {
    const calibration = normaliseCalibration(input)
    const grid = this.openMapState.calibration
    if (this.openMapState.pieces.length === 1) {
      const scale = pieceScale(piece, grid)
      const origin = pieceToMap({ x: calibration.offsetX, y: calibration.offsetY }, piece, grid)
      const next = normaliseCalibration({ pixelsPerSquare: calibration.pixelsPerSquare * scale, offsetX: origin.x, offsetY: origin.y })
      piece.col = Math.round((origin.x - next.offsetX) / next.pixelsPerSquare)
      piece.row = Math.round((origin.y - next.offsetY) / next.pixelsPerSquare)
      piece.calibration = calibration
      this.openMapState.calibration = next
    } else {
      const centre = this.pieceCentre(piece)
      piece.calibration = calibration
      Object.assign(piece, placeCentredAt(piece, this.imageOf(piece), grid, centre))
    }
    this.resampleBackdrop()
  }

  /** The Map edge: the bounding rectangle of the Map Pieces, or null without a Map. */
  private mapEdge(pieces: MapPiece[], grid: Calibration): Rect | null {
    return unionRect(pieces.map((p) => pieceBounds(p, this.imageOf(p), grid)))
  }

  /** The image ids of every Map Piece, on the DM Screen (the open Map) or the Player Screen (the shown Map). */
  private shownImageIds(): Set<string> {
    return new Set([...this.openMapState.pieces, ...(this.shownSent()?.pieces ?? [])].map((p) => p.imageId))
  }

  private area(id: string): Area {
    const area = this.openMapState.areas.find((a) => a.id === id)
    if (!area) throw new Error(`No Area with id ${id}`)
    return area
  }

  private shapeIndex(area: Area, shapeId: string): number {
    const index = area.shapes.findIndex((s) => s.id === shapeId)
    if (index < 0) throw new Error(`No Shape with id ${shapeId} in Area ${area.name}`)
    return index
  }

  /** A Token on the open Map, which Map-level commands act on. */
  private token(id: string): Token {
    const token = this.openMapState.tokens.find((t) => t.id === id)
    if (!token) throw new Error(`No Token with id ${id}`)
    return token
  }

  /** A Token on any Map: Combat carries across Maps, so a Combatant's Token may be on another (ADR-0029). */
  private anyToken(id: string): Token {
    const token = this.mapOfToken(id)?.tokens.find((t) => t.id === id)
    if (!token) throw new Error(`No Token with id ${id}`)
    return token
  }

  /** The Map a Token is on. */
  private mapOfToken(id: string): MapState | undefined {
    return this.prep.maps.find((m) => m.tokens.some((t) => t.id === id))
  }

  /** The Map an Effect Marker is on. */
  private mapOfMarker(id: string): MapState | undefined {
    return this.prep.maps.find((m) => m.markers.some((x) => x.id === id))
  }

  /** The Effect Markers on every Map. */
  private allMarkers(): EffectMarker[] {
    return this.prep.maps.flatMap((m) => m.markers)
  }

  private combat(): Combat {
    if (!this.prep.combat) throw new Error('Start combat first')
    return this.prep.combat
  }

  private group(id: string): CombatGroup {
    const group = this.combat().groups?.find((g) => g.id === id)
    if (!group) throw new Error(`No Group with id ${id}`)
    return group
  }

  /**
   * Makes a Group (ADR-0015) of monster Combatants, taking them out of their old Groups: one roll of d20 + the average
   * of their initiative modifiers, and they go together in the turn order, in the order they had. Returns its id.
   */
  private groupCombatants(combatantIds: string[]): string {
    const combat = this.combat()
    const picked = new Set([...new Set(combatantIds)].map((id) => this.combatant(id)))
    if (picked.size < 2) throw new Error('A Group needs two or more Combatants')
    const members = combat.combatants.filter((c) => picked.has(c))
    if (!members.every((c): c is MonsterCombatant => c.kind === 'monster')) throw new Error('Only monsters can be grouped')
    const group: CombatGroup = { id: this.newId('group') }
    const initiative = rollGroupInitiative(members.map((m) => initiativeModifier(this.statBlockOfCombatant(m))), this.rollD20)
    // A Group is Friendly as a whole (ADR-0027): its members follow the first picked.
    const friendly = !!(this.combatant(combatantIds[0]) as MonsterCombatant).friendly
    for (const m of members) {
      m.groupId = group.id
      m.initiative = initiative
      setFlag(m, 'friendly', friendly)
    }
    combat.groups = [...(combat.groups ?? []), group]
    combat.combatants = placeGroupByInitiative(combat.combatants, group.id)
    tidyGroups(combat)
    return group.id
  }

  private combatant(id: string): Combatant {
    const c = this.combat().combatants.find((x) => x.id === id)
    if (!c) throw new Error(`No Combatant with id ${id}`)
    return c
  }

  /** The monster Combatant of a Token, while it is in the Combat. */
  private combatantOfToken(tokenId: string): MonsterCombatant | undefined {
    return this.prep.combat?.combatants.find((c): c is MonsterCombatant => c.kind === 'monster' && c.tokenId === tokenId)
  }

  private lairAction(id: string): LairAction {
    const action = this.prep.lairActions.find((a) => a.id === id)
    if (!action) throw new Error(`No lair action with id ${id}`)
    return action
  }

  private pc(id: string): Pc {
    const pc = this.prep.pcs.find((p) => p.id === id)
    if (!pc) throw new Error(`No PC with id ${id}`)
    return pc
  }

  /** A Token's HP: as the DM set it, else its Stat Block's. */
  private tokenHp(t: Token): Hp {
    const fromStatBlock = this.statBlockOf(t).hp
    return this.mapOfToken(t.id)?.tokenHp[t.id] ?? { current: fromStatBlock, max: fromStatBlock, temp: 0 }
  }

  private statBlockOf(t: Token): ProjectStatBlock {
    // Every Token's copy is kept while the Project is open, and loading checks the file has it.
    const statBlock = this.statBlocks.get(t.statBlockCopyId)
    if (!statBlock) throw new Error(`No Stat Block for the Token ${t.name}`)
    return statBlock
  }

  /** A monster Combatant's Stat Block, through its Token. */
  private statBlockOfCombatant(c: MonsterCombatant): StatBlock {
    return this.statBlockOf(this.anyToken(c.tokenId))
  }

  /** A monster on 0 HP: still on the Map, but its turns are skipped. */
  private isDead(c: Combatant): boolean {
    return c.kind === 'monster' && this.tokenHp(this.anyToken(c.tokenId)).current <= 0
  }

  /** Starts Combat with the given Tokens (else every Token, ADR-0015) and every PC, on the top living turn of Round 1. */
  private startCombat(command: Extract<Command, { type: 'startCombat' }>): CommandResult {
    if (this.prep.combat) throw new Error('Combat is already going on; End combat first')
    const groups = command.groups ?? []
    const ids = command.tokenIds ?? this.openMapState.tokens.map((t) => t.id)
    const combat: Combat = { round: 1, activeId: null, combatants: [], ...(command.lair === false ? { lairOut: true } : {}) }
    this.prep.combat = combat
    const pcIds = command.pcIds ?? this.prep.pcs.map((p) => p.id)
    this.addToCombat(combat, [...ids, ...groups.flatMap((g) => g.tokenIds)], pcIds, { groups, initiatives: command.initiatives })
    // The Project's own lair actions bring in the Lair even when no Token has any; it may take the first turn.
    this.joinLair(combat)
    if (command.order) combat.combatants = inGivenOrder(combat.combatants, command.order)
    tidyGroups(combat)
    this.startFromTop(combat)
    return {}
  }

  /**
   * Adds Tokens, each rolling d20 + initiative modifier (bonus, else Dex), and PCs, each placed by initiative. The Tokens
   * of each of `groups` become a Group that rolls once (ADR-0015), and `initiatives` (by Token or PC id) are used instead
   * of rolls. Ones already in the Combat are left out. A Token with lair actions brings in the Lair (`joinLair`).
   */
  private addToCombat(
    combat: Combat,
    tokenIds: string[],
    pcIds: string[],
    { groups = [], initiatives = {} }: { groups?: GroupSpec[]; initiatives?: Record<string, number | null> } = {},
  ) {
    const tokens = [...new Set(tokenIds)].map((id) => this.anyToken(id))
    const pcs = [...new Set(pcIds)].map((id) => this.pc(id))
    const inCombat = new Set(combat.combatants.flatMap((c) => (c.kind === 'monster' ? [c.tokenId] : c.kind === 'pc' ? [c.pcId] : [])))
    const added: Combatant[] = []
    for (const pc of pcs) {
      if (!inCombat.has(pc.id)) added.push({ id: this.newId('combatant'), kind: 'pc', pcId: pc.id, initiative: wholeOrNull(initiatives[pc.id]) } satisfies PcCombatant)
    }
    // Each Group to make, by its Tokens that join now: its id and its one roll, made when its first Token comes.
    const groupOf = new Map<string, { spec: GroupSpec; tokens: Token[]; group?: CombatGroup; initiative?: number }>()
    for (const spec of groups) {
      const entry = { spec, tokens: [...new Set(spec.tokenIds)].filter((id) => !inCombat.has(id)).map((id) => this.anyToken(id)) }
      if (entry.tokens.length < 2) throw new Error('A Group needs two or more Tokens')
      for (const t of entry.tokens) {
        if (groupOf.has(t.id)) throw new Error(`${t.name} is in two Groups`)
        groupOf.set(t.id, entry)
      }
    }
    for (const t of tokens) {
      if (inCombat.has(t.id)) continue
      const statBlock = this.statBlockOf(t)
      const dexMod = dexModifier(statBlock)
      const entry = groupOf.get(t.id)
      let groupId: string | undefined
      let initiative: number
      if (entry) {
        if (!entry.group) {
          const name = entry.spec.name?.trim()
          entry.group = { id: this.newId('group'), ...(name ? { name } : {}) }
          entry.initiative =
            wholeOrNull(entry.spec.initiative) ?? rollGroupInitiative(entry.tokens.map((m) => initiativeModifier(this.statBlockOf(m))), this.rollD20)
          combat.groups = [...(combat.groups ?? []), entry.group]
        }
        groupId = entry.group.id
        initiative = entry.initiative!
      } else initiative = wholeOrNull(initiatives[t.id]) ?? this.rollD20() + initiativeModifier(statBlock)
      added.push({ id: this.newId('combatant'), kind: 'monster', tokenId: t.id, statBlockId: t.statBlockId, initiative, dexMod, ...(groupId ? { groupId } : {}) } satisfies MonsterCombatant)
    }
    if (combat.combatants.length === 0) combat.combatants = sortByInitiative(added)
    else for (const c of added) combat.combatants = placeByInitiative(combat.combatants, c)
    tidyGroups(combat)
    // A Token that brings lair actions brings in the Lair, or extends the one there.
    if (added.some((c) => c.kind === 'monster' && this.statBlockOfCombatant(c).lairActions?.length)) this.joinLair(combat)
    if (!combat.activeId) this.startFromTop(combat)
  }

  /**
   * The Lair's list (ADR-0013): the lair actions of each Stat Block in the Combat that has them, in turn order,
   * each headed by its name, then the Project's own.
   */
  private lairGroups(combat: Combat): LairView['groups'] {
    const groups = new Map<string, LairView['groups'][number]>()
    for (const c of combat.combatants) {
      if (c.kind !== 'monster' || groups.has(c.statBlockId)) continue
      const token = this.anyToken(c.tokenId)
      const statBlock = this.statBlockOf(token)
      if (statBlock.lairActions?.length) groups.set(c.statBlockId, { name: statBlock.name, tokenId: token.id, actions: structuredClone(statBlock.lairActions) })
    }
    // The Project's own: the typed ones, then each heading of those added from Lair Actions, in the order first added.
    const own = new Map<string | null, LairView['groups'][number]>()
    for (const { name, text, heading } of [...this.prep.lairActions].sort((a, b) => Number(!!a.heading) - Number(!!b.heading))) {
      const key = heading ?? null
      if (!own.has(key)) own.set(key, { name: key, tokenId: null, actions: [] })
      own.get(key)!.actions.push({ name, text })
    }
    return [...groups.values(), ...own.values()]
  }

  /** Adds the one Lair at initiative 20 when it has lair actions to list, is not in the Combat yet and not left out. */
  private joinLair(combat: Combat) {
    if (combat.lairOut || combat.combatants.some((c) => c.kind === 'lair') || this.lairGroups(combat).length === 0) return
    const lair: LairCombatant = { id: this.newId('combatant'), kind: 'lair', initiative: LAIR_INITIATIVE }
    combat.combatants = placeByInitiative(combat.combatants, lair)
  }

  /** Takes the Lair out once nothing in the Combat or the Project gives it a lair action. */
  private dropEmptyLair() {
    const combat = this.prep.combat
    const lair = combat?.combatants.find((c) => c.kind === 'lair')
    if (combat && lair && this.lairGroups(combat).length === 0) this.removeCombatant(lair.id)
  }

  /** Puts the turn on the first Combatant alive, or on nobody when there is none. */
  private startFromTop(combat: Combat) {
    const living = combat.combatants.find((c) => !this.isDead(c))
    combat.activeId = living?.id ?? null
  }

  /** Takes a Combatant out; if it was its turn, the turn moves on to the next living one. */
  private removeCombatant(id: string) {
    const combat = this.combat()
    const wasMonster = combat.combatants.some((c) => c.id === id && c.kind === 'monster')
    if (combat.activeId === id) {
      const next = nextTurn(combat, (c) => c.id === id || this.isDead(c))
      Object.assign(combat, next.activeId === id ? { activeId: null } : next)
    }
    combat.combatants = combat.combatants.filter((c) => c.id !== id)
    tidyGroups(combat)
    if (!combat.activeId) this.startFromTop(combat)
    if (wasMonster) this.dropEmptyLair()
    // Its Conditions go with it; durations tied to its turns could never end, so they are dropped.
    for (const key of ['conditions', 'endedConditions'] as const) {
      const kept = (combat[key] ?? []).filter((c) => c.combatantId !== id)
      for (const c of kept) if (c.ends?.combatantId === id) delete c.ends
      setOrUnset(combat, key, kept)
    }
    // So does its Concentrating mark, with its notices.
    for (const key of ['concentration', 'endedConcentration'] as const) {
      const kept = (combat[key] ?? []).filter((m) => m.combatantId !== id)
      for (const m of kept) if (m.ends?.combatantId === id) delete m.ends
      setOrUnset(combat, key, kept)
    }
    setOrUnset(combat, 'concentrationNotices', (combat.concentrationNotices ?? []).filter((n) => n.combatantId !== id))
  }

  private condition(id: string): Condition {
    const c = this.combat().conditions?.find((x) => x.id === id)
    if (!c) throw new Error(`No Condition with id ${id}`)
    return c
  }

  private addCondition(command: Extract<Command, { type: 'addCondition' }>): string {
    const combat = this.combat()
    const combatantId = this.combatant(command.combatantId).id
    const ends = command.ends && this.turnBoundary(command.ends)
    const base = { id: this.newId('condition'), combatantId, ...(ends ? { ends } : {}) }
    let condition: Condition
    if (command.condition !== undefined) {
      if (!isFiveECondition(command.condition)) throw new Error(`No 5e condition ${command.condition}`)
      const has = combat.conditions?.some((c) => c.combatantId === combatantId && c.kind === '5e' && c.condition === command.condition)
      if (has) throw new Error(`Already ${fiveELabel(command.condition)}`)
      condition = { ...base, kind: '5e', condition: command.condition }
    } else if (command.custom !== undefined) {
      const name = command.custom.name?.trim()
      if (!name) throw new Error('A Custom Condition needs a name')
      const key = customConditionKey(name)
      const has = combat.conditions?.find((c) => c.combatantId === combatantId && c.kind === 'custom' && customConditionKey(c.name) === key)
      if (has) throw new Error(`Already ${conditionLabel(has)}`)
      const description = command.custom.description?.trim()
      const copy: CustomCondition = { name, ...(description ? { description } : {}) }
      this.dropForgottenIcon(conditionIconKey({ kind: 'custom', name }))
      condition = { ...base, kind: 'custom', ...copy }
    } else {
      const tag = command.tag?.trim()
      if (!tag) throw new Error('A tag needs some text')
      condition = { ...base, kind: 'tag', tag }
    }
    combat.conditions = [...(combat.conditions ?? []), condition]
    return condition.id
  }

  /** Marks every member of a Group Friendly, or not: a Group is Friendly as a whole (ADR-0027). */
  private setGroupFriendly(groupId: string, friendly: boolean) {
    for (const m of groupMembers(this.combat().combatants, groupId)) setFlag(m as MonsterCombatant, 'friendly', friendly)
  }

  /** When a Condition or Effect Marker with this duration, set now, ends. */
  private turnBoundary(duration: TurnDuration): TurnBoundary {
    if (duration.at !== 'start' && duration.at !== 'end') throw new Error('A duration ends at the start or end of a turn')
    return boundaryAfter(this.combat(), this.combatant(duration.combatantId).id, duration.at, duration.rounds)
  }

  private concentrationNotice(id: string): ConcentrationNotice {
    const notice = this.combat().concentrationNotices?.find((n) => n.id === id)
    if (!notice) throw new Error(`No Concentration notice with id ${id}`)
    return notice
  }

  /**
   * After a Token's HP changed by `damage` (0 or less: none): a Concentrating monster on 0 HP stops Concentrating; one
   * still standing that took damage has a Concentration save to make.
   */
  private afterHpChange(tokenId: string, damage: number) {
    const combatant = this.combatantOfToken(tokenId)
    if (!combatant || !concentrationOf(this.prep.combat, combatant.id)) return
    const combat = this.combat()
    if (this.tokenHp(this.anyToken(tokenId)).current <= 0) this.endConcentration(combatant.id)
    else if (damage > 0) {
      const notice: ConcentrationNotice = { id: this.newId('notice'), kind: 'save', combatantId: combatant.id, dc: concentrationSaveDc(damage) }
      combat.concentrationNotices = [...(combat.concentrationNotices ?? []), notice]
    }
  }

  /** Marks a Combatant Concentrating, replacing (and so ending) any mark it had; returns the new mark's id. */
  private markConcentrating(combatantId: string, spell: string | undefined, ends: TurnBoundary | undefined): string {
    const combat = this.combat()
    const name = spell?.trim()
    const mark: Concentration = { id: this.newId('concentration'), combatantId, ...(name ? { spell: name } : {}), ...(ends ? { ends } : {}) }
    this.endConcentration(combatantId)
    combat.concentration = [...(combat.concentration ?? []), mark]
    return mark.id
  }

  /**
   * After placing an Effect Marker from a concentration Spell: in Combat, its caster's Combatant is marked Concentrating
   * on it, and the marker is that Token's to offer for removal once the mark ends. Outside Combat nothing happens.
   */
  private concentrateOn(marker: EffectMarker, concentration: EffectMarkerInput['concentration']) {
    const caster = concentration && this.combatantOfToken(concentration.tokenId)
    if (!concentration || !caster) return
    marker.casterTokenId = concentration.tokenId
    const ends = concentration.rounds ? this.turnBoundary({ combatantId: caster.id, at: 'start', rounds: concentration.rounds }) : undefined
    this.markConcentrating(caster.id, marker.label, ends)
  }

  /**
   * Ends a Combatant's Concentrating mark, if it has one: its save notices go, and the Effect Markers its Token cast are
   * offered for removal (nothing is removed by itself).
   */
  private endConcentration(combatantId: string) {
    const combat = this.combat()
    const mark = concentrationOf(this.prep.combat, combatantId)
    if (!mark) return
    setOrUnset(combat, 'concentration', combat.concentration!.filter((m) => m !== mark))
    this.offerCastMarkers(combat, mark)
  }

  /** After a Combatant's mark ended: drops its save notices and offers the Effect Markers its Token cast, if any. */
  private offerCastMarkers(combat: Combat, mark: Concentration) {
    const notices = withoutSaves(combat.concentrationNotices ?? [], mark.combatantId)
    const c = combat.combatants.find((x) => x.id === mark.combatantId)
    const markerIds = c?.kind === 'monster' ? this.allMarkers().filter((m) => m.casterTokenId === c.tokenId).map((m) => m.id) : []
    if (markerIds.length) notices.push({ id: this.newId('notice'), kind: 'markers', combatantId: mark.combatantId, ...(mark.spell ? { spell: mark.spell } : {}), markerIds, markId: mark.id })
    setOrUnset(combat, 'concentrationNotices', notices)
  }

  private concentrationView(combat: Combat, combatantId: string): ConcentrationView | null {
    const mark = concentrationOf(combat, combatantId)
    if (!mark) return null
    return { spell: mark.spell ?? null, ends: this.endsView(combat, mark.ends), turnsLeft: mark.ends ? turnsLeft(combat, mark.ends) : null }
  }

  /** When a Condition or Concentration ends, as the DM sees it: with the name of the Combatant whose turn it is. */
  private endsView(combat: Combat, ends: TurnBoundary | undefined): ConditionView['ends'] {
    if (!ends) return null
    return { combatantId: ends.combatantId, combatantName: this.combatantName(combat, ends.combatantId), at: ends.at, round: ends.round }
  }

  private combatantName(combat: Combat, id: string): string {
    const c = combat.combatants.find((x) => x.id === id)
    return c ? this.combatantFacts(c).name : ''
  }

  private conditionViews(combat: Combat, combatantId: string): ConditionView[] {
    return conditionsOn(combat, combatantId).map((c) => ({
        id: c.id,
        kind: c.kind,
        name: conditionName(c),
        label: conditionLabel(c),
        ...(c.kind === 'custom' && c.description ? { description: c.description } : {}),
        ends: this.endsView(combat, c.ends),
        turnsLeft: c.ends ? turnsLeft(combat, c.ends) : null,
      }))
  }

  /** Takes out monster Combatants whose Token was deleted (or Reverted away). */
  private dropCombatantsWithoutTokens() {
    const combat = this.prep.combat
    if (!combat) return
    const tokenIds = new Set(this.prep.maps.flatMap((m) => m.tokens).map((t) => t.id))
    for (const c of [...combat.combatants]) if (c.kind === 'monster' && !tokenIds.has(c.tokenId)) this.removeCombatant(c.id)
  }

  /**
   * What every view of a Combatant starts from: its name (a monster's Token's, a PC's, or "Lair"), and for a monster
   * its Token, HP and Health Description. Dead only for a monster on 0 HP.
   */
  private combatantFacts(c: Combatant): { name: string; token: Token | null; hp: Hp | null; health: HealthDescription | null; dead: boolean } {
    if (c.kind !== 'monster') return { name: c.kind === 'pc' ? this.pc(c.pcId).name : LAIR_NAME, token: null, hp: null, health: null, dead: false }
    const token = this.anyToken(c.tokenId)
    const hp = this.tokenHp(token)
    const health = healthDescription(hp)
    return { name: token.name, token, hp, health, dead: health === 'Dead' }
  }

  /** The 5e and Custom Conditions players see, by Combatant, with their turns left: PCs, and monsters whose Token is among `tokenIds`. */
  private combatConditions(tokenIds: Set<string>): Record<string, PlayerConditionView[]> {
    const combat = this.prep.combat
    const seen: Record<string, PlayerConditionView[]> = {}
    for (const c of combat?.combatants ?? []) {
      if (c.kind === 'monster' && !tokenIds.has(c.tokenId)) continue
      const shown = playerConditionsOn(combat!, c.id).map(({ view }) => view)
      if (shown.length) seen[c.id] = shown
    }
    return seen
  }

  private combatView(combat: Combat): CombatView {
    const active = activeCombatant(combat)
    return {
      round: combat.round,
      groups: (combat.groups ?? []).map((g): GroupView => {
        const members = groupMembers(combat.combatants, g.id)
        return { ...groupSummary(g, members, (m) => this.statBlockOfCombatant(m).name), active: members.some((m) => m === active), friendly: isFriendlyGroup(members) }
      }),
      combatants: combat.combatants.map((c): CombatantView => {
        const { name, token, hp, health, dead } = this.combatantFacts(c)
        const groupId = (c.kind === 'monster' && c.groupId) || null
        const isNew = c.kind === 'monster' && !!c.isNew
        const base = { id: c.id, kind: c.kind, name, initiative: c.initiative, active: c === active, conditions: this.conditionViews(combat, c.id), concentrating: this.concentrationView(combat, c.id), dead, groupId, isNew }
        if (c.kind !== 'monster' || !token || !hp) {
          const lair = c.kind === 'lair' ? { used: !!c.used, groups: this.lairGroups(combat) } : null
          const reactionUsed = c.kind === 'lair' ? null : !!c.reactionUsed
          return { ...base, reactionUsed, legendary: null, tokenId: null, mapId: null, statBlock: null, pcId: c.kind === 'pc' ? c.pcId : null, hp: null, health: null, healthHidden: false, friendly: false, lair }
        }
        const statBlock = this.statBlockOf(token)
        const perRound = legendaryPerRound(statBlock)
        return {
          ...base,
          tokenId: token.id,
          mapId: this.mapOfToken(token.id)!.id,
          statBlock: structuredClone(statBlock),
          pcId: null,
          hp: { ...hp },
          health,
          healthHidden: !!c.healthHidden,
          friendly: !!c.friendly,
          reactionUsed: !!c.reactionUsed,
          legendary: perRound === null ? null : { used: c.legendaryUsed ?? 0, perRound },
          lair: null,
        }
      }),
      ended: (combat.endedNotice ?? []).flatMap((id): EndedView[] => {
        const c = combat.endedConditions?.find((x) => x.id === id)
        const on = c && combat.combatants.find((x) => x.id === c.combatantId)
        if (c) return on ? [{ kind: 'condition', label: conditionLabel(c), combatantName: this.combatantFacts(on).name }] : []
        const mark = combat.endedConcentration?.find((x) => x.id === id)
        const holder = mark && combat.combatants.find((x) => x.id === mark.combatantId)
        if (mark) return holder ? [{ kind: 'concentration', label: concentrationLabel(mark), combatantName: this.combatantFacts(holder).name }] : []
        const m = this.prep.maps.flatMap((x) => x.endedMarkers ?? []).find((x) => x.id === id)
        return m ? [{ kind: 'effectMarker', label: m.label || 'Effect Marker' }] : []
      }),
      concentrationNotices: (combat.concentrationNotices ?? []).flatMap((n): ConcentrationNoticeView[] => {
        const combatantName = this.combatantName(combat, n.combatantId)
        if (n.kind === 'save') return [{ id: n.id, kind: 'save', combatantName, dc: n.dc }]
        // Effect Markers already removed drop out of the offer, and with none left so does the notice.
        const markers = n.markerIds.flatMap((id) => {
          const m = this.allMarkers().find((x) => x.id === id)
          return m ? [{ id: m.id, label: m.label || 'Effect Marker' }] : []
        })
        return markers.length ? [{ id: n.id, kind: 'markers', combatantName, spell: n.spell ?? null, markers }] : []
      }),
    }
  }

  /** Places a Token, copying its Stat Block and Token Image into the Project; returns its id. */
  private addToken(statBlock: StatBlock, image: Uint8Array | undefined, at: Point, offGrid?: boolean): string {
    if (!statBlock?.id || !statBlock.name || tokenSquares(statBlock.size) === undefined) throw new Error('Pick a Stat Block to place')
    const centre = offGrid ? finitePoint(at) : snapTokenCentre(at, statBlock.size, this.openMapState.calibration)
    let imageId: string | undefined
    if (image) {
      if (readImageInfo(image).mime !== 'image/webp') throw new Error('A Token Image must be WebP')
      imageId = contentId('token-image', image)
      if (!this.tokenImages.has(imageId)) this.tokenImages.set(imageId, new Uint8Array(image))
    }
    const { image: _libraryPath, ...copy } = statBlock
    const statBlockCopyId = this.keepStatBlockCopy(copy)
    // Numbered across the Project, as the Combat Tracker lists every Map's Tokens together (ADR-0029).
    const number = 1 + Math.max(0, ...this.prep.maps.flatMap((m) => m.tokens).filter((t) => t.statBlockId === statBlock.id).map((t) => t.number))
    const token: Token = {
      id: this.newId('token'),
      statBlockId: statBlock.id,
      statBlockCopyId,
      number,
      name: `${statBlock.name} ${number}`,
      label: tokenLabel(statBlock.name, number),
      colour: statBlock.colour ?? DEFAULT_TOKEN_COLOUR,
      size: statBlock.size,
      centre,
      ...(imageId ? { imageId } : {}),
      hiddenFromPlayers: false,
    }
    this.openMapState.tokens.push(token)
    return token.id
  }

  /** Stores a Stat Block copy under its content hash, sharing an identical copy already stored; returns its id. */
  private keepStatBlockCopy(copy: ProjectStatBlock): string {
    const json = JSON.stringify(copy)
    const base = contentId('stat-block', new TextEncoder().encode(json))
    for (let n = 1; ; n++) {
      const id = n === 1 ? base : `${base}-${n}`
      const kept = this.statBlocks.get(id)
      if (!kept) this.statBlocks.set(id, structuredClone(copy))
      if (!kept || JSON.stringify(kept) === json) return id
    }
  }

  private tokenView(t: Token): TokenView {
    const statBlock = this.statBlockOf(t)
    const hp = this.tokenHp(t)
    const health = healthDescription(hp)
    const combatant = this.combatantOfToken(t.id)
    return {
      ...playerTokenView(t, this.openMapState.calibration),
      name: t.name,
      size: t.size,
      hiddenFromPlayers: t.hiddenFromPlayers,
      visibleToPlayers: tokenVisibleToPlayers(t, this.openMapState.areas, this.view.revealed, this.openMapState.calibration, this.openMapState.clearings),
      statBlock: structuredClone(statBlock),
      hp: { ...hp },
      health,
      combatantId: combatant?.id ?? null,
      ...(combatant && { moved: { ...(combatant.moved ?? { feet: 0, diagonals: 0 }), ownTurn: takingTurn(this.prep.combat!, combatant) } }),
      ...(t.path ? { path: t.path.map((p) => ({ ...p })) } : {}),
      ...(combatant && {
        marks: { active: activeCombatant(this.prep.combat!) === combatant, health: healthMark(health), hp: { ...hp }, conditions: this.tokenConditions(combatant.id), ...(concentrationOf(this.prep.combat, combatant.id) ? { concentrating: true as const } : {}) },
      }),
    }
  }

  /**
   * A Sent Token as players see it, with its marks while it is a Combatant: live, since the tracker is (ADR-0013). Only
   * Tokens players can see get here, so a mark never gives away a hidden or Fogged one.
   */
  private playerTokenWithMarks(t: Token, calibration: Calibration): PlayerTokenView {
    const view = sentTokenView(t, calibration)
    const combatant = this.combatantOfToken(t.id)
    if (!combatant) return view
    const { health } = this.combatantFacts(combatant)
    const concentrating = concentrationOf(this.prep.combat, combatant.id) ? { concentrating: true as const } : {}
    const conditions = this.tokenConditions(combatant.id)
    return {
      ...view,
      marks: { active: activeCombatant(this.prep.combat!) === combatant, health: combatant.healthHidden ? null : healthMark(health), ...concentrating, ...(conditions.length ? { conditions } : {}) },
    }
  }

  /**
   * A Combatant's Condition Icons (ADR-0032), on its Token and its Strip card: its 5e and Custom Conditions as players
   * see them, never a Tag.
   */
  private tokenConditions(combatantId: string): TokenConditionMark[] {
    return playerConditionsOn(this.prep.combat!, combatantId).map(({ view }) => {
      const icon = this.iconOf(view)
      return icon ? { ...view, icon } : view
    })
  }

  /**
   * Moves a Token through `waypoints` and keeps the Path (ADR-0026). A Token on the Grid stays on it, each waypoint
   * snapped as a placed Token; an Off-Grid one's waypoints stay as given.
   */
  private moveAlongPath(token: Token, waypoints: Point[]) {
    const c = this.openMapState.calibration
    const onGrid = isOnGrid(token.centre, token.size, c)
    const path = [token.centre]
    for (const p of waypoints) {
      const at = onGrid ? snapTokenCentre(p, token.size, c) : finitePoint(p)
      if (!samePoint(at, path[path.length - 1])) path.push(at)
    }
    if (path.length < 2) throw new Error('A Path needs a waypoint away from the Token')
    token.centre = path[path.length - 1]
    token.path = path
    this.countMove(token, path)
  }

  /**
   * Adds a move through `points` to the movement this turn of the Token's monster Combatant (ADR-0026), if it is that
   * Combatant's turn or its Group's: measured on the Grid, carrying the diagonal parity on, unless a point is Off-Grid.
   */
  private countMove(token: Token, points: Point[]) {
    const c = this.combatantOfToken(token.id)
    if (!c || !takingTurn(this.combat(), c)) return
    const cal = this.openMapState.calibration
    c.moved = addMove(c.moved, points, cal, points.some((p) => !isOnGrid(p, token.size, cal)))
  }

  /** Moves Tokens and an Effect Marker whole Squares, keeping what is on the Grid snapped and what is Off-Grid exact. */
  private nudge(tokenIds: string[], markerId: string | null, by: SquarePosition) {
    const c = this.openMapState.calibration
    const step = { x: by.col * c.pixelsPerSquare, y: by.row * c.pixelsPerSquare }
    for (const id of tokenIds) {
      const token = this.token(id)
      const from = token.centre
      token.centre = movedKeepingSnap(token.centre, step, (p) => snapTokenCentre(p, token.size, c))
      delete token.path
      this.countMove(token, [from, token.centre])
    }
    if (markerId) {
      const marker = this.marker(markerId)
      marker.origin = movedKeepingSnap(marker.origin, step, (p) => snapToHalfSquare(p, c))
    }
  }

  private marker(id: string): EffectMarker {
    const marker = this.openMapState.markers.find((m) => m.id === id)
    if (!marker) throw new Error(`No Effect Marker with id ${id}`)
    return marker
  }

  /** A marker with every field at its default and no id yet; the caller gives it one once it is valid. */
  private newMarker(kind: EffectKind): EffectMarker {
    return { id: '', kind, origin: { x: 0, y: 0 }, sizeFt: 5, widthFt: 5, rotation: 0, colour: DEFAULT_MARKER_COLOUR, label: '', hiddenFromPlayers: false }
  }

  private applyMarkerChanges(marker: EffectMarker, changes: EffectMarkerChanges) {
    const positive = (v: number, what: string) => {
      if (!(v > 0) || !Number.isFinite(v)) throw new Error(`${what} must be a positive number of feet`)
      return v
    }
    // Origins snap to half-Square points, so odd-Square-wide Lines and cubes cover whole Squares.
    if (changes.origin) marker.origin = changes.offGrid ? finitePoint(changes.origin) : snapToHalfSquare(changes.origin, this.openMapState.calibration)
    if (changes.sizeFt !== undefined) marker.sizeFt = positive(changes.sizeFt, 'Size')
    if (changes.widthFt !== undefined) marker.widthFt = positive(changes.widthFt, 'Width')
    if (changes.rotation !== undefined) marker.rotation = normaliseRotation(changes.rotation)
    if (changes.colour !== undefined) marker.colour = changes.colour
    if (changes.label !== undefined) marker.label = changes.label
    if (changes.hiddenFromPlayers !== undefined) marker.hiddenFromPlayers = changes.hiddenFromPlayers
    if (changes.duration !== undefined) {
      // The caster stays its caster when the DM later changes how long it lasts.
      if (changes.duration && changes.duration !== 'instantaneous' && changes.duration.tokenId !== undefined) marker.casterTokenId = changes.duration.tokenId
      const expiry = this.markerExpiry(changes.duration)
      if (expiry) marker.expiry = expiry
      else delete marker.expiry
    }
  }

  /** When an Effect Marker with this duration, placed now, ends; null outside Combat or without a duration. */
  private markerExpiry(duration: EffectDuration | null): EffectMarkerExpiry | null {
    const combat = this.prep.combat
    if (!combat || duration === null) return null
    if (!combat.activeId) return null
    // Instantaneous: done once the turn it was placed in ends.
    if (duration === 'instantaneous') return { combatantId: combat.activeId, at: 'end', round: combat.round, instantaneous: true }
    const caster = duration.tokenId === undefined ? undefined : this.combatantOfToken(duration.tokenId)
    return this.turnBoundary({ combatantId: duration.combatantId ?? caster?.id ?? combat.activeId, at: duration.at ?? 'start', rounds: duration.rounds })
  }

  /**
   * After Next turn (`forward`), ends the Conditions and removes the Effect Markers whose duration has run out, and
   * names them in the notice; after Previous turn, brings back those that are no longer due and clears the notice.
   */
  private stepDurations(combat: Combat, forward: boolean) {
    const conditions = stepTurnEnds(combat, forward, { live: combat.conditions ?? [], ended: combat.endedConditions ?? [] }, (c) => c.ends)
    // Effect Markers end on every Map: Combat carries across them (ADR-0029).
    const markerSteps = this.prep.maps.map((map) => ({ map, step: stepTurnEnds(combat, forward, { live: map.markers, ended: map.endedMarkers ?? [] }, (m) => m.expiry) }))
    const justEndedMarkers = markerSteps.flatMap(({ step }) => step.justEnded)
    const marks = stepTurnEnds(combat, forward, { live: combat.concentration ?? [], ended: combat.endedConcentration ?? [] }, (m) => m.ends)
    setOrUnset(combat, 'conditions', conditions.live)
    setOrUnset(combat, 'endedConditions', conditions.ended)
    // A mark brought back by Previous turn never stands beside one the DM set since: that Combatant keeps the newer one.
    const live = oneMarkEach(marks.live)
    setOrUnset(combat, 'concentration', live)
    setOrUnset(combat, 'endedConcentration', marks.ended.filter((m) => !live.includes(m)))
    for (const mark of marks.justEnded) this.offerCastMarkers(combat, mark)
    // A mark brought back takes back the removal offer its ending raised.
    setOrUnset(combat, 'concentrationNotices', withoutOffersOf(combat.concentrationNotices ?? [], live))
    for (const { map, step } of markerSteps) {
      map.markers = step.live
      setOrUnset(map, 'endedMarkers', step.ended)
    }
    // Instantaneous Effect Markers go without a notice.
    const notice = [...conditions.justEnded, ...marks.justEnded, ...justEndedMarkers.filter((m) => !m.expiry?.instantaneous)].map((x) => x.id)
    setOrUnset(combat, 'endedNotice', notice)
    // A drag of a marker that just went is over.
    if (justEndedMarkers.length) this.inProgress = null
  }

  private markerView(m: EffectMarker, calibration: Calibration): EffectMarkerView {
    return { ...effectMarkerView(m, calibration.pixelsPerSquare), ...(m.expiry ? { expiry: { ...m.expiry } } : {}) }
  }

  private newId(prefix: string): string {
    return `${prefix}-${++this.idCounter}`
  }

  private makeShape(input: ShapeInput): Shape {
    const id = this.newId('shape')
    if (input.kind === 'rectangle') {
      const a = this.snapToGrid(input.from)
      const b = this.snapToGrid(input.to)
      const [x0, x1] = [Math.min(a.x, b.x), Math.max(a.x, b.x)]
      const [y0, y1] = [Math.min(a.y, b.y), Math.max(a.y, b.y)]
      return { id, kind: 'rectangle', points: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }] }
    }
    return { id, kind: 'polygon', points: input.points.map((p) => (p.offGrid ? finitePoint(p) : this.snapToGrid(p))) }
  }

  /** Nearest Grid intersection, in Map pixels. */
  private snapToGrid(p: Point): Point {
    return snapToGrid(p, this.openMapState.calibration)
  }

  private areaView(a: Area): AreaView {
    return {
      id: a.id,
      name: a.name,
      revealed: this.view.revealed.has(a.id),
      inverse: !!a.inverse,
      shapes: a.shapes.map((s) => ({ id: s.id, kind: s.kind, points: s.points.map((p) => ({ ...p })) })),
    }
  }

  private mapInfo(id: string, pieces: MapPiece[], grid: Calibration): MapInfo | null {
    const edge = this.mapEdge(pieces, grid)
    if (!edge) return null
    return { id, ...edge, pieces: pieces.map((p) => this.pieceView(p, grid)) }
  }

  private pieceView(piece: MapPiece, grid: Calibration): MapPieceView {
    const image = this.imageOf(piece)
    return {
      id: piece.id,
      name: piece.name,
      imageId: piece.imageId,
      mime: image.mime,
      imageWidth: image.width,
      imageHeight: image.height,
      calibration: { ...piece.calibration },
      col: piece.col,
      row: piece.row,
      rotation: piece.rotation,
      origin: pieceOrigin(piece, grid),
      scale: pieceScale(piece, grid),
      bounds: pieceBounds(piece, image, grid),
    }
  }

  /**
   * Move to Map: takes a Token, with its HP, off its Map and puts it at the centre of the other Map's Player Viewport,
   * snapped to that Map's Grid. Its Combatant names it by id, so it keeps its place in the Combat and its Conditions.
   */
  private moveTokenToMap(tokenId: string, mapId: string) {
    const token = this.anyToken(tokenId)
    const from = this.mapOfToken(tokenId)!
    const to = this.mapById(mapId)
    if (to === from) throw new Error(`${token.name} is already on ${to.name}`)
    const { mapRect } = viewportView(to.calibration, this.liveOf(to.id).viewport, this.display)
    token.centre = snapTokenCentre({ x: mapRect.x + mapRect.width / 2, y: mapRect.y + mapRect.height / 2 }, token.size, to.calibration)
    delete token.path
    from.tokens = from.tokens.filter((t) => t !== token)
    to.tokens.push(token)
    const hp = from.tokenHp[tokenId]
    delete from.tokenHp[tokenId]
    if (hp) to.tokenHp[tokenId] = hp
  }

  private centreViewportOn(centre: Point) {
    const { col, row } = toSquares(centre, this.openMapState.calibration)
    const { squaresAcross, squaresDown } = this.liveViewportView()
    this.moveViewportTo(this.squarePosition({ col: col - squaresAcross / 2, row: row - squaresDown / 2 }))
  }

  /** Moves the open Map's Player Viewport, keeping its rotation and Player Zoom. */
  private moveViewportTo({ col, row }: SquarePosition) {
    const { rotation, zoom } = this.view.viewport
    this.view.viewport = { col, row, rotation, zoom }
  }

  /** A top-left corner in Squares, on whole Squares at Table Scale (ADR 0003) and as given otherwise (ADR 0009). */
  private squarePosition({ col, row }: SquarePosition): SquarePosition {
    return isTableScale(this.view.viewport.zoom) ? { col: Math.round(col), row: Math.round(row) } : { col, row }
  }

  private liveViewportView(): PlayerViewportView {
    return viewportView(this.openMapState.calibration, this.viewportPosition(), this.display)
  }

  /** The Player Zoom that fits the whole Map at the DM Screen's current rotation and Calibration. */
  private fitZoom(): number | null {
    return fitMapZoom(this.mapEdge(this.openMapState.pieces, this.openMapState.calibration), this.openMapState.calibration, this.display, this.view.viewport.rotation, squarePxFor(this.display))
  }

  private minZoom(): number {
    return minPlayerZoom(this.fitZoom())
  }

}

/** The Areas players were Sent, under the names the DM has given them since: names never reach players. */
function revertedAreas(live: Area[], sent: Area[]): Area[] {
  const names = new Map(live.map((a) => [a.id, a.name]))
  return sent.map((a) => ({ ...a, name: names.get(a.id) ?? a.name }))
}

/** The Conditions on one Combatant, in the order added. */
function conditionsOn(combat: Combat, combatantId: string): Condition[] {
  return (combat.conditions ?? []).filter((c) => c.combatantId === combatantId)
}

/** Sets an optional list, or unsets it when empty, so "none" is always stored the same way. */
function setOrUnset<O extends object, K extends keyof O>(owner: O, key: K, list: NonNullable<O[K]> & unknown[]) {
  if (list.length) owner[key] = list
  else delete owner[key]
}

/** Sets or clears an optional `true` flag, so an unset one is never saved as false. */
function setFlag<T extends object, K extends keyof T>(owner: T, key: K, on: boolean) {
  if (on) owner[key] = true as T[K]
  else delete owner[key]
}

/** A Group is Friendly as a whole (ADR-0027): its members are all marked or all not, so its first one says. */
function isFriendlyGroup(members: Combatant[]): boolean {
  const first = members[0]
  return first?.kind === 'monster' && !!first.friendly
}

/** A Project not yet imported: one blank Map, and nothing shared yet. */
function emptyPrep(): PrepState {
  return { maps: [emptyMap(BLANK_MAP_ID, 'Untitled', { ...DEFAULT_CALIBRATION })], combat: null, pcs: [], lairActions: [] }
}

function emptyMap(id: string, name: string, calibration: Calibration): MapState {
  return { id, name, calibration, pieces: [], areas: [], markers: [], tokens: [], tokenHp: {} }
}

/** A Map's state outside undo before anything is revealed, moved or Sent: the Player Viewport at the Grid origin at Table Scale. */
function newLive(): MapLive {
  return { revealed: new Set(), viewport: { col: 0, row: 0, rotation: 0, zoom: 1 }, gridOverlay: false, sent: null }
}

/** How many legendary actions a Stat Block takes per round (3 when left out), or null without legendary actions. */
function legendaryPerRound(statBlock: Pick<StatBlock, 'legendaryActions' | 'legendaryActionsPerRound'>): number | null {
  return statBlock.legendaryActions?.length ? (statBlock.legendaryActionsPerRound ?? 3) : null
}

/**
 * The Combatants and Tokens a command changes, for clearing the "new" mark (ADR-0015). Moving a Token on the Map does
 * not count: the DM may shuffle it without having looked at its turn.
 */
function changedCombatants(command: Command, combat: Combat): { combatantIds: string[]; tokenIds: string[] } {
  const ids = (combatantIds: string[]) => ({ combatantIds, tokenIds: [] })
  const membersOf = (groupId: string) => groupMembers(combat.combatants, groupId).map((m) => m.id)
  /** A Group member's change reaches the whole Group (one initiative, one place in the order). */
  const withGroup = (combatantId: string) => {
    const c = combat.combatants.find((x) => x.id === combatantId)
    return c?.kind === 'monster' && c.groupId ? membersOf(c.groupId) : [combatantId]
  }
  const conditionOwner = (conditionId: string) => combat.conditions?.find((x) => x.id === conditionId)?.combatantId
  switch (command.type) {
    case 'setInitiative':
      return ids(withGroup(command.combatantId))
    case 'moveCombatant':
    case 'joinGroup':
    case 'leaveGroup':
    case 'setHealthHidden':
    case 'setReactionUsed':
    case 'setLegendaryActionsUsed':
    case 'addCondition':
      return ids([command.combatantId])
    case 'removeCondition':
    case 'setConditionDuration': {
      const owner = conditionOwner(command.conditionId)
      return ids(owner ? [owner] : [])
    }
    case 'groupCombatants':
      return ids(command.combatantIds)
    case 'ungroup':
    case 'renameGroup':
    case 'moveGroup':
      return ids(membersOf(command.groupId))
    case 'changeHp':
    case 'setHp':
    case 'updateToken':
      return { combatantIds: [], tokenIds: [command.tokenId] }
    default:
      return ids([])
  }
}

/** Which selection a nudge moves, in which run, so consecutive nudges of the same selection in one run share one undo step. */
function nudgeKey(command: Extract<Command, { type: 'nudge' }>): string {
  return JSON.stringify([[...command.tokenIds].sort(), command.markerId ?? null, command.run ?? null])
}

/** A point moved by `step`: snapped again if it was on a snap point (`snap` leaves it where it is), else exactly. */
function movedKeepingSnap(from: Point, step: Point, snap: (p: Point) => Point): Point {
  const to = { x: from.x + step.x, y: from.y + step.y }
  return samePoint(snap(from), from) ? snap(to) : to
}

/** The Conditions on a Combatant that players may see, each as they see it with its turns left, and when it ends. */
function playerConditionsOn(combat: Combat, combatantId: string): { view: PlayerConditionView; ends: TurnBoundary | undefined }[] {
  return conditionsOn(combat, combatantId).flatMap((k) => {
    const p = playerCondition(k)
    return p ? [{ view: { ...p, turnsLeft: k.ends ? turnsLeft(combat, k.ends) : null }, ends: k.ends }] : []
  })
}

/** Whether two Map points are the same, allowing for rounding. */
function samePoint(a: Point, b: Point): boolean {
  return Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6
}


/** A whole-number initiative the DM gave, else null. */
function wholeOrNull(n: number | null | undefined): number | null {
  return typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : null
}

function lairActionText(name: string, text: string): { name: string; text: string } {
  if (!name.trim()) throw new Error('A lair action needs a name')
  return { name: name.trim(), text }
}

function pcName(name: string): string {
  if (!name.trim()) throw new Error('A PC needs a name')
  return name.trim()
}

/** The Tokens players were Sent, under the names the DM has given them since: names never reach players. */
function revertedTokens(live: Token[], sent: Token[]): Token[] {
  const names = new Map(live.map((t) => [t.id, t.name]))
  return sent.map(({ path: _sentPath, ...t }) => ({ ...t, name: names.get(t.id) ?? t.name }))
}

/** What players see of a Token, to tell which Tokens have Unsent Changes; undefined for none. */
function playerFacing(t: Token | undefined) {
  if (!t) return undefined
  return { label: t.label, colour: t.colour, size: t.size, centre: t.centre, imageId: t.imageId ?? null, hidden: t.hiddenFromPlayers }
}

function applyTokenChanges(token: Token, changes: TokenChanges) {
  if (changes.name !== undefined) {
    if (!changes.name.trim()) throw new Error('A Token needs a name')
    token.name = changes.name.trim()
  }
  if (changes.label !== undefined) {
    if (!changes.label.trim()) throw new Error('A Token needs a Token Label')
    token.label = changes.label.trim()
  }
  if (changes.colour !== undefined) {
    if (!/^#[0-9a-f]{6}$/i.test(changes.colour)) throw new Error('Token colour must look like #rrggbb')
    token.colour = changes.colour.toLowerCase()
  }
  if (changes.hiddenFromPlayers !== undefined) token.hiddenFromPlayers = changes.hiddenFromPlayers
}

/**
 * Players see a Token unless it is hidden from them or all of it is under Fog: outside every revealed Area and every
 * Clearing (ADR-0016, ADR-0030). This one rule decides the Player Screen drawing, the Turn Order Strip cards, the DM
 * Screen fading and the Start combat screen's eye-off mark.
 */
function tokenVisibleToPlayers(t: Token, areas: Area[], revealed: Set<string>, calibration: Calibration, clearings: ClearingStroke[] = []): boolean {
  const diameter = tokenSquares(t.size) * calibration.pixelsPerSquare
  if (t.hiddenFromPlayers) return false
  return tokenClearOfFog(t.centre, diameter, areas.filter((a) => revealed.has(a.id))) || circleOverlapsClearings(t.centre, diameter / 2, clearings)
}

/** A Token's look as players see it, without marks. */
function playerTokenView(t: Token, calibration: Calibration): Omit<PlayerTokenView, 'marks'> {
  return {
    id: t.id,
    label: t.label,
    colour: t.colour,
    imageId: t.imageId ?? null,
    centre: { ...t.centre },
    diameterPx: tokenSquares(t.size) * calibration.pixelsPerSquare,
  }
}

/** A Sent Token as players see it, with the Path that Send moved it along (ADR-0026). */
function sentTokenView(t: Token, calibration: Calibration): Omit<PlayerTokenView, 'marks'> {
  return { ...playerTokenView(t, calibration), ...(t.path ? { path: t.path.map((p) => ({ ...p })) } : {}) }
}

/** Deep equality for plain JSON-like state, with keys in the order the Session writes them. */
function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

/** Display pixels per inch, which is one Square at Table Scale. */
function squarePxFor(display: DisplaySettings): number {
  return pixelsPerInch(display)
}

/** The Player Viewport for a given Calibration and position; every input is explicit so live and Sent state never mix. */
function viewportView(calibration: Calibration, position: ViewportPosition, display: DisplaySettings): PlayerViewportView {
  const { rotation, zoom } = position
  // Display pixels per Square: one inch at Table Scale, scaled by the Player Zoom.
  const squarePx = squarePxFor(display) * zoom
  const sideways = rotation === 90 || rotation === 270
  const squaresAcross = (sideways ? display.heightPx : display.widthPx) / squarePx
  const squaresDown = (sideways ? display.widthPx : display.heightPx) / squarePx
  const pps = calibration.pixelsPerSquare
  const { col, row } = position
  const topLeft = fromSquares(position, calibration)
  return {
    rotation,
    square: { col, row },
    zoom,
    squaresAcross,
    squaresDown,
    mapRect: { ...topLeft, width: squaresAcross * pps, height: squaresDown * pps },
  }
}

/** A copy of an Off-Grid point, which must still be a real position. */
function finitePoint(p: Point): Point {
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) throw new Error('A point must have finite coordinates')
  return { x: p.x, y: p.y }
}

/** The Health Description a Token shows as Wounds: none while Healthy. */
function healthMark(health: HealthDescription | null): HealthMark | null {
  return health === null || health === 'Healthy' ? null : health
}
