import { activeCombatant, type Combat, healthDescription, type Hp } from '../combat'
import { addEdgeSums, emptyEdgeSums, sumsColour } from '../backdrop'
import { isHexColour } from '../colour'
import { takingTurn } from '../movement'
import type {
  AreaView,
  Calibration,
  Command,
  CommandResult,
  DisplaySettings,
  DmViewModel,
  EffectMarkerView,
  FogEdge,
  MapInfo,
  MapPieceImage,
  MapPieceView,
  MapPixels,
  MapTabView,
  PingTarget,
  PingView,
  TableViewWindowModel,
  TableViewRectView,
  Point,
  Rect,
  Rotation,
  RulerInput,
  RulerView,
  TokenView,
  UnsentChanges,
} from '../types'
import { calibrationFromMapSize } from '../mapSize'
import { changedFogEdge, DEFAULT_FOG_EDGE, storedFogEdge } from '../fogEdge'
import {
  clampConditionIconSize,
  conditionIconId,
  conditionIconKey,
  type ConditionIconTarget,
  conditionIconTargets,
  type CustomCondition,
  customConditionKey,
  FIVE_E_CONDITIONS,
  type FiveECondition,
  playerCondition,
} from '../conditions'
import { isDamageType } from '../areaEffects'
import type { MarkerTextureTarget, NewMarkerTexture, TargetedMarkerTexture } from '../markerTexture'
import { shownColour } from '../markerTexture'
import { SessionMarkerTextures } from './markerTextures'
import { clampZoom, fitMapZoom, isTableScale, minTableZoom } from '../tableZoom'
import { concentrationOf } from '../concentration'
import { isNoteOrImage } from '../noteLinks'
import { mapImageId } from '../contentId'
import { circleClearOfFog, type ClearGround, pathClearOfFog, snapTokenCentre, tokenSquares } from '../tokens'
import { effectMarkerView } from '../effectMarkers'
import { fromSquares, normaliseCalibration, type SquarePosition, toSquares } from '../grid'
import { frontPieceAt, mapToPiece, pieceBounds, pieceCentre, pieceOrigin, pieceScale, pieceToMap, placeCentredAt, placeRightOf, turnedInPlace, unionRect } from '../mapPieces'
import { groupMembers } from '../groups'
import { isWebp, readImageInfo } from '../imageInfo'
import { parseDd2vtt } from '../dd2vtt'
import { PingList, pointClearOfFog } from '../ping'
import { rulerView } from '../ruler'
import { sameJson } from '../sameJson'
import { pixelsPerInch } from '../tableScale'
import { storedCharacterSheet } from '../characterSheet'
import { setTracking, storedSheetTracking, trackingAfterImport } from '../sheetTracking'
import { readProjectFile, writeProjectFile } from '../projectFile'
import { STRIP_EDGES } from '../turnOrderStrip'
import { STRIP_SIZES } from '../stripSize'
import { withRecentSpell } from '../spells'
import { NO_WINDOWS, usableArrangement, type WindowArrangement } from '../windowArrangement'
import type { ProjectLibraryItems } from '../library'
import { applyCombat, combatantOfToken, dropCombatantsWithoutTokens } from './combat'
import { applyAreas, areaById } from './areas'
import { applyMarkers } from './markers'
import { applyHandouts, type Handouts, liveHandouts, pinById, pruneHandoutImages, revertedPins } from './handouts'
import { applyTokens, playerTokenView, tokenById, tokenColour } from './tokens'
import {
  anyToken,
  type Area,
  type EffectMarker,
  type HistoryStep,
  type LiveState,
  type MapLive,
  mapOfMarker,
  mapOfToken,
  type MapPiece,
  type MapState,
  type MarkerDrag,
  type PrepState,
  type ProjectStatBlock,
  type SavedMapLive,
  type SavedState,
  type SentState,
  type SessionContext,
  statBlockOf,
  type StoredMapImage,
  storedMarkers,
  type Token,
  tokenHp,
  type TokenPath,
  type TableViewRectPosition,
} from './state'
import { combatConditions, combatView, healthMark, playerTokenWithMarks, sentHealthMark, stripView, tokenConditions } from './combatViews'

export const DEFAULT_DISPLAY: DisplaySettings = { diagonalCm: 58, widthPx: 1920, heightPx: 1080 }
export const DEFAULT_CALIBRATION: Calibration = { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 }

const MAX_UNDO_STEPS = 500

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
 * or changes which Effect Markers exist. Clearing it here, rather than waiting for the DM View to say so, means a
 * commit and its "stop showing the drag" can never reach the Table View window in the wrong order. It is cleared only once
 * the command has succeeded: a refused commit changes nothing, and the DM View then cancels the drag itself.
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
  addNotePin: { undo: 'openMap' },
  moveNotePin: { undo: 'openMap' },
  removeNotePin: { undo: 'openMap' },
  moveNotePins: { undo: 'none' },
  showHandout: { undo: 'openMap' },
  hideHandout: { undo: 'openMap' },
  setHandoutStats: { undo: 'openMap' },
  moveHandout: { undo: 'openMap' },
  setHandoutContent: { undo: 'none' },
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
  setRuler: { undo: 'none' },
  clearRuler: { undo: 'none' },
  addToken: { undo: 'openMap' },
  moveToken: { undo: 'openMap' },
  moveTokenAlongPath: { undo: 'openMap' },
  moveTokenToMap: { undo: 'itsMap' },
  nudge: { undo: 'openMap', endsMarkerDrag: true },
  updateToken: { undo: 'openMap' },
  removeToken: { undo: 'openMap' },
  moveTableViewRect: { undo: 'none' },
  rotateTableViewRect: { undo: 'none' },
  centreTableViewRect: { undo: 'none' },
  zoomTableViewRect: { undo: 'none' },
  fitTableViewRectToMap: { undo: 'none' },
  setDisplay: { undo: 'none' },
  setGridOverlay: { undo: 'none' },
  setNotesFolder: { undo: 'none' },
  addRecentSpell: { undo: 'none' },
  arrangeWindows: { undo: 'none' },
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
  importCharacterSheet: { undo: 'project' },
  rememberSpellAnswers: { undo: 'none' },
  setSpellPrepared: { undo: 'project' },
  setChargesSpent: { undo: 'project' },
  restPc: { undo: 'project' },
  restAllPcs: { undo: 'project' },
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
  blackOutTableViewWindow: { undo: 'none', endsMarkerDrag: true },
  revert: { undo: 'none' },
  undo: { undo: 'none', endsMarkerDrag: true },
  redo: { undo: 'none', endsMarkerDrag: true },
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

  /** The Effect Marker drag players see (see `MarkerDrag`). Declared before `ctx`, which hands it on. */
  private readonly drag: MarkerDrag = { shown: null, reservedId: null }

  constructor(options: SessionOptions = {}) {
    this.rollD20 = options.rollD20 ?? rollD20
    this.now = options.now ?? Date.now
    this.pings = new PingList(this.now)
  }

  private projectName = 'Untitled'
  private notesFolder: string | null = null
  /**
   * Map Piece images by id, a content hash, for every Map. Kept out of PrepState so undo never copies image bytes;
   * only ever added to while the Project is open, so undo and Revert can always bring back a removed Map Piece or Map.
   * Saving drops the unused.
   */
  private mapImages = new Map<string, StoredMapImage>()
  private prep: PrepState = emptyPrep()
  /** The Map the DM View shows and edits (ADR-0029); every Map-level command acts on it. */
  private openMapId = BLANK_MAP_ID
  /** The Map players see: the one last Sent, or null while the Table View window is black. May have been deleted since. */
  private shownMapId: string | null = null
  /**
   * The Effect Markers the shown Map had when it left the Project (deleted, or its adding undone), which players keep
   * seeing until the next Send; null while the shown Map is in the Project. Kept out of undo, like the Sent states.
   */
  private deletedShownMarkers: EffectMarker[] | null = null
  /** Each Map's Reveal State, Table View rectangle, player grid overlay and last Send, by Map id (see `MapLive`). */
  private mapLive = new Map<string, MapLive>([[BLANK_MAP_ID, newLive()]])
  private display: DisplaySettings = { ...DEFAULT_DISPLAY }
  /** The DM View's grid overlay, the same on every Map. */
  private dmGridOverlay = true
  private idCounter = 0
  /** Map Piece images' pixels by image id, for sampling the Backdrop colour; provided by the DM View, never saved. */
  private mapPixels = new Map<string, MapPixels>()
  /**
   * Token Images by id, a content hash, one pool for every Map. Kept out of PrepState so undo never copies image bytes;
   * only ever added to while the Project is open, so undo can always bring back a Token's image. Saving drops the
   * unused ones.
   */
  private readonly tokenImages = new Map<string, Uint8Array>()
  /**
   * The Stat Block copies Tokens were placed with, by copy id, a content hash, one pool for every Map: Tokens placed
   * from the same unchanged Stat Block share one copy, and editing it in the Library makes a new copy for the Tokens
   * placed after. Kept out of PrepState for the same reason as `tokenImages`: undo never loses the Stat Block of a
   * Token that Revert or redo can bring back.
   */
  private readonly statBlocks = new Map<string, ProjectStatBlock>()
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
  /** The uploaded Marker Textures (#286), the Library's and the opened Project's. */
  private readonly markerTextures = new SessionMarkerTextures()
  /** Names of the Spells most recently placed from the Spell search, most recent first. Kept out of undo. */
  private recentSpells: string[] = []
  /** The DM View's Vault window and Item windows (#401). Kept out of undo, Unsent Changes and the players' model. */
  private windowArrangement: WindowArrangement = NO_WINDOWS
  /** When each Effect Marker was placed, by id, for it to grow in (#285): never undone or saved. */
  private readonly placedAt = new Map<string, number>()
  /** The running Pings: kept out of PrepState, undo, Revert and the saved Project. */
  private readonly pings: PingList
  /** The Ruler on the open Map, kept out of the same; opening another Map takes it off. */
  private ruler: { mapId: string; ends: RulerInput } | null = null
  /** What each shown Note Pin's Handout shows now, and the Handouts' image bytes (#319). */
  private readonly handouts: Handouts = { content: new Map(), images: new Map() }

  private undoStack: HistoryStep[] = []
  private redoStack: HistoryStep[] = []
  /** The selection the last command nudged, while a run of arrow-key moves goes on; any other command ends the run. */
  private nudgeRun: string | null = null

  /** What the area files may use of Session (ADR-0034). Declared after the fields it hands on. */
  private readonly ctx: SessionContext = {
    prep: () => this.prep,
    openMap: () => this.openMapState,
    newId: (prefix) => this.newId(prefix),
    rollD20: () => this.rollD20(),
    dropForgottenIcon: (key) => this.dropForgottenIcon(key),
    drag: this.drag,
    statBlocks: this.statBlocks,
    tokenImages: this.tokenImages,
  }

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

  /** The last Send of the shown Map: what the Table View window shows, or null while it is black. */
  private shownSent(): SentState | null {
    return this.shownMapId === null ? null : (this.mapLive.get(this.shownMapId)?.sent ?? null)
  }

  private mapTab(map: MapState): MapTabView {
    const inCombat = new Set(this.prep.combat?.combatants.flatMap((c) => (c.kind === 'monster' ? [c.tokenId] : [])))
    const inCombatCount = map.tokens.filter((t) => inCombat.has(t.id)).length
    return { id: map.id, name: map.name, tokenCount: map.tokens.length, areaCount: map.areas.length, inCombatCount }
  }

  /** The shown Map, unless the Table View window is black or the shown Map was deleted since. */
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
    if (COMMAND_TRAITS[command.type].endsMarkerDrag) this.drag.shown = null
    // Another Map opened, or a new Calibration put both ends in one Square: there is nothing left to show or take off.
    if (this.ruler?.mapId !== this.openMapId || !this.rulerView(this.openMapState.calibration)) this.ruler = null
    this.markShownCards()
    this.followLiveHealth()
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
    if (command.type === 'changeHp' || command.type === 'setHp' || command.type === 'moveTokenToMap') return mapOfToken(this.prep, command.tokenId)?.id ?? null
    if (command.type === 'removeEffectMarker') return mapOfMarker(this.prep, command.markerId)?.id ?? this.openMapId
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
   * Discards exactly the open Map's Unsent Changes, as one undo step, so the DM View shows players' view of it again.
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
      // Note Pins are DM-only, like Area names: never an Unsent Change, so Revert keeps them, but their Handouts go back to the last Send.
      ...(map.pins || sent.handouts ? { pins: revertedPins(map.pins ?? [], sent.handouts ?? []) } : {}),
      // The tracker is live (ADR-0013), so Revert leaves a Combatant's HP, and the Combat less any Combatant whose Token
      // is gone again. Other Tokens get their HP as Sent (#269).
      tokenHp: revertedHp(map.tokenHp, sent.tokenHp ?? {}, (id) => !!combatantOfToken(this.ctx, id)),
    })
    this.prep.maps = this.prep.maps.map((m) => (m === map ? reverted : m))
    this.restoreLive(map.id, { revealedAreaIds: [...sent.revealedAreaIds], tableViewRect: { ...sent.viewport }, gridOverlay: sent.gridOverlay })
    dropCombatantsWithoutTokens(this.ctx)
    this.pushUndo(before)
    return {}
  }

  private liveState(mapId: string): LiveState {
    const live = this.liveOf(mapId)
    return { revealedAreaIds: [...live.revealed], tableViewRect: { ...live.tableViewRect }, gridOverlay: live.gridOverlay }
  }

  private restoreLive(mapId: string, state: LiveState) {
    const live = this.liveOf(mapId)
    live.revealed = new Set(state.revealedAreaIds)
    live.tableViewRect = { ...state.tableViewRect }
    live.gridOverlay = state.gridOverlay
  }

  /** Serialises the Project to `.dndsplit` bytes. Undo history is not saved. */
  save(): Uint8Array {
    const saved = (id: string, map: MapState | undefined): SavedMapLive => {
      const live = this.liveOf(id)
      const revealedAreaIds = [...live.revealed].filter((a) => map?.areas.some((x) => x.id === a))
      // `viewport` is the Table View rectangle: the Project file keeps its old key, so saved Projects still open (#362).
      return { revealedAreaIds, viewport: { ...live.tableViewRect }, gridOverlay: live.gridOverlay, sent: live.sent }
    }
    const mapLive: Record<string, SavedMapLive> = {}
    for (const map of this.prep.maps) mapLive[map.id] = saved(map.id, map)
    if (this.shownMapId !== null && !mapLive[this.shownMapId]) mapLive[this.shownMapId] = saved(this.shownMapId, undefined)
    const markerTextures = this.markerTextures.saved(storedMarkers({ prep: this.prep, deletedShownMarkers: this.deletedShownMarkers }))
    const state: SavedState = {
      projectName: this.projectName,
      notesFolder: this.notesFolder,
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
      markerTextures: markerTextures.textures,
      windowArrangement: this.windowArrangement,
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
    const handoutImages: Record<string, Uint8Array> = {}
    for (const id of sents.flatMap((s) => s.handouts ?? []).flatMap((h) => h.images)) handoutImages[id] = this.handouts.images.get(id)!
    return writeProjectFile(state, mapImages, tokenImages, conditionIcons, handoutImages, markerTextures.images)
  }

  /** Forgets the Undo and Redo history. */
  clearHistory() {
    this.undoStack = []
    this.redoStack = []
  }

  /** A fresh, empty Project that keeps this one's Table Display settings: they belong to this computer, not the Project. */
  emptyProject(): Session {
    const next = new Session({ rollD20: this.rollD20, now: this.now })
    const { diagonalCm, widthPx, heightPx } = this.dmModel().display
    next.dispatch({ type: 'setDisplay', diagonalCm, widthPx, heightPx })
    return next
  }

  static load(bytes: Uint8Array, options: SessionOptions = {}): Session {
    const { state, mapImages, tokenImages, conditionIcons, handoutImages, markerTextureImages } = readProjectFile<SavedState>(bytes)
    const session = new Session(options)
    for (const [id, image] of Object.entries(mapImages)) session.mapImages.set(id, { ...readImageInfo(image), bytes: image })
    const sents = Object.values(state.mapLive).flatMap((l) => (l.sent ? [l.sent] : []))
    for (const piece of [...state.prep.maps.flatMap((m) => m.pieces), ...sents.flatMap((s) => s.pieces)]) {
      if (!session.mapImages.has(piece.imageId)) throw new Error(`Project file is missing the image of Map Piece ${piece.name}`)
    }
    for (const map of [...state.prep.maps, ...sents]) if (map.fogEdge !== undefined) map.fogEdge = storedFogEdge(map.fogEdge)
    // A hand-edited or damaged file's marker keeps only a damage type there is.
    for (const m of storedMarkers(state)) if (!isDamageType(m.damageType)) delete m.damageType
    // Likewise the PC that cast it, which needs an id.
    for (const m of storedMarkers(state)) if (typeof m.casterPcId !== 'string') delete m.casterPcId
    // A hand-edited or damaged file's Character Sheet keeps what can be shown (#277).
    for (const pc of state.prep.pcs) {
      const sheet = storedCharacterSheet(pc.sheet)
      if (sheet) pc.sheet = sheet
      else delete pc.sheet
      // What the DM tracks on it keeps what that sheet has (#413), as after a Re-import.
      setTracking(pc, sheet ? trackingAfterImport(storedSheetTracking(pc.tracking), sheet.data) : {})
    }
    session.projectName = state.projectName
    session.notesFolder = state.notesFolder
    session.prep = state.prep
    session.openMapId = state.prep.maps.some((m) => m.id === state.openMapId) ? state.openMapId : state.prep.maps[0].id
    session.shownMapId = state.shownMapId
    session.deletedShownMarkers = state.deletedShownMarkers ?? null
    session.mapLive = new Map(
      Object.entries(state.mapLive).map(([id, l]) => [id, { revealed: new Set(l.revealedAreaIds), tableViewRect: { ...l.viewport }, gridOverlay: l.gridOverlay, sent: l.sent }]),
    )
    // A hand-edited or damaged file's Condition Icon size is kept in range, or dropped for the default.
    const { conditionIconSize: iconSize, ...display } = state.display
    session.display = Number.isFinite(iconSize) ? { ...display, conditionIconSize: clampConditionIconSize(iconSize!) } : display
    session.dmGridOverlay = state.dmGridOverlay
    session.idCounter = state.idCounter
    for (const [id, bytes] of Object.entries(tokenImages)) session.tokenImages.set(id, bytes)
    for (const [id, bytes] of Object.entries(handoutImages)) session.handouts.images.set(id, bytes)
    // A hand-edited or damaged file's Story Board is no Handout (#531): neither its Note Pin nor one in a Send.
    for (const pin of state.prep.maps.flatMap((m) => m.pins ?? [])) if (!isNoteOrImage(pin.path)) delete pin.handout
    for (const sent of sents) if (sent.handouts) sent.handouts = sent.handouts.filter((h) => isNoteOrImage(h.path))
    // A Sent Handout image missing from the file is left out; an image Handout left with none is gone.
    for (const sent of sents) {
      if (!sent.handouts) continue
      for (const h of sent.handouts) h.images = h.images.filter((id) => session.handouts.images.has(id))
      sent.handouts = sent.handouts.filter((h) => h.html !== null || h.images.length)
    }
    for (const [id, statBlock] of Object.entries(state.statBlocks)) session.statBlocks.set(id, statBlock)
    session.recentSpells = [...state.recentSpells]
    session.windowArrangement = usableArrangement(state.windowArrangement)
    // An icon whose image is missing from the file falls back to the built-in icon or the two letters.
    for (const { target, icon } of conditionIconTargets(state.customConditions, state.fiveEIcons)) {
      const image = conditionIcons[icon]
      if (image) session.projectIcons.set(conditionIconKey(target), session.keepIconImage(image))
    }
    session.markerTextures.open(state.markerTextures, markerTextureImages)
    for (const t of [...session.prep.maps.flatMap((m) => m.tokens), ...sents.flatMap((s) => s.tokens)]) {
      if (!session.statBlocks.has(t.statBlockCopyId)) throw new Error(`Project file is missing the Stat Block of ${t.name}`)
      // A Token whose image is missing from the file is drawn as a plain circle.
      if (t.imageId && !session.tokenImages.has(t.imageId)) delete t.imageId
    }
    // Format 21's one Note pinned to a Map (#295) becomes a Note Pin at the Map's centre, which needs its images' sizes.
    for (const map of session.prep.maps) {
      if (map.notePath === undefined) continue
      const edge = session.mapEdge(map.pieces, map.calibration)
      ;(map.pins ??= []).push({ id: session.newId('note-pin'), path: map.notePath, x: edge ? edge.x + edge.width / 2 : 0, y: edge ? edge.y + edge.height / 2 : 0 })
      delete map.notePath
    }
    session.markShownCards()
    session.followLiveHealth()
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
   * What opening this Project offers the Library (ADR-0036): each Token's Stat Block copy once, with the Token Image
   * of its first Token, the Project's lair actions grouped by heading, typed ones under the Project's name, and its
   * Custom Conditions (ADR-0025).
   */
  libraryItems(): ProjectLibraryItems {
    const statBlocks = new Map<string, ProjectLibraryItems['statBlocks'][number]>()
    for (const t of this.prep.maps.flatMap((m) => m.tokens)) {
      const statBlock = this.statBlocks.get(t.statBlockCopyId)
      if (statBlock && !statBlocks.has(t.statBlockCopyId)) statBlocks.set(t.statBlockCopyId, { statBlock, ...(t.imageId ? { imageId: t.imageId } : {}) })
    }
    const lairs = new Map<string, ProjectLibraryItems['lairActions'][number]>()
    for (const { name, text, heading = this.projectName } of this.prep.lairActions) {
      const lair = lairs.get(heading) ?? { name: heading, actions: [] }
      lair.actions.push({ name, text })
      lairs.set(heading, lair)
    }
    return { projectName: this.projectName, statBlocks: [...statBlocks.values()], lairActions: [...lairs.values()], customConditions: this.customConditions() }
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

  /**
   * Draws a built-in Marker Texture (#451) or an uploaded sprite sheet (#286) as a damage type's or a Spell's, on every marker that uses it, on
   * both screens; null goes back to the default. It is the Library's, as an icon set by `setConditionIcon` is.
   */
  setMarkerTexture(target: MarkerTextureTarget, texture: NewMarkerTexture | null) {
    this.markerTextures.set(target, texture)
  }

  /** The Library's Marker Textures, in place of any Library's used before; they win over the opened Project's. */
  useLibraryMarkerTextures(textures: TargetedMarkerTexture[]) {
    this.markerTextures.useLibrary(textures)
  }

  /** A Spell was deleted from the Library: markers already placed with it keep its Marker Texture. */
  forgetSpell(spellId: string) {
    this.markerTextures.forgetSpell(spellId)
  }

  /** An uploaded Marker Texture's PNG bytes, for renderers to load, or null if the Session has none by that id. */
  markerTextureBytes(image: string): Uint8Array | null {
    return this.markerTextures.bytes(image)
  }

  /** A Token Image's WebP bytes, for renderers to load, or null if the Project has no image with that id. */
  tokenImageBytes(imageId: string): Uint8Array | null {
    return this.tokenImages.get(imageId) ?? null
  }

  /** A Map Piece image as imported, for renderers to load, or null if the Project has no image with that id. */
  mapImageBytes(imageId: string): Uint8Array | null {
    return this.mapImages.get(imageId)?.bytes ?? null
  }

  /** The images of the open Map, for the Table View window to load before the Send: that window is told nothing else of it (#517). */
  openMapImages(): MapPieceImage[] {
    return this.openMapState.pieces.map((p) => ({ imageId: p.imageId, mime: this.imageOf(p).mime }))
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
  /**
   * A Combatant's health is live (ADR-0013), so its Token's last Send follows its HP and Health hidden: End combat then
   * leaves players seeing what they saw, with no Unsent Change (#269).
   */
  private followLiveHealth() {
    for (const c of this.prep.combat?.combatants ?? []) {
      if (c.kind !== 'monster') continue
      const map = mapOfToken(this.prep, c.tokenId)!
      const sent = this.liveOf(map.id).sent
      const sentToken = sent?.tokens.find((t) => t.id === c.tokenId)
      if (!sent || !sentToken) continue
      const hp = map.tokenHp[c.tokenId]
      const sentHp = (sent.tokenHp ??= {})
      if (hp) sentHp[c.tokenId] = { ...hp }
      else delete sentHp[c.tokenId]
      if (anyToken(this.prep, c.tokenId).healthHidden) sentToken.healthHidden = true
      else delete sentToken.healthHidden
    }
  }

  private markShownCards() {
    const combat = this.prep.combat
    const sent = this.shownSent()
    if (!combat || !sent) return
    const seen = new Set(sentTokensSeen(sent).map((t) => t.id))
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
      case 'addNotePin': {
        if (!command.path || !Number.isFinite(command.x) || !Number.isFinite(command.y)) throw new Error('A Note Pin pins a Note at a point of the Map')
        const id = this.newId('note-pin')
        ;(this.openMapState.pins ??= []).push({ id, path: command.path, x: command.x, y: command.y })
        return { createdId: id }
      }
      case 'moveNotePin': {
        const pin = pinById(this.openMapState, command.pinId)
        if (!Number.isFinite(command.x) || !Number.isFinite(command.y)) throw new Error('A Note Pin goes at a point of the Map')
        pin.x = command.x
        pin.y = command.y
        return {}
      }
      case 'removeNotePin': {
        const pin = pinById(this.openMapState, command.pinId)
        this.openMapState.pins = this.openMapState.pins!.filter((p) => p !== pin)
        return {}
      }
      case 'moveNotePins': {
        const { from, to } = command
        // A Set, in case history steps share Map objects: each moves once.
        const maps = new Set([this.prep, ...this.undoStack.map((s) => s.prep), ...this.redoStack.map((s) => s.prep)].flatMap((p) => p.maps))
        const sents = [...this.mapLive.values()].flatMap((l) => l.sent?.handouts ?? [])
        for (const pin of [...[...maps].flatMap((m) => m.pins ?? []), ...sents]) {
          if (pin.path === from || pin.path.startsWith(`${from}/`)) pin.path = to + pin.path.slice(from.length)
        }
        return {}
      }
      case 'showHandout':
      case 'hideHandout':
      case 'setHandoutStats':
      case 'moveHandout':
      case 'setHandoutContent': {
        const result = applyHandouts(this.ctx, this.handouts, command)
        this.pruneHandoutImages()
        return result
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
        dropCombatantsWithoutTokens(this.ctx)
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
        if (command.rotation !== undefined) piece.rotation = quarterTurn(command.rotation)
        piece.col = Math.round(command.col)
        piece.row = Math.round(command.row)
        return {}
      }
      case 'turnMapPiece': {
        const piece = this.mapPiece(command.mapPieceId)
        Object.assign(piece, turnedInPlace(piece, this.imageOf(piece), this.openMapState.calibration, quarterTurn(command.rotation)))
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
      case 'addArea':
      case 'renameArea':
      case 'removeArea':
      case 'setAreaInverse':
      case 'addShape':
      case 'replaceShape':
      case 'moveShapeCorner':
      case 'removeShape':
      case 'addClearingStroke':
      case 'fogEverything':
      case 'setFogEdge':
        return applyAreas(this.ctx, command)
      case 'addEffectMarker': {
        const result = applyMarkers(this.ctx, command)
        this.placedAt.set(result.createdId!, this.now())
        return result
      }
      case 'updateEffectMarker':
      case 'removeEffectMarker':
      case 'showInProgressEffectMarker':
        return applyMarkers(this.ctx, command)
      case 'addToken':
      case 'moveToken':
      case 'moveTokenAlongPath':
      case 'nudge':
      case 'updateToken':
      case 'removeToken':
        return applyTokens(this.ctx, command)
      case 'moveTokenToMap':
        this.moveTokenToMap(command.tokenId, command.mapId)
        return {}
      case 'startCombat':
      case 'endCombat':
      case 'addToCombat':
      case 'removeCombatant':
      case 'setInitiative':
      case 'moveCombatant':
      case 'moveGroup':
      case 'groupCombatants':
      case 'joinGroup':
      case 'leaveGroup':
      case 'ungroup':
      case 'renameGroup':
      case 'nextTurn':
      case 'previousTurn':
      case 'addCondition':
      case 'removeCondition':
      case 'setConditionDuration':
      case 'setConcentration':
      case 'loseConcentration':
      case 'dismissConcentrationNotice':
      case 'clearConcentration':
      case 'setConcentrationDuration':
      case 'changeHp':
      case 'setHp':
      case 'setHealthHidden':
      case 'addPc':
      case 'renamePc':
      case 'setPcColour':
      case 'setFriendly':
      case 'setGroupFriendly':
      case 'importCharacterSheet':
      case 'rememberSpellAnswers':
      case 'setSpellPrepared':
      case 'setChargesSpent':
      case 'restPc':
      case 'restAllPcs':
      case 'removePc':
      case 'setReactionUsed':
      case 'setLegendaryActionsUsed':
      case 'setLairUsed':
      case 'addLairAction':
      case 'addLairActions':
      case 'updateLairAction':
      case 'removeLairAction':
        return applyCombat(this.ctx, command)
      case 'ping':
        this.ping(command.target)
        return {}
      case 'setRuler': {
        if (command.mapId !== this.openMapId) return {}
        const ruler = rulerView(command.ruler, this.openMapState.calibration)
        this.ruler = ruler && { mapId: command.mapId, ends: { a: ruler.a, b: ruler.b } }
        return {}
      }
      case 'clearRuler':
        this.ruler = null
        return {}
      case 'moveTableViewRect':
        this.moveTableViewRectTo(this.squarePosition(toSquares(command.topLeft, this.openMapState.calibration)))
        return {}
      case 'rotateTableViewRect': {
        const r = this.liveTableViewRectView().mapRect
        this.view.tableViewRect.rotation = command.rotation
        this.centreTableViewRectOn({ x: r.x + r.width / 2, y: r.y + r.height / 2 })
        return {}
      }
      case 'centreTableViewRect':
        this.centreTableViewRectOn(command.centre)
        return {}
      case 'zoomTableViewRect': {
        const r = this.liveTableViewRectView().mapRect
        this.view.tableViewRect.zoom = clampZoom(command.zoom, this.minZoom())
        if (isTableScale(this.view.tableViewRect.zoom)) this.view.tableViewRect.zoom = 1
        this.centreTableViewRectOn({ x: r.x + r.width / 2, y: r.y + r.height / 2 })
        return {}
      }
      case 'fitTableViewRectToMap': {
        const fit = this.fitZoom()
        const edge = this.mapEdge(this.openMapState.pieces, this.openMapState.calibration)
        if (fit === null || !edge) throw new Error('Import a Map first')
        this.view.tableViewRect.zoom = clampZoom(fit, this.minZoom())
        if (isTableScale(this.view.tableViewRect.zoom)) this.view.tableViewRect.zoom = 1
        this.centreTableViewRectOn({ x: edge.x + edge.width / 2, y: edge.y + edge.height / 2 })
        return {}
      }
      case 'setNotesFolder':
        this.notesFolder = command.path
        return {}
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
      case 'arrangeWindows':
        this.windowArrangement = usableArrangement(command.arrangement)
        return {}
      case 'setBackdropColour':
        if (!isHexColour(command.colour)) throw new Error('Backdrop colour must look like #rrggbb')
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
        this.pruneHandoutImages()
        this.shownMapId = this.openMapId
        this.dropSentPaths()
        return {}
      case 'blackOutTableViewWindow':
        for (const live of this.mapLive.values()) live.sent = null
        this.shownMapId = null
        return {}
      case 'setRevealed':
        command.areaIds.forEach((id) => areaById(this.ctx, id))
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

  /** The DM View's state as players would see it if Sent now. */
  private snapshotForSend(): SentState {
    const handouts = liveHandouts(this.openMapState, this.handouts, this.view.sent?.handouts ?? [])
    const sent: SentState = structuredClone({
      calibration: this.openMapState.calibration,
      pieces: this.openMapState.pieces,
      areas: this.openMapState.areas,
      revealedAreaIds: [...this.view.revealed],
      ...(this.openMapState.clearings ? { clearings: this.openMapState.clearings } : {}),
      ...(this.openMapState.fogEdge ? { fogEdge: this.openMapState.fogEdge } : {}),
      viewport: this.tableViewRectPosition(),
      gridOverlay: this.view.gridOverlay,
      ...(this.openMapState.backdrop ? { backdrop: this.openMapState.backdrop } : {}),
      tokens: this.openMapState.tokens,
      tokenHp: this.openMapState.tokenHp,
      ...(handouts.length ? { handouts } : {}),
    })
    for (const t of sent.tokens) {
      const path = sentPath(t, this.view.sent, sent)
      if (path) t.path = path
      else delete t.path
    }
    return sent
  }

  /** Players see each Path once, on this Send (ADR-0026): undo and redo do not bring back one it took either (#245). */
  private dropSentPaths() {
    const sent = new Set(this.openMapState.tokens.flatMap((t) => (t.path ? [t.path.id] : [])))
    if (sent.size === 0) return
    for (const prep of [this.prep, ...[...this.undoStack, ...this.redoStack].map((step) => step.prep)]) {
      for (const t of prep.maps.flatMap((m) => m.tokens)) if (t.path && sent.has(t.path.id)) delete t.path
    }
  }

  private pruneHandoutImages(): void {
    pruneHandoutImages(this.handouts, [...this.mapLive.values()].map((l) => l.sent?.handouts))
  }

  /** A Sent Handout's image, by id, while players see it (#319). */
  handoutImageBytes(id: string): Uint8Array | undefined {
    return this.shownSent()?.handouts?.some((h) => h.images.includes(id)) ? this.handouts.images.get(id) : undefined
  }

  /** Where the DM View's Table View rectangle is, in the shape a Send and the Project file store it. */
  private tableViewRectPosition(): TableViewRectPosition {
    return { ...this.view.tableViewRect }
  }

  /**
   * What the Table View window shows: the shown Map's last Send plus its current Effect Markers, or null (black) before the
   * first Send, so Effect Markers appear only once there is a Map to show them on.
   */
  playerModel(): TableViewWindowModel | null {
    const sent = this.shownSent()
    if (!sent) return null
    // The display describes the physical Table Display, so it applies at once rather than on Send.
    const squarePx = squarePxFor(this.display)
    const revealed = new Set(sent.revealedAreaIds)
    const tokens = sentTokensSeen(sent)
    const conditions = combatConditions(this.ctx, new Set(tokens.map((t) => t.id)))
    const seen = new Set(tokens)
    // A Sent Path is clear of Fog somewhere (`sentPath`), so one that ends under Fog is glimpsed on its way.
    const passing = sent.tokens.filter((t) => t.path && !seen.has(t))
    const view = (t: Token) => playerTokenWithMarks(this.ctx, (target) => this.iconOf(target), t, sent.calibration, sent.tokenHp ?? {})
    return {
      map: this.mapInfo(this.shownMapId!, sent.pieces, sent.calibration),
      // Shown over Fog: the DM placed it for players to read (#319).
      handouts: (sent.handouts ?? []).map(({ pinId, path: _path, stats: _stats, ...h }) => ({ id: pinId, ...h, images: [...h.images] })),
      calibration: { ...sent.calibration },
      tableViewRect: tableViewRectView(sent.calibration, sent.viewport, this.display),
      display: { ...this.display, squarePx, scale: squarePx / sent.calibration.pixelsPerSquare },
      areas: sent.areas.map((a) => ({
        id: a.id,
        fogged: !revealed.has(a.id),
        inverse: !!a.inverse,
        polygons: a.shapes.map((s) => s.points.map((p) => ({ ...p }))),
      })),
      clearings: structuredClone(sent.clearings ?? []),
      fogEdge: { ...(sent.fogEdge ?? DEFAULT_FOG_EDGE) },
      tokens: tokens.map(view),
      passingTokens: passing.map(view),
      // Live (ADR-0013), but only for Tokens players see, so a Condition never gives away a hidden or fogged one.
      combatConditions: conditions,
      // Effect Markers are live (ADR 0008), but their feet are measured with the Sent Calibration, like the Map,
      // Grid and Table Scale players see, so a marker matches the players' Squares and minis.
      effectMarkers: this.markersPlayersSee().map((m) => this.markerView(m, sent.calibration)),
      markerTextures: this.markerTextures.view(),
      gridOverlay: sent.gridOverlay,
      backdropColour: sent.backdrop?.colour ?? null,
      combat: this.prep.combat && stripView(this.ctx, (target) => this.iconOf(target), this.display, this.prep.combat, sent.tokens),
      pings: this.pingsPlayersSee(),
      // Live, but measured with the Sent Calibration like the Effect Markers, so it lies on the players' Squares.
      ruler: this.openMapId === this.shownMapId ? this.rulerView(sent.calibration) : null,
    }
  }

  /**
   * The shown Map's current Effect Markers (ADR-0029: no other Map's reach players), or those it had when deleted, with the in-progress one in its
   * place (or added last) while the DM drags on the shown Map, less those hidden from players.
   */
  private markersPlayersSee(): EffectMarker[] {
    const shown = this.shownMap()
    if (!shown) return (this.deletedShownMarkers ?? []).filter((m) => !m.hiddenFromPlayers)
    const dragged = shown.id === this.openMapId ? this.drag.shown : null
    const markers = shown.markers.map((m) => (m.id === dragged?.id ? dragged : m))
    if (dragged && !shown.markers.some((m) => m.id === dragged.id)) markers.push(dragged)
    return markers.filter((m) => !m.hiddenFromPlayers)
  }

  /** Starts a Ping on the open Map; one on a Token replaces the Ping already running on it. */
  private ping(target: PingTarget) {
    let own: PingTarget
    if ('tokenId' in target) {
      tokenById(this.ctx, target.tokenId)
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
    const ground = sentClearGround(sent)
    const seenTokens = new Set(sentTokensSeen(sent).map((t) => t.id))
    const seen = (p: PingView) => ('tokenId' in p.target ? seenTokens.has(p.target.tokenId) : pointClearOfFog(p.target.point, ground))
    return this.pings.on(this.shownMapId).filter(seen)
  }

  /** The Ruler as a screen with this Calibration shows it. */
  private rulerView(calibration: Calibration): RulerView | null {
    return this.ruler && rulerView(this.ruler.ends, calibration)
  }

  dmModel(): DmViewModel {
    const seen = new Set(this.pingsPlayersSee().map((p) => p.id))
    return {
      projectName: this.projectName,
      notesFolder: this.notesFolder,
      maps: this.hasMaps() ? this.prep.maps.map((m) => this.mapTab(m)) : [],
      openMapId: this.hasMaps() ? this.openMapId : null,
      shownMapId: this.shownMapId,
      map: this.mapInfo(this.openMapState.id, this.openMapState.pieces, this.openMapState.calibration),
      calibration: { ...this.openMapState.calibration },
      areas: this.openMapState.areas.map((a) => this.areaView(a)),
      clearings: structuredClone(this.openMapState.clearings ?? []),
      fogEdge: { ...this.openFogEdge },
      tokens: this.openMapState.tokens.map((t) => this.tokenView(t)),
      notePins: structuredClone(this.openMapState.pins ?? []),
      effectMarkers: this.openMapState.markers.map((m) => this.markerView(m, this.openMapState.calibration)),
      pings: this.pings.on(this.openMapId).map((p) => ({ ...p, seenByPlayers: seen.has(p.id) })),
      ruler: this.rulerView(this.openMapState.calibration),
      tableViewRect: this.liveTableViewRectView(),
      tableZoom: { sent: this.shownSent()?.viewport.zoom ?? null, min: this.minZoom(), fit: this.fitZoom() },
      display: { ...this.display },
      gridOverlay: { dm: this.dmGridOverlay, player: this.view.gridOverlay },
      backdrop: { colour: this.openMapState.backdrop?.colour ?? null, custom: !!this.openMapState.backdrop?.custom },
      combat: this.prep.combat && combatView(this.ctx, this.prep.combat),
      pcs: this.prep.pcs.map((p) => ({ id: p.id, name: p.name, colour: p.colour ?? null, inCombat: !!this.prep.combat?.combatants.some((c) => c.kind === 'pc' && c.pcId === p.id), sheet: p.sheet ?? null, tracking: p.tracking })),
      lairActions: this.prep.lairActions.map((a) => ({ ...a })),
      recentSpells: [...this.recentSpells],
      windowArrangement: this.windowArrangement,
      fiveEIcons: this.fiveEIcons(),
      markerTextures: this.markerTextures.view(),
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
      tableViewRect: false,
      gridOverlay: false,
      backdrop: false,
      handouts: false,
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
    // Outside Combat, Wounds count too (#269); a Combatant's last Send follows its health (`followLiveHealth`).
    const woundsChanged = (t: Token, was: Token) => sentHealthMark(this.ctx, was, sent.tokenHp ?? {}) !== sentHealthMark(this.ctx, t, this.openMapState.tokenHp)
    const tokenIds = this.openMapState.tokens
      .filter((t) => {
        const was = sentTokens.get(t.id)
        return t.path || !sameJson(was && playerFacing(this.ctx, was), playerFacing(this.ctx, t)) || (was && woundsChanged(t, was))
      })
      .map((t) => t.id)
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
    const tableViewRect = !sameJson(sent.viewport, this.tableViewRectPosition())
    const gridOverlay = sent.gridOverlay !== this.view.gridOverlay
    const backdrop = (sent.backdrop?.colour ?? null) !== (this.openMapState.backdrop?.colour ?? null)
    const clearings = !sameJson(sent.clearings ?? [], this.openMapState.clearings ?? [])
    const fogEdge = !sameJson(sent.fogEdge ?? DEFAULT_FOG_EDGE, this.openFogEdge)
    const otherMapShown = this.shownMapId !== this.openMapId
    const handouts = !sameJson(sent.handouts ?? [], liveHandouts(this.openMapState, this.handouts, sent.handouts ?? []))
    const flags = [handouts, otherMapShown, clearings, fogEdge, calibration, mapPieces, tableViewRect, gridOverlay, backdrop].filter(Boolean).length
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
      tableViewRect,
      gridOverlay,
      backdrop,
      handouts,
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
    this.statBlocks.clear()
    this.tokenImages.clear()
    this.recentSpells = []
    this.undoStack = []
    this.redoStack = []
    // Re-importing the same image keeps its pixels: the DM View already has it, so it would not provide them again.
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
      const centre = pieceCentre(piece, this.imageOf(piece), grid)
      piece.calibration = calibration
      Object.assign(piece, placeCentredAt(piece, this.imageOf(piece), grid, centre))
    }
    this.resampleBackdrop()
  }

  /** The Map edge: the bounding rectangle of the Map Pieces, or null without a Map. */
  private mapEdge(pieces: MapPiece[], grid: Calibration): Rect | null {
    return unionRect(pieces.map((p) => pieceBounds(p, this.imageOf(p), grid)))
  }

  /** The image ids of every Map Piece, on the DM View (the open Map) or the Table View window (the shown Map). */
  private shownImageIds(): Set<string> {
    return new Set([...this.openMapState.pieces, ...(this.shownSent()?.pieces ?? [])].map((p) => p.imageId))
  }

  private tokenView(t: Token): TokenView {
    const statBlock = statBlockOf(this.ctx, t)
    const hp = tokenHp(this.ctx, t)
    const health = healthDescription(hp)
    const combatant = combatantOfToken(this.ctx, t.id)
    return {
      ...playerTokenView(this.ctx, t, this.openMapState.calibration),
      ...(t.colour ? { colourPicked: true as const } : {}),
      name: t.name,
      size: t.size,
      hiddenFromPlayers: t.hiddenFromPlayers,
      visibleToPlayers: tokenVisibleToPlayers(t, this.openMapState.calibration, clearGround(this.openMapState, this.view.revealed)),
      statBlock: structuredClone(statBlock),
      hp: { ...hp },
      health,
      healthHidden: !!t.healthHidden,
      combatantId: combatant?.id ?? null,
      ...(combatant && { moved: { ...(combatant.moved ?? { feet: 0, diagonals: 0 }), ownTurn: takingTurn(this.prep.combat!, combatant) } }),
      ...(t.path ? { path: t.path.points.map((p) => ({ ...p })), pathId: t.path.id } : {}),
      // The HP ring and Wounds follow its HP in or out of Combat (#269); the rest only while it is a Combatant.
      marks: combatant
        ? { active: activeCombatant(this.prep.combat!) === combatant, health: healthMark(health), hp: { ...hp }, conditions: tokenConditions(this.ctx, (target) => this.iconOf(target), combatant.id), ...(concentrationOf(this.prep.combat, combatant.id) ? { concentrating: true as const } : {}) }
        : { active: false, health: healthMark(health), hp: { ...hp }, conditions: [] },
    }
  }

  private markerView(m: EffectMarker, calibration: Calibration): EffectMarkerView {
    const placedAt = this.placedAt.get(m.id)
    return { ...effectMarkerView({ ...m, colour: shownColour(m, this.markerTextures.drawnOn(m)) }, calibration.pixelsPerSquare), ...(m.colour ? { colourPicked: true as const } : {}), ...(m.expiry ? { expiry: { ...m.expiry } } : {}), ...(placedAt !== undefined ? { placedAt } : {}), ...(m.id === this.drag.reservedId ? { placer: true as const } : {}) }
  }

  private newId(prefix: string): string {
    return `${prefix}-${++this.idCounter}`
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
   * Move to Map: takes a Token, with its HP, off its Map and puts it at the centre of the other Map's Table View rectangle,
   * snapped to that Map's Grid. Its Combatant names it by id, so it keeps its place in the Combat and its Conditions.
   */
  private moveTokenToMap(tokenId: string, mapId: string) {
    const token = anyToken(this.prep, tokenId)
    const from = mapOfToken(this.prep, tokenId)!
    const to = this.mapById(mapId)
    if (to === from) throw new Error(`${token.name} is already on ${to.name}`)
    const { mapRect } = tableViewRectView(to.calibration, this.liveOf(to.id).tableViewRect, this.display)
    token.centre = snapTokenCentre({ x: mapRect.x + mapRect.width / 2, y: mapRect.y + mapRect.height / 2 }, token.size, to.calibration)
    delete token.path
    from.tokens = from.tokens.filter((t) => t !== token)
    to.tokens.push(token)
    const hp = from.tokenHp[tokenId]
    delete from.tokenHp[tokenId]
    if (hp) to.tokenHp[tokenId] = hp
  }

  private centreTableViewRectOn(centre: Point) {
    const { col, row } = toSquares(centre, this.openMapState.calibration)
    const { squaresAcross, squaresDown } = this.liveTableViewRectView()
    this.moveTableViewRectTo(this.squarePosition({ col: col - squaresAcross / 2, row: row - squaresDown / 2 }))
  }

  /** Moves the open Map's Table View rectangle, keeping its rotation and Table Zoom. */
  private moveTableViewRectTo({ col, row }: SquarePosition) {
    const { rotation, zoom } = this.view.tableViewRect
    this.view.tableViewRect = { col, row, rotation, zoom }
  }

  /** A top-left corner in Squares, on whole Squares at Table Scale (ADR 0003) and as given otherwise (ADR 0009). */
  private squarePosition({ col, row }: SquarePosition): SquarePosition {
    return isTableScale(this.view.tableViewRect.zoom) ? { col: Math.round(col), row: Math.round(row) } : { col, row }
  }

  private liveTableViewRectView(): TableViewRectView {
    return tableViewRectView(this.openMapState.calibration, this.tableViewRectPosition(), this.display)
  }

  /** The Table Zoom that fits the whole Map at the DM View's current rotation and Calibration. */
  private fitZoom(): number | null {
    return fitMapZoom(this.mapEdge(this.openMapState.pieces, this.openMapState.calibration), this.openMapState.calibration, this.display, this.view.tableViewRect.rotation, squarePxFor(this.display))
  }

  private minZoom(): number {
    return minTableZoom(this.fitZoom())
  }

}

/** The Areas players were Sent, under the names the DM has given them since: names never reach players. */
function revertedAreas(live: Area[], sent: Area[]): Area[] {
  const names = new Map(live.map((a) => [a.id, a.name]))
  return sent.map((a) => ({ ...a, name: names.get(a.id) ?? a.name }))
}

/** A Project not yet imported: one blank Map, and nothing shared yet. */
function emptyPrep(): PrepState {
  return { maps: [emptyMap(BLANK_MAP_ID, 'Untitled', { ...DEFAULT_CALIBRATION })], combat: null, pcs: [], lairActions: [] }
}

function emptyMap(id: string, name: string, calibration: Calibration): MapState {
  return { id, name, calibration, pieces: [], areas: [], markers: [], tokens: [], tokenHp: {} }
}

/** A Map's state outside undo before anything is revealed, moved or Sent: the Table View rectangle at the Grid origin at Table Scale. */
function newLive(): MapLive {
  return { revealed: new Set(), tableViewRect: { col: 0, row: 0, rotation: 0, zoom: 1 }, gridOverlay: false, sent: null }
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
    case 'setHealthHidden':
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

/** The Tokens players were Sent, under the names the DM has given them since: names never reach players. */
function revertedTokens(live: Token[], sent: Token[]): Token[] {
  const names = new Map(live.map((t) => [t.id, t.name]))
  return sent.map(({ path: _sentPath, ...t }) => ({ ...t, name: names.get(t.id) ?? t.name }))
}

/** The HP Revert leaves: a Combatant's live, every other Token's as Sent. */
function revertedHp(live: Record<string, Hp>, sent: Record<string, Hp>, isCombatant: (tokenId: string) => boolean): Record<string, Hp> {
  return Object.fromEntries([...Object.entries(live).filter(([id]) => isCombatant(id)), ...Object.entries(sent).filter(([id]) => !isCombatant(id))])
}

/** What players see of a Token, to tell which Tokens have Unsent Changes. */
function playerFacing(ctx: SessionContext, t: Token) {
  return { label: t.label, colour: tokenColour(ctx, t), size: t.size, centre: t.centre, imageId: t.imageId ?? null, hidden: t.hiddenFromPlayers }
}

/** What Fog leaves clear on a Map with these Areas and Clearings, of which the Areas in `revealed` are revealed. */
function clearGround({ areas, clearings }: Pick<MapState, 'areas' | 'clearings'>, revealed: Set<string>): ClearGround {
  return { revealedAreas: areas.filter((a) => revealed.has(a.id)), clearings: clearings ?? [] }
}

const sentClearGround = (sent: SentState): ClearGround => clearGround(sent, new Set(sent.revealedAreaIds))

/**
 * Players see a Token at rest unless it is hidden from them or all of it is under Fog: outside every revealed Area and
 * every Clearing (ADR-0016, ADR-0030). This one rule decides whether the Table View window keeps drawing it, the Turn Order
 * Strip cards, the DM View fading and the Start combat screen's eye-off mark. One that fails it is still drawn while it
 * passes along its Path, for which see `sentPath` (ADR-0026).
 */
function tokenVisibleToPlayers(t: Token, calibration: Calibration, ground: ClearGround): boolean {
  return !t.hiddenFromPlayers && circleClearOfFog(t.centre, tokenSquares(t.size) * calibration.pixelsPerSquare, ground)
}

/** The Tokens of a Send that players see at rest. */
function sentTokensSeen(sent: SentState): Token[] {
  const ground = sentClearGround(sent)
  return sent.tokens.filter((t) => tokenVisibleToPlayers(t, sent.calibration, ground))
}

/**
 * The Path the Send `sent` shows players its Token `t` travelling (ADR-0026, #245), given the Send `before` it. It starts
 * where players saw the Token at rest; if they did not, it is as the DM drew it, since a line from a place under Fog that
 * is not on the Path could cross what is revealed. Without a new Path, a Token that stays put keeps the one it may still
 * be on. None for a Token new or hidden from players in either Send, nor for one under the newly Sent Fog all the way.
 */
function sentPath(t: Token, before: SentState | null, sent: SentState): TokenPath | undefined {
  const was = before?.tokens.find((b) => b.id === t.id)
  if (!before || !was || was.hiddenFromPlayers || t.hiddenFromPlayers) return undefined
  let path = t.path
  if (path && tokenVisibleToPlayers(was, before.calibration, sentClearGround(before))) path = { ...path, points: [{ ...was.centre }, ...path.points.slice(1)] }
  if (!path && sameJson(was.centre, t.centre)) path = structuredClone(was.path)
  return path && pathClearOfFog(path.points, tokenSquares(t.size) * sent.calibration.pixelsPerSquare, sentClearGround(sent)) ? path : undefined
}

function quarterTurn(rotation: Rotation): Rotation {
  if (![0, 90, 180, 270].includes(rotation)) throw new Error('A Map Piece turns in steps of 90°')
  return rotation
}

/** Display pixels per inch, which is one Square at Table Scale. */
function squarePxFor(display: DisplaySettings): number {
  return pixelsPerInch(display)
}

/** The Table View rectangle for a given Calibration and position; every input is explicit so live and Sent state never mix. */
function tableViewRectView(calibration: Calibration, position: TableViewRectPosition, display: DisplaySettings): TableViewRectView {
  const { rotation, zoom } = position
  // Display pixels per Square: one inch at Table Scale, scaled by the Table Zoom.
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

