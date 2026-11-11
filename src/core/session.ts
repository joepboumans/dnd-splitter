import { edgeColour, isBackdropColour } from './backdrop'
import { parseDd2vtt } from './dd2vtt'
import { effectMarkerView, isMarkerChange, normaliseRotation } from './effectMarkers'
import { fromSquares, normaliseCalibration, snapToGrid, toSquares, type SquarePosition } from './grid'
import { readImageInfo } from './imageInfo'
import { readProjectFile, writeProjectFile } from './projectFile'
import { calibrationFromMapSize } from './mapSize'
import { clampZoom, fitMapZoom, isTableScale, minPlayerZoom } from './playerZoom'
import { pixelsPerInch } from './tableScale'
import { clearOfFog, DEFAULT_TOKEN_COLOUR, snapTokenCentre, tokenLabel, tokenSquares } from './tokens'
import type { CreatureSize, StatBlock } from './library'
import type {
  AreaView,
  Calibration,
  Command,
  CommandResult,
  DisplaySettings,
  DmScreenModel,
  EffectKind,
  EffectMarkerChanges,
  EffectMarkerView,
  InProgressEffectMarker,
  MapInfo,
  MapPixels,
  PlayerScreenModel,
  PlayerTokenView,
  PlayerViewportView,
  Point,
  Rotation,
  ShapeInput,
  TokenChanges,
  TokenView,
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
 * Commands after which an in-progress Effect Marker is out of date: they commit or discard the drag, or change which
 * Effect Markers exist. Clearing it here, rather than waiting for the DM Screen to say so, means a commit and its
 * "stop showing the drag" can never reach the Player Screen in the wrong order. It is cleared only once the command
 * has succeeded: a refused commit changes nothing, and the DM Screen then cancels the drag itself.
 */
const ENDS_EFFECT_MARKER_DRAG = new Set<Command['type']>([
  'addEffectMarker',
  'updateEffectMarker',
  'removeEffectMarker',
  'undo',
  'redo',
  'importImageMap',
  'importDd2vtt',
  'blackOutPlayerScreen',
])

/** Commands that are prep edits and so go through undo/redo. */
const PREP_EDITS = new Set<Command['type']>([
  'setCalibration',
  'calibrateFromCorners',
  'calibrateFromMapSize',
  'addArea',
  'renameArea',
  'removeArea',
  'setAreaInverse',
  'addShape',
  'replaceShape',
  'moveShapeCorner',
  'removeShape',
  'addEffectMarker',
  'updateEffectMarker',
  'removeEffectMarker',
  'setBackdropColour',
  'resetBackdropColour',
  'addToken',
  'moveToken',
  'updateToken',
  'removeToken',
])

export const DEFAULT_MARKER_COLOUR = '#ff7a1a'

/**
 * The colour shown past the Map edge where a revealed Inverse Area reaches. Sampled from the Map edge unless the DM
 * picked it (`custom`).
 */
interface Backdrop {
  colour: string
  custom?: true
}

/** Everything undo/redo covers: prep edits only. */
interface PrepState {
  calibration: Calibration
  areas: Area[]
  markers: EffectMarker[]
  /** Unset until the Map's pixels arrive to sample it from (see provideMapPixels). */
  backdrop?: Backdrop
  tokens: Token[]
}

/**
 * One undo step. Prep edits record only `prep`; a Revert also records the Reveal State, Player Viewport and
 * Player Screen grid overlay it discarded, so undoing it brings those back too.
 */
interface HistoryStep {
  prep: PrepState
  live?: LiveState
}

/** DM Screen state outside PrepState that Revert discards. */
interface LiveState {
  revealedAreaIds: string[]
  viewport: ViewportPosition
  gridOverlay: boolean
}

/**
 * What the Player Screen shows: the DM Screen's state at the last Send (ADR 0006). Effect Markers are not in it:
 * players always see the current ones (ADR 0008).
 */
interface SentState {
  calibration: Calibration
  areas: Area[]
  revealedAreaIds: string[]
  viewport: ViewportPosition
  gridOverlay: boolean
  /** Unset when the Backdrop colour had not been sampled yet at that Send. */
  backdrop?: Backdrop
  tokens: Token[]
}

/** The JSON part of a `.dndsplit` file. */
interface SavedState {
  projectName: string
  prep: PrepState
  revealedAreaIds: string[]
  display: DisplaySettings
  viewport: ViewportPosition
  gridOverlay: { dm: boolean; player: boolean }
  idCounter: number
  /** The last Send, so reopening restores what players had seen; null if nothing was Sent. */
  sent: SentState | null
  /** The Stat Block copies the Tokens were placed with, live and Sent, by copy id. */
  statBlocks: Record<string, ProjectStatBlock>
}

export class Session {
  private projectName = 'Untitled'
  private map: (MapInfo & { bytes: Uint8Array }) | null = null
  private prep: PrepState = emptyPrep({ ...DEFAULT_CALIBRATION })
  /** Ids of revealed Areas. Kept out of PrepState so undo never re-hides anything. */
  private revealed = new Set<string>()
  private display: DisplaySettings = { ...DEFAULT_DISPLAY }
  private viewportSquare = { col: 0, row: 0 }
  private viewportRotation: Rotation = 0
  private viewportZoom = 1
  private gridOverlay = { dm: true, player: false }
  private idCounter = 0
  /** Null until the first Send, and again after a new Map is imported. */
  private sent: SentState | null = null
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
  /** The Map's pixels, for sampling the Backdrop colour; provided by the DM Screen and never saved. */
  private mapPixels: { imageId: string; pixels: MapPixels } | null = null
  /**
   * Token Images by id, a content hash. Kept out of PrepState so undo never copies image bytes; only ever added to
   * while the Project is open, so undo can always bring back a Token's image. Saving drops the unused ones.
   */
  private tokenImages = new Map<string, Uint8Array>()
  /**
   * The Stat Block copies Tokens were placed with, by copy id, a content hash: Tokens placed from the same unchanged
   * Stat Block share one copy, and editing it in the Library makes a new copy for the Tokens placed after. Kept out
   * of PrepState for the same reason as `tokenImages`: undo never loses the Stat Block of a Token that Revert or redo
   * can bring back.
   */
  private statBlocks = new Map<string, ProjectStatBlock>()

  private undoStack: HistoryStep[] = []
  private redoStack: HistoryStep[] = []

  /** Applies one command. A command that throws leaves the Project unchanged. */
  dispatch(command: Command): CommandResult {
    const result = this.run(command)
    if (ENDS_EFFECT_MARKER_DRAG.has(command.type)) this.inProgress = null
    return result
  }

  private run(command: Command): CommandResult {
    if (command.type === 'undo') return this.stepHistory(this.undoStack, this.redoStack)
    if (command.type === 'redo') return this.stepHistory(this.redoStack, this.undoStack)
    if (command.type === 'revert') return this.revert()
    if (!PREP_EDITS.has(command.type)) return this.apply(command)

    const before = structuredClone(this.prep)
    let result: CommandResult
    try {
      result = this.apply(command)
    } catch (error) {
      this.prep = before
      throw error
    }
    this.pushUndo({ prep: before })
    return result
  }

  private pushUndo(step: HistoryStep) {
    this.undoStack.push(step)
    if (this.undoStack.length > MAX_UNDO_STEPS) this.undoStack.shift()
    this.redoStack = []
  }

  /**
   * Discards exactly the Unsent Changes, as one undo step, so the DM Screen shows players' view again. Area names,
   * which players never see, and Effect Markers, which players already see as they are (ADR 0008), stay as they
   * are. Does nothing before the first Send or when nothing is unsent.
   */
  private revert(): CommandResult {
    const sent = this.sent
    if (!sent || this.unsentChanges().count === 0) return {}
    const before: HistoryStep = { prep: structuredClone(this.prep), live: this.liveState() }
    this.restore({
      prep: structuredClone({
        calibration: sent.calibration,
        areas: revertedAreas(this.prep.areas, sent.areas),
        markers: this.prep.markers,
        ...(sent.backdrop ? { backdrop: sent.backdrop } : {}),
        tokens: revertedTokens(this.prep.tokens, sent.tokens),
      }),
      live: { revealedAreaIds: [...sent.revealedAreaIds], viewport: { ...sent.viewport }, gridOverlay: sent.gridOverlay },
    })
    this.pushUndo(before)
    return {}
  }

  private liveState(): LiveState {
    return {
      revealedAreaIds: [...this.revealed],
      viewport: this.viewportPosition(),
      gridOverlay: this.gridOverlay.player,
    }
  }

  private restore(step: HistoryStep) {
    this.prep = step.prep
    if (!step.live) return
    this.revealed = new Set(step.live.revealedAreaIds)
    this.viewportSquare = { col: step.live.viewport.col, row: step.live.viewport.row }
    this.viewportRotation = step.live.viewport.rotation
    this.viewportZoom = step.live.viewport.zoom
    this.gridOverlay.player = step.live.gridOverlay
  }

  /** Serialises the Project to `.dndsplit` bytes. Undo history is not saved. */
  save(): Uint8Array {
    const state: SavedState = {
      projectName: this.projectName,
      prep: this.prep,
      revealedAreaIds: [...this.revealed].filter((id) => this.prep.areas.some((a) => a.id === id)),
      display: this.display,
      viewport: this.viewportPosition(),
      gridOverlay: this.gridOverlay,
      idCounter: this.idCounter,
      sent: this.sent,
      statBlocks: {},
    }
    // Only what a Token uses is saved: Stat Blocks of deleted Tokens and images no Token shows any more are dropped.
    const tokens = [...this.prep.tokens, ...(this.sent?.tokens ?? [])]
    for (const { statBlockCopyId } of tokens) state.statBlocks[statBlockCopyId] = this.statBlocks.get(statBlockCopyId)!
    const tokenImages: Record<string, Uint8Array> = {}
    for (const { imageId } of tokens) {
      const bytes = imageId && this.tokenImages.get(imageId)
      if (bytes) tokenImages[imageId] = bytes
    }
    return writeProjectFile(state, this.map && { bytes: this.map.bytes, mime: this.map.mime }, tokenImages)
  }

  static load(bytes: Uint8Array): Session {
    const { state, mapImage, tokenImages } = readProjectFile<SavedState>(bytes)
    const session = new Session()
    if (mapImage) session.map = { ...readImageInfo(mapImage), imageId: imageId(mapImage), bytes: mapImage }
    session.projectName = state.projectName
    session.prep = state.prep
    session.revealed = new Set(state.revealedAreaIds)
    session.display = state.display
    session.viewportSquare = { col: state.viewport.col, row: state.viewport.row }
    session.viewportRotation = state.viewport.rotation
    session.viewportZoom = state.viewport.zoom
    session.gridOverlay = state.gridOverlay
    session.idCounter = state.idCounter
    session.sent = state.sent
    session.tokenImages = new Map(Object.entries(tokenImages))
    session.statBlocks = new Map(Object.entries(state.statBlocks))
    for (const t of [...session.prep.tokens, ...(session.sent?.tokens ?? [])]) {
      if (!session.statBlocks.has(t.statBlockCopyId)) throw new Error(`Project file is missing the Stat Block of ${t.name}`)
      // A Token whose image is missing from the file is drawn as a plain circle.
      if (t.imageId && !session.tokenImages.has(t.imageId)) delete t.imageId
    }
    return session
  }

  /** A Token Image's WebP bytes, for renderers to load, or null if the Project has no image with that id. */
  tokenImageBytes(imageId: string): Uint8Array | null {
    return this.tokenImages.get(imageId) ?? null
  }

  /** The Map image as imported, for renderers to load. */
  mapImageBytes(): Uint8Array | null {
    return this.map?.bytes ?? null
  }

  private stepHistory(from: HistoryStep[], to: HistoryStep[]): CommandResult {
    const target = from.pop()
    if (target) {
      to.push({ prep: this.prep, ...(target.live ? { live: this.liveState() } : {}) })
      this.restore(target)
    }
    return {}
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
      case 'setCalibration':
        this.prep.calibration = normaliseCalibration(command.calibration)
        this.resampleBackdrop()
        return {}
      case 'calibrateFromCorners': {
        if (!(command.squares > 0)) throw new Error('Squares between corners must be positive')
        const span = Math.max(Math.abs(command.b.x - command.a.x), Math.abs(command.b.y - command.a.y))
        const pixelsPerSquare = span / command.squares
        this.prep.calibration = normaliseCalibration({ pixelsPerSquare, offsetX: command.a.x, offsetY: command.a.y })
        this.resampleBackdrop()
        return {}
      }
      case 'calibrateFromMapSize': {
        if (!this.map) throw new Error('Import a Map first')
        this.prep.calibration = normaliseCalibration(calibrationFromMapSize(this.map, command.a, command.b))
        this.resampleBackdrop()
        return {}
      }
      case 'addArea': {
        const area: Area = { id: this.newId('area'), name: command.name, shapes: command.shapes.map((s) => this.makeShape(s)) }
        if (command.inverse) area.inverse = true
        this.prep.areas.push(area)
        return { createdId: area.id }
      }
      case 'renameArea':
        this.area(command.areaId).name = command.name
        return {}
      case 'removeArea':
        this.area(command.areaId)
        // Its Reveal State stays put, so undoing the delete restores what players had seen.
        this.prep.areas = this.prep.areas.filter((a) => a.id !== command.areaId)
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
        this.prep.markers.push(marker)
        return { createdId: marker.id }
      }
      case 'updateEffectMarker':
        this.applyMarkerChanges(this.marker(command.markerId), command.changes)
        return {}
      case 'removeEffectMarker':
        this.marker(command.markerId)
        this.prep.markers = this.prep.markers.filter((m) => m.id !== command.markerId)
        return {}
      case 'addToken':
        return { createdId: this.addToken(command.statBlock, command.tokenImage, command.at, command.offGrid) }
      case 'moveToken': {
        const token = this.token(command.tokenId)
        token.centre = command.offGrid ? finitePoint(command.to) : snapTokenCentre(command.to, token.size, this.prep.calibration)
        return {}
      }
      case 'updateToken':
        applyTokenChanges(this.token(command.tokenId), command.changes)
        return {}
      case 'removeToken':
        this.token(command.tokenId)
        this.prep.tokens = this.prep.tokens.filter((t) => t.id !== command.tokenId)
        return {}
      case 'showInProgressEffectMarker':
        this.inProgress = command.inProgress && this.resolveInProgress(command.inProgress)
        return {}
      case 'movePlayerViewport':
        this.viewportSquare = this.squarePosition(toSquares(command.topLeft, this.prep.calibration))
        return {}
      case 'rotatePlayerViewport': {
        const r = this.liveViewportView().mapRect
        this.viewportRotation = command.rotation
        this.centreViewportOn({ x: r.x + r.width / 2, y: r.y + r.height / 2 })
        return {}
      }
      case 'centrePlayerViewport':
        this.centreViewportOn(command.centre)
        return {}
      case 'zoomPlayerViewport': {
        const r = this.liveViewportView().mapRect
        this.viewportZoom = clampZoom(command.zoom, this.minZoom())
        if (isTableScale(this.viewportZoom)) this.viewportZoom = 1
        this.centreViewportOn({ x: r.x + r.width / 2, y: r.y + r.height / 2 })
        return {}
      }
      case 'fitPlayerViewportToMap': {
        const fit = this.fitZoom()
        if (fit === null || !this.map) throw new Error('Import a Map first')
        this.viewportZoom = clampZoom(fit, this.minZoom())
        if (isTableScale(this.viewportZoom)) this.viewportZoom = 1
        this.centreViewportOn({ x: this.map.width / 2, y: this.map.height / 2 })
        return {}
      }
      case 'setDisplay': {
        const next = { ...this.display }
        if (command.diagonalCm !== undefined) next.diagonalCm = command.diagonalCm
        if (command.widthPx !== undefined) next.widthPx = command.widthPx
        if (command.heightPx !== undefined) next.heightPx = command.heightPx
        for (const v of [next.diagonalCm, next.widthPx, next.heightPx]) {
          if (!(v > 0) || !Number.isFinite(v)) throw new Error('Display diagonal and resolution must be positive')
        }
        this.display = next
        return {}
      }
      case 'setGridOverlay':
        this.gridOverlay[command.screen] = command.visible
        return {}
      case 'setBackdropColour':
        if (!isBackdropColour(command.colour)) throw new Error('Backdrop colour must look like #rrggbb')
        this.prep.backdrop = { colour: command.colour.toLowerCase(), custom: true }
        return {}
      case 'resetBackdropColour': {
        const colour = this.sampleBackdrop(this.prep.calibration)
        if (!colour) throw new Error('The Map image is still loading; try again in a moment')
        this.prep.backdrop = { colour }
        return {}
      }
      case 'provideMapPixels':
        if (!this.map || command.imageId !== this.map.imageId) return {}
        this.mapPixels = { imageId: command.imageId, pixels: command.pixels }
        this.fillMissingBackdrops()
        return {}
      case 'send':
        this.sent = this.snapshotForSend()
        return {}
      case 'blackOutPlayerScreen':
        this.sent = null
        return {}
      case 'setRevealed':
        command.areaIds.forEach((id) => this.area(id))
        for (const id of command.areaIds) {
          if (command.revealed) this.revealed.add(id)
          else this.revealed.delete(id)
        }
        return {}
      default:
        throw new Error(`Unknown command: ${(command as Command).type}`)
    }
  }

  /** The Backdrop colour sampled from the Map edge with the given Calibration, or null without the Map's pixels. */
  private sampleBackdrop(calibration: Calibration): string | null {
    if (!this.map || this.mapPixels?.imageId !== this.map.imageId) return null
    return edgeColour(this.mapPixels.pixels, this.map, calibration)
  }

  /** After Grid calibration, a sampled Backdrop colour is sampled again; one the DM picked stays. */
  private resampleBackdrop() {
    if (this.prep.backdrop?.custom) return
    const colour = this.sampleBackdrop(this.prep.calibration)
    if (colour) this.prep.backdrop = { colour }
  }

  /**
   * Samples a Backdrop colour wherever there is none yet: a Map just imported, or a Project saved before Backdrops
   * existed. The last Send gets one sampled with its own Calibration, so this never makes an Unsent Change.
   */
  private fillMissingBackdrops() {
    if (!this.prep.backdrop) {
      const colour = this.sampleBackdrop(this.prep.calibration)
      if (colour) this.prep.backdrop = { colour }
    }
    if (this.sent && !this.sent.backdrop) {
      const colour = this.sampleBackdrop(this.sent.calibration)
      if (colour) this.sent.backdrop = { colour }
    }
  }

  /** The DM Screen's state as players would see it if Sent now. */
  private snapshotForSend(): SentState {
    return structuredClone({
      calibration: this.prep.calibration,
      areas: this.prep.areas,
      revealedAreaIds: [...this.revealed],
      viewport: this.viewportPosition(),
      gridOverlay: this.gridOverlay.player,
      ...(this.prep.backdrop ? { backdrop: this.prep.backdrop } : {}),
      tokens: this.prep.tokens,
    })
  }

  /** Where the DM Screen's Player Viewport is, in the shape a Send and the Project file store it. */
  private viewportPosition(): ViewportPosition {
    return { ...this.viewportSquare, rotation: this.viewportRotation, zoom: this.viewportZoom }
  }

  /**
   * What the Player Screen shows: the last Send plus the current Effect Markers, or null (black) before the first
   * Send, so Effect Markers appear only once there is a Map to show them on.
   */
  playerModel(): PlayerScreenModel | null {
    const sent = this.sent
    if (!sent) return null
    // The display describes the physical Player Display, so it applies at once rather than on Send.
    const squarePx = squarePxFor(this.display)
    const revealed = new Set(sent.revealedAreaIds)
    return {
      map: this.mapInfo(),
      calibration: { ...sent.calibration },
      viewport: viewportView(sent.calibration, sent.viewport, this.display),
      display: { ...this.display, squarePx, scale: squarePx / sent.calibration.pixelsPerSquare },
      areas: sent.areas.map((a) => ({
        id: a.id,
        fogged: !revealed.has(a.id),
        inverse: !!a.inverse,
        polygons: a.shapes.map((s) => s.points.map((p) => ({ ...p }))),
      })),
      tokens: sent.tokens
        .filter((t) => tokenVisibleToPlayers(t, sent.areas, revealed))
        .map((t) => playerTokenView(t, sent.calibration)),
      // Effect Markers are live (ADR 0008), but their feet are measured with the Sent Calibration, like the Map,
      // Grid and Table Scale players see, so a marker matches the players' Squares and minis.
      effectMarkers: this.markersPlayersSee().map((m) => this.markerView(m, sent.calibration)),
      gridOverlay: sent.gridOverlay,
      backdropColour: sent.backdrop?.colour ?? null,
    }
  }

  /** The current Effect Markers with the in-progress one in its place (or added last), less those hidden from players. */
  private markersPlayersSee(): EffectMarker[] {
    const dragged = this.inProgress
    const markers = this.prep.markers.map((m) => (m.id === dragged?.id ? dragged : m))
    if (dragged && !this.prep.markers.some((m) => m.id === dragged.id)) markers.push(dragged)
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

  dmModel(): DmScreenModel {
    return {
      projectName: this.projectName,
      map: this.mapInfo(),
      calibration: { ...this.prep.calibration },
      areas: this.prep.areas.map((a) => this.areaView(a)),
      tokens: this.prep.tokens.map((t) => this.tokenView(t)),
      effectMarkers: this.prep.markers.map((m) => this.markerView(m, this.prep.calibration)),
      viewport: this.liveViewportView(),
      playerZoom: { sent: this.sent?.viewport.zoom ?? null, min: this.minZoom(), fit: this.fitZoom() },
      display: { ...this.display },
      gridOverlay: { ...this.gridOverlay },
      backdrop: { colour: this.prep.backdrop?.colour ?? null, custom: !!this.prep.backdrop?.custom },
      mapPixelsNeeded: !!this.map && this.mapPixels?.imageId !== this.map.imageId,
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
      unsent: this.unsentChanges(),
    }
  }

  /**
   * Compares the DM Screen's state with the last Send, counting only what players would see change. Effect Markers
   * never count: players already see them (ADR 0008).
   */
  private unsentChanges(): UnsentChanges {
    const none: UnsentChanges = {
      count: 0,
      nothingSent: false,
      areaIds: [],
      removed: 0,
      tokenIds: [],
      removedTokens: 0,
      calibration: false,
      playerViewport: false,
      gridOverlay: false,
      backdrop: false,
    }
    if (!this.map) return none
    const sent = this.sent
    if (!sent) {
      // The Player Screen is black, so the Map itself is unsent, plus every Area on it.
      const areaIds = this.prep.areas.map((a) => a.id)
      const tokenIds = this.prep.tokens.map((t) => t.id)
      return { ...none, nothingSent: true, areaIds, tokenIds, count: 1 + areaIds.length + tokenIds.length }
    }

    const sentRevealed = new Set(sent.revealedAreaIds)
    const sentAreas = new Map(sent.areas.map((a) => [a.id, a]))
    const areaIds = this.prep.areas
      .filter((a) => {
        const was = sentAreas.get(a.id)
        return (
          !was ||
          sentRevealed.has(a.id) !== this.revealed.has(a.id) ||
          !!was.inverse !== !!a.inverse ||
          !sameJson(was.shapes, a.shapes)
        )
      })
      .map((a) => a.id)
    const liveAreaIds = new Set(this.prep.areas.map((a) => a.id))
    const removed = sent.areas.filter((a) => !liveAreaIds.has(a.id)).length

    const sentTokens = new Map(sent.tokens.map((t) => [t.id, t]))
    const tokenIds = this.prep.tokens.filter((t) => !sameJson(playerFacing(sentTokens.get(t.id)), playerFacing(t))).map((t) => t.id)
    const liveTokenIds = new Set(this.prep.tokens.map((t) => t.id))
    const removedTokens = sent.tokens.filter((t) => !liveTokenIds.has(t.id)).length

    const calibration = !sameJson(sent.calibration, this.prep.calibration)
    const playerViewport = !sameJson(sent.viewport, this.viewportPosition())
    const gridOverlay = sent.gridOverlay !== this.gridOverlay.player
    const backdrop = (sent.backdrop?.colour ?? null) !== (this.prep.backdrop?.colour ?? null)
    const flags = [calibration, playerViewport, gridOverlay, backdrop].filter(Boolean).length
    return {
      count: areaIds.length + removed + tokenIds.length + removedTokens + flags,
      nothingSent: false,
      areaIds,
      removed,
      tokenIds,
      removedTokens,
      calibration,
      playerViewport,
      gridOverlay,
      backdrop,
    }
  }

  private newProject(imageBytes: Uint8Array, calibration: Calibration, name?: string) {
    const info = readImageInfo(imageBytes)
    this.map = { ...info, imageId: imageId(imageBytes), bytes: imageBytes }
    this.projectName = name ?? 'Untitled'
    this.prep = emptyPrep(calibration)
    this.statBlocks = new Map()
    this.tokenImages = new Map()
    this.revealed = new Set()
    this.sent = null
    this.undoStack = []
    this.redoStack = []
    this.viewportSquare = { col: 0, row: 0 }
    this.viewportRotation = 0
    this.viewportZoom = 1
    // Re-importing the same image keeps its pixels: the DM Screen already has it, so it would not provide them again.
    if (this.mapPixels?.imageId !== this.map.imageId) this.mapPixels = null
    this.fillMissingBackdrops()
  }

  private area(id: string): Area {
    const area = this.prep.areas.find((a) => a.id === id)
    if (!area) throw new Error(`No Area with id ${id}`)
    return area
  }

  private shapeIndex(area: Area, shapeId: string): number {
    const index = area.shapes.findIndex((s) => s.id === shapeId)
    if (index < 0) throw new Error(`No Shape with id ${shapeId} in Area ${area.name}`)
    return index
  }

  private token(id: string): Token {
    const token = this.prep.tokens.find((t) => t.id === id)
    if (!token) throw new Error(`No Token with id ${id}`)
    return token
  }

  /** Places a Token, copying its Stat Block and Token Image into the Project; returns its id. */
  private addToken(statBlock: StatBlock, image: Uint8Array | undefined, at: Point, offGrid?: boolean): string {
    if (!statBlock?.id || !statBlock.name || tokenSquares(statBlock.size) === undefined) throw new Error('Pick a Stat Block to place')
    const centre = offGrid ? finitePoint(at) : snapTokenCentre(at, statBlock.size, this.prep.calibration)
    let imageId: string | undefined
    if (image) {
      if (readImageInfo(image).mime !== 'image/webp') throw new Error('A Token Image must be WebP')
      imageId = contentId('token-image', image)
      if (!this.tokenImages.has(imageId)) this.tokenImages.set(imageId, new Uint8Array(image))
    }
    const { image: _libraryPath, ...copy } = statBlock
    const statBlockCopyId = this.keepStatBlockCopy(copy)
    const number = 1 + Math.max(0, ...this.prep.tokens.filter((t) => t.statBlockId === statBlock.id).map((t) => t.number))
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
    this.prep.tokens.push(token)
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
    // Every Token's copy is kept while the Project is open, and loading checks the file has it.
    const statBlock = this.statBlocks.get(t.statBlockCopyId)
    if (!statBlock) throw new Error(`No Stat Block for the Token ${t.name}`)
    return {
      ...playerTokenView(t, this.prep.calibration),
      name: t.name,
      size: t.size,
      hiddenFromPlayers: t.hiddenFromPlayers,
      visibleToPlayers: tokenVisibleToPlayers(t, this.prep.areas, this.revealed),
      statBlock: structuredClone(statBlock),
    }
  }

  private marker(id: string): EffectMarker {
    const marker = this.prep.markers.find((m) => m.id === id)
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
    if (changes.origin) marker.origin = changes.offGrid ? finitePoint(changes.origin) : this.snapToGrid(changes.origin)
    if (changes.sizeFt !== undefined) marker.sizeFt = positive(changes.sizeFt, 'Size')
    if (changes.widthFt !== undefined) marker.widthFt = positive(changes.widthFt, 'Width')
    if (changes.rotation !== undefined) marker.rotation = normaliseRotation(changes.rotation)
    if (changes.colour !== undefined) marker.colour = changes.colour
    if (changes.label !== undefined) marker.label = changes.label
    if (changes.hiddenFromPlayers !== undefined) marker.hiddenFromPlayers = changes.hiddenFromPlayers
  }

  private markerView(m: EffectMarker, calibration: Calibration): EffectMarkerView {
    return effectMarkerView(m, calibration.pixelsPerSquare)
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
    return snapToGrid(p, this.prep.calibration)
  }

  private areaView(a: Area): AreaView {
    return {
      id: a.id,
      name: a.name,
      revealed: this.revealed.has(a.id),
      inverse: !!a.inverse,
      shapes: a.shapes.map((s) => ({ id: s.id, kind: s.kind, points: s.points.map((p) => ({ ...p })) })),
    }
  }

  private mapInfo(): MapInfo | null {
    if (!this.map) return null
    const { bytes: _bytes, ...info } = this.map
    return info
  }

  private centreViewportOn(centre: Point) {
    const { col, row } = toSquares(centre, this.prep.calibration)
    const { squaresAcross, squaresDown } = this.liveViewportView()
    this.viewportSquare = this.squarePosition({ col: col - squaresAcross / 2, row: row - squaresDown / 2 })
  }

  /** A top-left corner in Squares, on whole Squares at Table Scale (ADR 0003) and as given otherwise (ADR 0009). */
  private squarePosition({ col, row }: SquarePosition): SquarePosition {
    return isTableScale(this.viewportZoom) ? { col: Math.round(col), row: Math.round(row) } : { col, row }
  }

  private liveViewportView(): PlayerViewportView {
    return viewportView(this.prep.calibration, this.viewportPosition(), this.display)
  }

  /** The Player Zoom that fits the whole Map at the DM Screen's current rotation and Calibration. */
  private fitZoom(): number | null {
    return fitMapZoom(this.map, this.prep.calibration, this.display, this.viewportRotation, squarePxFor(this.display))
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

function emptyPrep(calibration: Calibration): PrepState {
  return { calibration, areas: [], markers: [], tokens: [] }
}

/** The Tokens players were Sent, under the names the DM has given them since: names never reach players. */
function revertedTokens(live: Token[], sent: Token[]): Token[] {
  const names = new Map(live.map((t) => [t.id, t.name]))
  return sent.map((t) => ({ ...t, name: names.get(t.id) ?? t.name }))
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

/** Players see a Token unless it is hidden from them or its centre is under Fog (ADR-0010). */
function tokenVisibleToPlayers(t: Token, areas: Area[], revealed: Set<string>): boolean {
  return !t.hiddenFromPlayers && clearOfFog(t.centre, areas.filter((a) => revealed.has(a.id)))
}

function playerTokenView(t: Token, calibration: Calibration): PlayerTokenView {
  return {
    id: t.id,
    label: t.label,
    colour: t.colour,
    imageId: t.imageId ?? null,
    centre: { ...t.centre },
    diameterPx: tokenSquares(t.size) * calibration.pixelsPerSquare,
  }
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

/** A content hash, so the same image always gets the same id and a different image a new one. */
function imageId(bytes: Uint8Array): string {
  return contentId('map', bytes)
}

function contentId(prefix: string, bytes: Uint8Array): string {
  let h = 0x811c9dc5
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i]
    h = Math.imul(h, 0x01000193)
  }
  return `${prefix}-${(h >>> 0).toString(16)}-${bytes.length}`
}

/** A copy of an Off-Grid point, which must still be a real position. */
function finitePoint(p: Point): Point {
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) throw new Error('A point must have finite coordinates')
  return { x: p.x, y: p.y }
}
