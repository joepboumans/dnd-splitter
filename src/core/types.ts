import type { ChosenMarkerTextures } from './markerTexture'
import type { DamageType } from './areaEffects'
import type { CharacterSheet } from './characterSheet'
import type { ChargesFor, Rest, SheetTracking } from './sheetTracking'
import type { SpellAnswer } from './spellAnswers'
import type { HealthDescription, Hp } from './combat'
import type { CustomCondition, FiveECondition, PlayerCondition } from './conditions'
import type { TurnBoundary, TurnEdge } from './turnExpiry'
import type { CreatureSize, StatBlock, StatBlockFeature } from './library'
import type { StripSize } from './stripSize'
import type { Movement } from './movement'
import type { WindowArrangement } from './windowArrangement'

/**
 * A point in Map pixels: the Grid's space, in which the Map's first Map Piece lies pixel for pixel unless moved
 * (ADR-0017). Areas, Tokens and Effect Markers are stored in it.
 */
export interface Point {
  x: number
  y: number
}

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

/** The fit of the Grid to an image: a Map Piece's, in its own pixels, or the Grid's own in Map pixels. */
export interface Calibration {
  pixelsPerSquare: number
  /** Pixel position of one Grid intersection, in [0, pixelsPerSquare). */
  offsetX: number
  offsetY: number
}

export type Rotation = 0 | 90 | 180 | 270

/** A polygon corner as drawn: `offGrid` keeps it where it is (the DM placed it with Shift). Not stored. */
export type CornerInput = Point & { offGrid?: boolean }

/** Shape input. Corners are given in Map pixels and snapped to Grid intersections, except Off-Grid corners. */
export type ShapeInput =
  | { kind: 'polygon'; points: CornerInput[] }
  | { kind: 'rectangle'; from: Point; to: Point }

/**
 * One stroke of the Fog tool (ADR-0030), in Map pixels: `clear` makes a Clearing, `fog` brushes Fog back over
 * Clearings (never over a revealed Area). A brush path is the points swept by a circle of `radius`.
 */
export type ClearingStroke = { op: 'clear' | 'fog' } & (
  | { kind: 'brush'; points: Point[]; radius: number }
  | ({ kind: 'rectangle' } & Rect)
  | { kind: 'circle'; centre: Point; radius: number }
)

export type FogEdgeStyle = 'plain' | 'ragged' | 'curling' | 'tendrils'

/** How the Fog ends along a Map's Areas and Clearings (ADR-0035); see `FOG_EDGE_RANGES` for the numbers. */
export interface FogEdge {
  style: FogEdgeStyle
  /** How far the Fog thins out over, in Squares; every style has it. */
  softness: number
  /** How much further in than that the style's shape goes, in Squares; Plain has none. */
  reach: number
  /** How fast Curling mist and Tendrils move; 0 stands still. */
  speed: number
  /** How many wisps Tendrils has. */
  density: number
}

export type EffectKind = 'sphere' | 'cone' | 'line' | 'cube'

export interface EffectMarkerInput {
  kind: EffectKind
  /** Map pixels; snapped to the nearest Grid intersection unless `offGrid` is set. */
  origin: Point
  /** Keeps `origin` where it is instead of snapping it: the DM placed or moved the marker with Shift. Not stored. */
  offGrid?: boolean
  /** Sphere radius, cone length, line length or cube side, in feet. */
  sizeFt: number
  /** Line width in feet (lines only). Defaults to 5. */
  widthFt?: number
  /** Degrees clockwise from pointing right (cone, line and cube only). */
  rotation?: number
  /** The colour the DM picked; null, or left out on a new one, for its default. */
  colour?: string | null
  label?: string
  hiddenFromPlayers?: boolean
  /**
   * How long it lasts in Combat (ADR-0013): instantaneous (cleared when the turn moves on), or a number of Rounds,
   * like a Condition's. Null drops the duration, so it stays until deleted. Ignored outside Combat. Not stored as
   * given: see `EffectMarkerView.expiry`.
   */
  duration?: EffectDuration | null
  /**
   * Placed from a Spell that needs concentration, cast by the Token `tokenId` or the PC `pcId`: in Combat the caster's
   * Combatant is marked Concentrating with the label as the spell, for `rounds` Rounds if set, replacing any mark it had.
   * Not stored.
   */
  concentration?: Caster & { rounds?: number }
  /** The Spell it was placed from and the damage it deals, which pick its Marker Texture (#285). */
  spellId?: string
  damageType?: DamageType
}

/**
 * An Effect Marker's duration: instantaneous, or `rounds` Rounds ending at the start (unless `at` says end) of the turn
 * of `combatantId`, else of the caster (the Combatant of `tokenId` or of the PC `pcId`), else of whoever's turn it is.
 */
export type EffectDuration = 'instantaneous' | (Pick<TurnDuration, 'rounds'> & Partial<Pick<TurnDuration, 'combatantId' | 'at'>> & { tokenId?: string; pcId?: string })

/** Who casts what an Effect Marker shows: a Token, or a PC, which has none. */
export type Caster = { tokenId: string } | { pcId: string }

/** When an Effect Marker placed in Combat is removed; `instantaneous` ones go without a notice. */
export type EffectMarkerExpiry = TurnBoundary & { instantaneous?: true }

export type EffectMarkerChanges = Partial<Omit<EffectMarkerInput, 'kind' | 'concentration' | 'spellId' | 'damageType'>>

/**
 * An Effect Marker the DM is still dragging: either a new one being dragged out, or changes to an existing one
 * (moved, or resized and turned by a handle). Players see it live (ADR 0008); it is never an Unsent Change, never
 * undoable and never saved. Hiding from players is not a drag, so an existing marker keeps its own setting.
 */
export type InProgressEffectMarker =
  | { marker: EffectMarkerInput }
  | { markerId: string; changes: Omit<EffectMarkerChanges, 'hiddenFromPlayers'> }

/** What the DM can change on a placed Token, besides moving it. */
export interface TokenChanges {
  name?: string
  /** The short name players see, such as G1. */
  label?: string
  /** `#rrggbb`; null goes back to its default: its Stat Block's, else the Theme's. */
  colour?: string | null
  hiddenFromPlayers?: boolean
}

export type GridScreen = 'dm' | 'player'

/**
 * A downscaled copy of a Map Piece image's pixels, which the DM View decodes and hands to the Session so it can
 * sample the Backdrop colour. RGBA, row by row, `width` by `height` pixels; it covers the whole image.
 */
export interface MapPixels {
  width: number
  height: number
  rgba: Uint8Array
}

/**
 * Commands that change no Project: the Map pixels (a Backdrop colour sampled from them is saved with the next change), a
 * Ping and the Ruler, which are never saved. Both screens update, with nothing to autosave.
 */
export const UNSAVED_COMMANDS: ReadonlySet<Command['type']> = new Set(['provideMapPixels', 'ping', 'setRuler', 'clearRuler', 'setHandoutContent'])

/**
 * Commands only main may send, never a window: a Character Sheet names the PDF that main later reads again, so a window
 * that could set one could have main read any file (#277). A window arrangement comes with the Project it was made in, and
 * main drops it when another was opened since (#401).
 */
export const MAIN_ONLY_COMMANDS: ReadonlySet<Command['type']> = new Set(['importCharacterSheet', 'arrangeWindows'])

/**
 * What a Handout shows (#319), read from the Notes folder by the DM View: one image (`html` null), or a Note rendered
 * and cut down to plain formatting, whose images are `<img data-image="i">`, `i` indexing `images`. Never file paths.
 */
export interface HandoutContent {
  html: string | null
  images: Uint8Array[]
}

/** A Handout on the Table View window: centred on (`x`, `y`), `width` Map pixels wide; its images come by id (`handoutImage`). */
export interface HandoutView {
  id: string
  x: number
  y: number
  width: number
  html: string | null
  images: string[]
}

export type Command =
  | { type: 'importImageMap'; bytes: Uint8Array; name?: string }
  | { type: 'importDd2vtt'; bytes: Uint8Array; name?: string }
  /**
   * Adds a Map to the Project from an image or `.dd2vtt`, the way a first import makes one, named after the file (`name`),
   * and opens it. Undoable. Returns its id.
   */
  | { type: 'addMap'; bytes: Uint8Array; format?: 'image' | 'dd2vtt'; name?: string }
  /** Renames a Map. */
  | { type: 'renameMap'; mapId: string; name: string }
  /** Moves a Map to `toIndex` in the Project's order of Maps. */
  | { type: 'reorderMaps'; mapId: string; toIndex: number }
  /** Pins a Note, image or Story Board (a path in the Notes folder) at a point of the open Map, DM-only (#317). Undoable. Returns its id. */
  | { type: 'addNotePin'; path: string; x: number; y: number }
  /** Moves a Note Pin of the open Map. Undoable. */
  | { type: 'moveNotePin'; pinId: string; x: number; y: number }
  /** Unpins a Note Pin of the open Map. Undoable. */
  | { type: 'removeNotePin'; pinId: string }
  /**
   * A Note or folder moved in the Notes folder, deleting included (`to` in `.trash`): Note Pins at or under `from`, on
   * every Map, follow it to `to`. Not undoable, like the move itself, and applied to the undo history too.
   */
  | { type: 'moveNotePins'; from: string; to: string }
  /** Shows a Note Pin of the open Map to players as a Handout (#319), `width` Map px wide (6 Squares unless given), or resizes it; refused for a Story Board's. Undoable; players get it on Send. */
  | { type: 'showHandout'; pinId: string; width?: number }
  /** Takes a Note Pin's Handout off the Table View window on the next Send. Undoable. */
  | { type: 'hideHandout'; pinId: string }
  /** Show HP and AC (#327): a shown Handout's embedded Stat Blocks add their AC and HP for players. Undoable; players get it on Send. */
  | { type: 'setHandoutStats'; pinIds: string[]; on: boolean }
  /** Moves a Note Pin's shown Handout to a point of the open Map (#324); the pin stays. Undoable; players get it on Send. */
  | { type: 'moveHandout'; pinId: string; x: number; y: number }
  /**
   * What a Note Pin's Handout shows now, as the DM View read it from the Notes folder; null once its Note is gone.
   * The next Send takes it to players; a change since the last Send is an Unsent Change. Not saved, not undoable.
   */
  | { type: 'setHandoutContent'; pinId: string; content: HandoutContent | null }
  /** Deletes a Map with its Tokens and Areas; the last Map stays. Deleting the shown Map takes effect on the next Send. */
  | { type: 'removeMap'; mapId: string }
  /** Makes a Map the open Map, the one the DM View shows and edits. Not an edit: never undone, never an Unsent Change. */
  | { type: 'openMap'; mapId: string }
  /**
   * Adds an image or `.dd2vtt` as a Map Piece (ADR-0017), just right of the Map and level with its top. An image takes
   * the Grid's pixels per Square until calibrated; a `.dd2vtt` brings its own Calibration. Returns its id.
   */
  | { type: 'addMapPiece'; bytes: Uint8Array; format: 'image' | 'dd2vtt'; name?: string }
  /**
   * Moves a Map Piece so its Calibration offset lands on Grid intersection (col, row): whole Squares. `rotation` turns
   * it about that point too, as one step.
   */
  | { type: 'moveMapPiece'; mapPieceId: string; col: number; row: number; rotation?: Rotation }
  /** Turns a Map Piece to a rotation, keeping its middle in place as near as whole Squares allow. */
  | { type: 'turnMapPiece'; mapPieceId: string; rotation: Rotation }
  /** Bring to front or Send to back: the front Map Piece is drawn over the others. */
  | { type: 'reorderMapPiece'; mapPieceId: string; to: 'front' | 'back' }
  /** Removes a Map Piece; the Map keeps at least one. */
  | { type: 'removeMapPiece'; mapPieceId: string }
  /**
   * Calibrates a Map Piece (`calibration` in its image's pixels); left out on a Map of one Map Piece, that one. On a
   * Map of one Map Piece the Grid is fitted to it, as before Map Pieces; otherwise the piece is scaled to the Grid.
   */
  | { type: 'setCalibration'; calibration: Calibration; mapPieceId?: string }
  /**
   * Two clicked Grid corners (Map pixels) that are `squares` Squares apart (horizontally, vertically or diagonally) on
   * a Map Piece: `mapPieceId`, else the front one under the first corner.
   */
  | { type: 'calibrateFromCorners'; a: Point; b: Point; squares: number; mapPieceId?: string }
  /** The Map Piece is `a` by `b` Squares (larger number on the image's longer side); fits its Calibration to its image. */
  | { type: 'calibrateFromMapSize'; a: number; b: number; mapPieceId?: string }
  /** `inverse` makes it an Inverse Area: it covers everything outside its Shapes. */
  | { type: 'addArea'; name: string; shapes: ShapeInput[]; inverse?: boolean }
  | { type: 'renameArea'; areaId: string; name: string }
  | { type: 'removeArea'; areaId: string }
  | { type: 'setAreaInverse'; areaId: string; inverse: boolean }
  | { type: 'addShape'; areaId: string; shape: ShapeInput }
  | { type: 'replaceShape'; areaId: string; shapeId: string; shape: ShapeInput }
  /** `offGrid` keeps the corner where it is put (the DM dragged it with Shift); otherwise it snaps to the Grid. */
  | { type: 'moveShapeCorner'; areaId: string; shapeId: string; cornerIndex: number; to: Point; offGrid?: boolean }
  | { type: 'removeShape'; areaId: string; shapeId: string }
  | { type: 'setRevealed'; areaIds: string[]; revealed: boolean }
  /** Adds a Fog tool stroke to the open Map's Clearings (ADR-0030); one undo step, an Unsent Change until Send. */
  | { type: 'addClearingStroke'; stroke: ClearingStroke }
  /** Fog everything: removes every Clearing on the open Map. Revealed Areas stay revealed. */
  | { type: 'fogEverything' }
  /** Changes the open Map's Fog Edge; numbers are kept in range, and a new style sets its own reach. */
  | { type: 'setFogEdge'; changes: Partial<FogEdge> }
  | { type: 'addEffectMarker'; marker: EffectMarkerInput }
  | { type: 'updateEffectMarker'; markerId: string; changes: EffectMarkerChanges }
  | { type: 'removeEffectMarker'; markerId: string }
  /**
   * Shows players the Effect Marker the DM is dragging, or (null) stops showing it. Committing the drag with
   * add/updateEffectMarker, or any other change to Effect Markers, also stops showing it.
   */
  | { type: 'showInProgressEffectMarker'; inProgress: InProgressEffectMarker | null }
  /**
   * Pings a Token or a point of the open Map (Map pixels, unsnapped): live on both screens, without Send, for
   * `PING_MS`. Never saved and never undone. A new Ping on a Token replaces the one already running on it.
   */
  | { type: 'ping'; target: PingTarget }
  /**
   * Puts the Ruler on the open Map, in place of the one there: live on both screens, without Send. Never saved and
   * never undone. Ignored when `mapId` is no longer the open Map, so a late one never brings a Ruler back. `dragging`:
   * the DM is still dragging it, so only the Table View window is updated; the DM View draws the drag itself.
   */
  | { type: 'setRuler'; mapId: string; ruler: RulerInput; dragging?: true }
  /** Takes the Ruler off the Map. */
  | { type: 'clearRuler' }
  /**
   * Places a Token from a Stat Block (ADR-0010), copying the Stat Block and its Token Image (WebP bytes) into the
   * Project. `at` is snapped to the centre of the Square, or of the 2x2, 3x3 or 4x4 block it covers, unless
   * `offGrid`. It is numbered after the Tokens of that Stat Block already on the Map: Goblin 1, label G1.
   */
  | { type: 'addToken'; statBlock: StatBlock; tokenImage?: Uint8Array; at: Point; offGrid?: boolean }
  /** Moves a Token's centre to `to`, snapped like a placed one unless `offGrid`. */
  | { type: 'moveToken'; tokenId: string; to: Point; offGrid?: boolean }
  /**
   * Moves a Token along a Path (ADR-0026): through `waypoints` from where it is, to the last one. On the Grid each
   * waypoint snaps like a placed Token; an Off-Grid Token's stay where they are. The Token keeps the Path until Send,
   * when players see it travel along it; a later drag, arrow-key step or Revert drops it.
   */
  | { type: 'moveTokenAlongPath'; tokenId: string; waypoints: Point[] }
  /**
   * Move to Map (ADR-0029): moves a Token to another Map, to the centre of that Map's Table View rectangle snapped to its
   * Grid. It keeps its HP, Conditions, Stat Block and Combatant; an Unsent Change on both Maps. The open Map stays open.
   */
  | { type: 'moveTokenToMap'; tokenId: string; mapId: string }
  /**
   * The arrow keys: moves the selected Tokens and Effect Marker `by` whole Squares in one step. A Token or Origin on
   * the Grid stays snapped; an Off-Grid one moves exactly and stays Off-Grid. A run of nudges of the same selection,
   * with no other command between, is one undo step. `run` names the run: the DM View starts a new one whenever the
   * selection changes, so selecting something else and back also ends the run.
   */
  | { type: 'nudge'; tokenIds: string[]; markerId?: string | null; by: SquarePosition; run?: number }
  | { type: 'updateToken'; tokenId: string; changes: TokenChanges }
  | { type: 'removeToken'; tokenId: string }
  /**
   * Moves the Table View rectangle so its top-left corner is near `topLeft` (Map pixels): snapped to whole Squares at Table
   * Scale, exactly there at any other Table Zoom.
   */
  | { type: 'moveTableViewRect'; topLeft: Point }
  | { type: 'rotateTableViewRect'; rotation: Rotation }
  /** Centres the Table View rectangle on where the DM is looking (Map pixels). */
  | { type: 'centreTableViewRect'; centre: Point }
  /**
   * Sets the Table Zoom (1 = Table Scale), keeping the Table View rectangle's centre in place. Clamped to the allowed
   * range; back at Table Scale the Table View rectangle snaps to whole Squares again (ADR 0009).
   */
  | { type: 'zoomTableViewRect'; zoom: number }
  /** Zooms the Table View rectangle so the whole Map shows on the Table Display, centred on the Map (ADR 0009). */
  | { type: 'fitTableViewRectToMap' }
  | { type: 'setDisplay'; diagonalCm?: number; widthPx?: number; heightPx?: number; stripEdge?: StripEdge; stripFlipped?: boolean; stripSize?: StripSize; conditionIconSize?: number }
  | { type: 'setGridOverlay'; screen: GridScreen; visible: boolean }
  /** Sets the Project's Notes folder (#272), an absolute path, or none. Not undoable, like the Table Display settings. */
  | { type: 'setNotesFolder'; path: string | null }
  /**
   * A Spell was placed from the Spell search (ADR-0022): it goes first in the Project's Recent Spells, which keep the
   * ten most recent, each name once. Not an undo step.
   */
  | { type: 'addRecentSpell'; name: string }
  /**
   * The Vault window and the Item windows as the DM has them now (#401), saved with the Project. Not an undo step and not
   * an Unsent Change. Main's own: see {@link MAIN_ONLY_COMMANDS}.
   */
  | { type: 'arrangeWindows'; arrangement: WindowArrangement }
  /** The DM picks the Backdrop colour (`#rrggbb`); undoable. */
  | { type: 'setBackdropColour'; colour: string }
  /** Samples the default Backdrop colour from the Map edge again; undoable. */
  | { type: 'resetBackdropColour' }
  /**
   * A Map Piece image's pixels, decoded by the DM View, so the Session can sample the Backdrop colour. Not a change
   * to the Project: once it has every Map Piece's pixels, a sampled Backdrop colour is sampled again (the same colour
   * unless a Map Piece was added) and a missing one (just imported, or an older Project file) is filled in. Ignored
   * when no Map Piece shows `imageId`.
   */
  | { type: 'provideMapPixels'; imageId: string; pixels: MapPixels }
  /**
   * Starts Combat (ADR-0013) at Round 1 with the given Tokens, or else every Token (ADR-0015), and the given PCs, or
   * else every PC of the Project. The Lair joins when it has lair actions, unless `lair` is false. Monsters use their initiative from `initiatives` (by Token or PC id, as the Start combat screen set them),
   * else roll d20 + initiative bonus, else Dex modifier. Each of `groups` becomes a Group (ADR-0015) that rolls once
   * unless it has an initiative; its Tokens join the Combat even when left out of `tokenIds`. `order` (Token and PC
   * ids, and `LAIR_ORDER_KEY` for the Lair, top to bottom) is the turn order the Start combat screen showed, kept as the DM
   * dragged it (ADR-0016); anyone joining that it leaves out is placed by initiative. Unset: by initiative.
   */
  | { type: 'startCombat'; tokenIds?: string[]; pcIds?: string[]; groups?: GroupSpec[]; initiatives?: Record<string, number | null>; lair?: boolean; order?: string[] }
  /** Ends Combat. HP stays on the Tokens and PCs stay in the Project. */
  | { type: 'endCombat' }
  /** Adds Tokens (rolling for each) or PCs of the Project to the Combat, placed by initiative. */
  | { type: 'addToCombat'; tokenIds?: string[]; pcIds?: string[]; /** Brings back a Lair the DM took out. */ lair?: boolean }
  | { type: 'removeCombatant'; combatantId: string }
  /**
   * Sets a Combatant's initiative (null: a PC's not typed yet) and moves it to its place in the turn order. A Group
   * member's sets its whole Group's, which moves together.
   */
  | { type: 'setInitiative'; combatantId: string; initiative: number | null }
  /**
   * Moves a Combatant to `toIndex` in the turn order (counted with it taken out), as the DM drags it (ADR-0018), keeping
   * its initiative. `groupId` is the Group it lands in: a monster joining one takes its initiative; null takes a member
   * out of its Group; left out, it stays in its own. Refused where it would split a Group.
   */
  | { type: 'moveCombatant'; combatantId: string; toIndex: number; groupId?: string | null }
  /** Moves a whole Group to `toIndex` (counted with its members taken out), as one block, keeping their order and initiative. */
  | { type: 'moveGroup'; groupId: string; toIndex: number }
  | { type: 'nextTurn' }
  | { type: 'previousTurn' }
  /**
   * Joins two or more monster Combatants into a new Group (ADR-0015), taking them out of any Group they were in. The
   * Group rolls once (d20 + the average of their initiative modifiers, rounded up) and its members go together in the
   * turn order, in the order they had. Returns the Group's id.
   */
  | { type: 'groupCombatants'; combatantIds: string[] }
  /** Adds a monster Combatant to a Group: it takes the Group's initiative and goes after its last member. */
  | { type: 'joinGroup'; groupId: string; combatantId: string }
  /** Takes a member out of its Group: it keeps its initiative and goes right after the Group. A Group left with one member ends. */
  | { type: 'leaveGroup'; combatantId: string }
  /** Ends a Group; its members keep their initiative and places. */
  | { type: 'ungroup'; groupId: string }
  /** Names a Group; an empty name goes back to the one made from its Stat Blocks. */
  | { type: 'renameGroup'; groupId: string; name: string }
  /** Damages (negative) or heals (positive) a monster Token; temp HP soaks damage first. */
  | { type: 'changeHp'; tokenId: string; delta: number }
  /** Sets a monster Token's current, max or temp HP. */
  | { type: 'setHp'; tokenId: string; hp: Partial<Hp> }
  /** Hides a monster Combatant's Health Description from players, or shows it again. */
  | { type: 'setHealthHidden'; tokenId: string; hidden: boolean }
  /**
   * Marks a monster Combatant Friendly (an ally of the PCs), or not. In a Group it sets the Group as a whole: its
   * members follow.
   */
  | { type: 'setFriendly'; combatantId: string; friendly: boolean }
  /** Marks a Group Friendly, or not; every member follows, and so does a monster that joins it later. */
  | { type: 'setGroupFriendly'; groupId: string; friendly: boolean }
  /** Adds a PC to the Project, and to the Combat if one is going on, placed by `initiative` when given (last, with none, when not). */
  | { type: 'addPc'; name: string; initiative?: number | null }
  | { type: 'renamePc'; pcId: string; name: string }
  /** Sets a PC's colour (`#rrggbb`) for its Turn Order Strip card; null goes back to the default PC colour. */
  | { type: 'setPcColour'; pcId: string; colour: string | null }
  /**
   * Gives a PC the Character Sheet main just read (#277), replacing the one it had; with no PC, adds one named after the
   * sheet's character, as `addPc` does. Main's own: see {@link MAIN_ONLY_COMMANDS}.
   */
  | { type: 'importCharacterSheet'; pcId: string | null; sheet: CharacterSheet }
  /**
   * Remembers what the DM answered about the spells of the sheet just imported (#488), with no Undo step of its own: undoing the
   * import takes them back too. The Library keeps what was written to it.
   */
  | { type: 'rememberSpellAnswers'; pcId: string; answers: SpellAnswer[] }
  /** Ticks or unticks a spell under "Can prepare" on a PC's Character Sheet as prepared (#440); `spell` is its key. */
  | { type: 'setSpellPrepared'; pcId: string; spell: string; prepared: boolean }
  /** Sets how many Charges of one spell slot level or limited-use feature a PC has spent (#438), 0 to what its Character Sheet gives. */
  | { type: 'setChargesSpent'; pcId: string; of: ChargesFor; spent: number }
  /** Restores the Charges a PC's Character Sheet says come back on that rest (#439), in and out of Combat. */
  | { type: 'restPc'; pcId: string; rest: Rest }
  /** The same for every PC with a Character Sheet, outside Combat only. */
  | { type: 'restAllPcs'; rest: Rest }
  /** Removes a PC from the Project and from the Combat. */
  | { type: 'removePc'; pcId: string }
  /** Ticks (or clears) a monster Combatant's "Reaction used"; cleared at the start of its turn. */
  | { type: 'setReactionUsed'; combatantId: string; used: boolean }
  /** Sets how many legendary actions a monster Combatant has used since its turn, 0 to its legendaryActionsPerRound. */
  | { type: 'setLegendaryActionsUsed'; combatantId: string; used: number }
  /** Ticks (or clears) the Lair's "used this round"; cleared at the start of its turn. */
  | { type: 'setLairUsed'; used: boolean }
  /** Adds a lair action of the place itself to the Project; it joins the Lair of every Combat. */
  | { type: 'addLairAction'; name: string; text: string }
  /**
   * Add to Lair (ADR-0031): copies Lair Actions from the Library, or a Stat Block's lair actions, into the Project's
   * own, headed by `heading` (their name), as one undo step. Adding the same ones twice adds them twice.
   */
  | { type: 'addLairActions'; heading: string; actions: { name: string; text: string }[] }
  | { type: 'updateLairAction'; lairActionId: string; name?: string; text?: string }
  | { type: 'removeLairAction'; lairActionId: string }
  /**
   * Puts a 5e `condition`, a `custom` Condition (ADR-0025) or a free-text `tag` on a Combatant, optionally ending at the start or end of the chosen
   * Combatant's turn `rounds` Rounds on (1: its next turn). Returns the Condition's id.
   */
  | { type: 'addCondition'; combatantId: string; condition?: FiveECondition; custom?: CustomCondition; tag?: string; ends?: TurnDuration }
  | { type: 'removeCondition'; conditionId: string }
  /** Gives a Condition a duration, or (null) takes it off. */
  | { type: 'setConditionDuration'; conditionId: string; ends: TurnDuration | null }
  /**
   * Marks a Combatant Concentrating, optionally naming the `spell` and ending like a Condition. A mark it already has
   * is replaced, which ends it (see `CombatView.concentrationNotices`).
   */
  | { type: 'setConcentration'; combatantId: string; spell?: string; ends?: TurnDuration }
  /** The DM ends a Combatant's Concentrating mark. */
  | { type: 'clearConcentration'; combatantId: string }
  /** Gives a Concentrating mark a duration, or (null) takes it off. */
  | { type: 'setConcentrationDuration'; combatantId: string; ends: TurnDuration | null }
  /** Lost on a Concentration save notice: the mark ends. */
  | { type: 'loseConcentration'; noticeId: string }
  /** Kept on a Concentration save notice, or done with an offer of Effect Markers to remove: the notice goes. */
  | { type: 'dismissConcentrationNotice'; noticeId: string }
  /** Makes the Table View window show the open Map as the DM View has it now (ADR 0006); it becomes the shown Map. */
  | { type: 'send' }
  /** Forgets every Map's last Send so the Table View window is black, as when the DM opens another Project (ADR 0006). */
  | { type: 'blackOutTableViewWindow' }
  /** Discards every Unsent Change so the DM View matches the last Send again; undoable. */
  | { type: 'revert' }
  | { type: 'undo' }
  | { type: 'redo' }

/**
 * A Group to make as Combat starts (ADR-0015): its Tokens, a name (unset: made from their Stat Blocks) and its
 * initiative (unset: rolled once for the Group).
 */
export interface GroupSpec {
  tokenIds: string[]
  name?: string
  initiative?: number
}

export interface CommandResult {
  /** Id of the Area, Shape or Effect Marker the command created, if any. */
  createdId?: string
  /** True when the DM cancelled the file picker (Save as). */
  canceled?: true
}

/** The Map (ADR-0017): its edge, the bounding rectangle of its Map Pieces in Map pixels, and the pieces. */
export interface MapInfo extends Rect {
  /** The Map's id: it changes whenever another Map is opened, Sent or imported. */
  id: string
  /** In drawing order: the last is drawn on top. */
  pieces: MapPieceView[]
}

/**
 * A Map Piece as both screens draw it: its image (see `Session.mapImageBytes`) with the Grid intersection at its
 * Calibration offset put at `origin`, scaled by `scale` and turned `rotation` clockwise about that point.
 */
export interface MapPieceView {
  id: string
  /** The file it was imported from. */
  name: string
  imageId: string
  mime: string
  /** The image's own size in pixels. */
  imageWidth: number
  imageHeight: number
  /** In the image's own pixels. */
  calibration: Calibration
  /** The Grid intersection, in Squares, its Calibration offset is on. */
  col: number
  row: number
  rotation: Rotation
  /** Map pixels. */
  origin: Point
  /** Map pixels per image pixel. */
  scale: number
  /** The rectangle it covers, in Map pixels. */
  bounds: Rect
}

/** What it takes to load a Map Piece's image, and nothing else of it. */
export type MapPieceImage = Pick<MapPieceView, 'imageId' | 'mime'>

export interface EffectMarkerView {
  id: string
  kind: EffectKind
  origin: Point
  sizeFt: number
  widthFt: number
  rotation: number
  /**
   * What it shows in: the colour picked for it, else its Marker Texture's, else its damage type's (`shownColour`). Null:
   * none of these, so it is drawn in the Theme's colour for Effect Markers (ADR-0037).
   */
  colour: string | null
  /** Set when the DM picked `colour` for this marker, so "Use the default colour" can undo that. */
  colourPicked?: true
  label: string
  hiddenFromPlayers: boolean
  /** Set when it ends with a turn in Combat (ADR-0013). */
  expiry?: EffectMarkerExpiry
  /** The wall-clock time in ms (`Date.now()`) it was placed, for it to grow in; unset for one the Project was opened with. */
  placedAt?: number
  /** A new one still being aimed or dragged out: both screens draw the placer instead of its own look (ADR-0008). */
  placer?: true
  /** What picks its Marker Texture: see `EffectMarkerInput.spellId`. */
  spellId?: string
  damageType?: DamageType
  /** Sphere only: radius in Map pixels. */
  radiusPx?: number
  /** Outline in Map pixels (cone, line, cube; a sphere gets a circle via radiusPx). */
  outline: Point[]
}

/** A Token as players see it: only its look and Token Label, never its name or Stat Block. */
export interface PlayerTokenView {
  id: string
  label: string
  /** What it shows in: the colour picked for it, else its Stat Block's. Null: neither, so it is drawn in the Theme's (ADR-0037). */
  colour: string | null
  /** The Token Image to draw (see `Session.tokenImageBytes`), or null for a dark disc. */
  imageId: string | null
  /** Map pixels. */
  centre: Point
  /** Across, in Map pixels: its 5e size in Squares (Tiny is half a Square). */
  diameterPx: number
  /**
   * Its marks: live while it is a Combatant (ADR-0013), else its Wounds as last Sent (#269); unset when it shows none.
   */
  marks?: TokenMarks
  /**
   * The waypoints of the Path its last Send moved it along (ADR-0026), from where the Send before had it to `centre`,
   * so the Table View window can show it travel, or from where the DM drew it if players did not see it there. Later Sends
   * that leave it there keep it, so it can finish; unset when it moved any other way or not at all, and for a Token that
   * was new, or hidden from players in either Send.
   */
  path?: Point[]
  /** Which Path `path` is, set with it: players see each one travelled once. */
  pathId?: string
}

/** The Health Descriptions a Token shows as Wounds (and, at Dead, the cross). Healthy shows nothing. */
export type HealthMark = Exclude<HealthDescription, 'Healthy'>

/** What a Token shows players: whose turn it is (in Combat), and its health unless the DM hid it. */
export interface TokenMarks {
  /** In the turn being taken. */
  active: boolean
  health: HealthMark | null
  /** Set while it is Concentrating: a ring with the word CONCENTRATION, never the spell or its duration. */
  concentrating?: true
  /** Its 5e and Custom Conditions, in the order added, one Condition Icon each (#193); never a Tag. Unset when none. */
  conditions?: TokenConditionMark[]
}

/**
 * A Condition Icon on a Token: a 5e or Custom Condition with its turns left, and `icon`, the id of the uploaded image
 * drawn for it (a Custom Condition's, or one replacing a built-in icon; ADR-0032). Unset: the built-in icon, or for a
 * Custom Condition without an image, its first two letters.
 */
export type TokenConditionMark = PlayerConditionView & { icon?: string }

/** What a monster Token shows the DM, in or out of Combat: the HP ring too, and its health even when hidden from players. */
export interface DmTokenMarks extends TokenMarks {
  hp: Hp
  /** As players see them, on every Combatant's Token: Tags never appear on Tokens. */
  conditions: TokenConditionMark[]
}

/** A Token as the DM View shows it. */
export interface TokenView extends PlayerTokenView {
  name: string
  /** Set when the DM picked `colour` for this Token, so "Use the default colour" can undo that. */
  colourPicked?: true
  size: CreatureSize
  hiddenFromPlayers: boolean
  /** Whether players would see it if Sent now: not hidden from players and not under Fog. Drawn faded when false. */
  visibleToPlayers: boolean
  /** The copy of the Stat Block placed with it, without its Library image path. */
  statBlock: Omit<StatBlock, 'image'>
  /** Its HP, starting at the Stat Block's; kept after Combat ends. */
  hp: Hp
  health: HealthDescription
  /** The DM hid its Health Description from players; kept across Combats. */
  healthHidden: boolean
  /** Its Combatant while it is in the Combat, else null. */
  combatantId: string | null
  marks?: DmTokenMarks
  /** Its unsent Path (ADR-0026), from where its move started to `centre`; unset without one. */
  path?: Point[]
  /**
   * How far it moved in its turn (or its Group's) and the diagonals counted, while it is a Combatant (ADR-0026);
   * unset outside Combat. `ownTurn`: it is that turn now, so a move would count. Never shown to players.
   */
  moved?: Movement & { ownTurn: boolean }
}

/** A Combatant as the DM View's turn order shows it. */
export interface CombatantView {
  id: string
  kind: 'monster' | 'pc' | 'lair'
  /** The Token's name, the PC's, or "Lair". */
  name: string
  initiative: number | null
  /** Monsters only. */
  tokenId: string | null
  /** The Map its Token is on; monsters only. Selecting its row on the DM View opens that Map. */
  mapId: string | null
  /** Its Token's Stat Block, on whichever Map the Token is; monsters only. */
  statBlock: Omit<StatBlock, 'image'> | null
  /** PCs only. */
  pcId: string | null
  /** Its turn is being taken. In a Group's turn only the member taking it; see `GroupView.active` for the rest. */
  active: boolean
  /** A monster on 0 HP; its turns are skipped. */
  dead: boolean
  /** Monsters only. */
  hp: Hp | null
  health: HealthDescription | null
  healthHidden: boolean
  /** A monster the DM marked Friendly, or one in a Friendly Group; false for PCs and the Lair. */
  friendly: boolean
  /** Whether it has used its reaction; every monster and PC has one, the Lair none (null). */
  reactionUsed: boolean | null
  /** Legendary actions used since its turn; null unless it is a monster whose Stat Block has legendary actions. */
  legendary: { used: number; perRound: number } | null
  /** The Lair only. */
  lair: LairView | null
  /** Its Conditions, in the order added. */
  conditions: ConditionView[]
  /** Its Concentrating mark, else null. */
  concentrating: ConcentrationView | null
  /** The Group it is in (see `CombatView.groups`), else null. Monsters only. */
  groupId: string | null
  /** Its Token was placed during Combat and joined by itself; the DM has not changed it since (ADR-0015). */
  isNew: boolean
}

/** A Group (ADR-0015) as the DM View shows it: a header row above its members' rows. */
export interface GroupView {
  id: string
  /** The DM's name for it, else `defaultName`. Players see it. */
  name: string
  /** Made from its members' Stat Blocks: "Goblins", "Goblins & Wolves". */
  defaultName: string
  /** Shared by every member. */
  initiative: number
  /** Its members' Combatant ids, in turn order; they stand together in `CombatView.combatants`. */
  memberIds: string[]
  /** Its turn is going on: one of its members is the active Combatant. */
  active: boolean
  /** Marked Friendly as a whole: every member is. */
  friendly: boolean
}

/** The Lair Combatant's list and its one "used this round" tick (ADR-0013). */
export interface LairView {
  used: boolean
  /** Per Stat Block in the Combat with lair actions, in turn order and headed by its name, then the Project's own (name null). */
  groups: { name: string | null; /** A Token of that Stat Block; null for the Project's own. */ tokenId: string | null; actions: StatBlockFeature[] }[]
}

/** A lair action of the Project itself: typed by the DM for the place, or added from Lair Actions (ADR-0031). */
export interface LairActionView {
  id: string
  name: string
  text: string
  /** The name of the Lair Actions or Stat Block it was added from; unset when typed. */
  heading?: string
}

/** When a Condition or Effect Marker ends: at the start or end of a Combatant's turn, `rounds` Rounds on (1: its next turn). */
export interface TurnDuration {
  combatantId: string
  at: TurnEdge
  rounds: number
}

export interface ConditionView {
  id: string
  kind: '5e' | 'custom' | 'tag'
  /** The 5e condition id, the Custom Condition's name, or the tag text. */
  name: string
  /** "Poisoned", the Custom Condition's name, or the tag text. */
  label: string
  /** A Custom Condition's description (the Project's copy), for the chip's tooltip. */
  description?: string
  /** At the start or end of that Combatant's turn in that Round; null without a duration. */
  ends: { combatantId: string; combatantName: string; at: TurnEdge; round: number } | null
  /** How many more times its ending turn edge comes round, counting the one that ends it: "Petrified (5)". Null without a duration, or once the Combatant it ends with has left Combat. */
  turnsLeft: number | null
}

/** A Combatant's Concentrating mark as the DM sees it: "Concentrating: Hold Person (3)". */
export interface ConcentrationView {
  /** The spell the DM named, else null. */
  spell: string | null
  /** As a Condition's. */
  ends: ConditionView['ends']
  turnsLeft: number | null
}

/**
 * A notice about Concentrating in the Combat Tracker (DM only): a Concentration save to make after damage, with Kept
 * and Lost, or, once a mark ended, the Effect Markers that Combatant cast, each offered for removal.
 */
export type ConcentrationNoticeView =
  | { id: string; kind: 'save'; combatantName: string; dc: number }
  | { id: string; kind: 'markers'; combatantName: string; spell: string | null; markers: { id: string; label: string }[] }

export interface CombatView {
  round: number
  /** In turn order. */
  combatants: CombatantView[]
  /** The Groups, in the order made. */
  groups: GroupView[]
  /** The Conditions and Effect Markers that ran out on the last Next turn, for the tracker's notice. */
  ended: EndedView[]
  /** Concentration saves to make and Effect Markers offered for removal, oldest first. */
  concentrationNotices: ConcentrationNoticeView[]
}

/**
 * A Condition or Concentrating mark (on the Combatant named) or Effect Marker (not an instantaneous one) whose
 * duration ran out. A mark's label is "Concentrating" or "Concentrating: Hold Person".
 */
export type EndedView = { kind: 'condition' | 'concentration'; label: string; combatantName: string } | { kind: 'effectMarker'; label: string }

/** A player character: a name, an optional colour and an optional Character Sheet, kept in the Project between Combats. */
export interface PcView {
  id: string
  name: string
  /** The colour the DM picked for it (`#rrggbb`); null: the default PC colour. */
  colour: string | null
  inCombat: boolean
  /** Its imported Character Sheet (#277), for the DM only; null when it has none. */
  sheet: CharacterSheet | null
  /** What the DM tracks on that sheet (#413), for the DM only; unset when that is nothing. */
  tracking?: SheetTracking
}

/**
 * A position on the Grid in Squares from the Grid origin, fractional between intersections; or a step of so many
 * Squares, as the arrow keys make.
 */
export interface SquarePosition {
  col: number
  row: number
}

export interface TableViewRectView {
  /** Rotation of the Map on the glass. */
  rotation: Rotation
  /** Unrotated rectangle of the Map shown, in Map pixels. */
  mapRect: Rect
  /** Position of the rectangle's top-left corner on the Grid, in Squares: whole Squares at Table Scale. */
  square: { col: number; row: number }
  /** Table Zoom: 1 is Table Scale, ½ shows twice as many Squares each way (ADR 0009). */
  zoom: number
  /** Its size in Squares (along Map axes). */
  squaresAcross: number
  squaresDown: number
}

export interface DisplaySettings {
  diagonalCm: number
  widthPx: number
  heightPx: number
  /** The physical edge of the Table Display the Turn Order Strip sits on; unset means a short edge (`stripEdgeOf`). */
  stripEdge?: StripEdge
  /** The Turn Order Strip's text turned 180° to read for the far side of the table (ADR-0014); unset means not. */
  stripFlipped?: boolean
  /** How many times bigger the Turn Order Strip is drawn, on top of Table Scale; unset means 1. */
  stripSize?: StripSize
  /** The least a Condition Icon's diameter is on a Token, as a share of a Square (#206); unset means 0.40. */
  conditionIconSize?: number
}

export type { StripSize }

/** A physical edge of the Table Display, as its panel pixels run (top is the row at y = 0). */
export type StripEdge = 'top' | 'bottom' | 'left' | 'right'

/** One Combatant on the Turn Order Strip: what players may see of it, never its initiative (ADR-0013). */
export interface StripCombatantView {
  id: string
  kind: 'monster' | 'pc' | 'lair'
  /** A monster's Token Label, a PC's name, or "Lair". */
  name: string
  /** A monster's Health Description; null for PCs, the Lair, and a monster whose Health Description is hidden. */
  health: HealthDescription | null
  /** In the turn being taken. */
  active: boolean
  /** A Dead monster, greyed until the DM removes it; false while its Health Description is hidden. */
  dead: boolean
  /**
   * The 5e conditions and the Custom Conditions players see (ADR-0025), with their Condition Icon, name and turns left:
   * written out on the card taking its turn, and when waiting one written and more as icons, or only icons on a turned
   * card (ADR-0039); never free-text tags.
   */
  conditions: StripConditionView[]
  /** Set while it is Concentrating: a symbol only, never the spell or its duration. */
  concentrating?: true
  /** The Group (ADR-0015) it is in, one of `TurnOrderStripView.groups`; null outside any. */
  groupId: string | null
  /** A Friendly monster (ADR-0039): its card is the friendly side colour. False for PCs and the Lair. */
  friendly: boolean
  /** A PC's colour (`#rrggbb`), its own or the default PC colour; unset for monsters and the Lair. */
  colour?: string
}

/**
 * A Condition on a Turn Order Strip card, "☠ Poisoned · 2" (ADR-0032): what its Condition Icon needs, as on Tokens, and
 * its turns left. When and on whose turn it ends stay on the DM View.
 */
export type StripConditionView = TokenConditionMark

/** A Group on the Turn Order Strip, drawn as one card (ADR-0015). */
export interface StripGroupView {
  id: string
  /** The DM's name for it, else the default name made from the members players have seen. */
  name: string
  /** Marked Friendly as a whole (ADR-0027). */
  friendly: boolean
}

/** The Turn Order Strip (ADR-0013): live, while Combat is going on. */
export interface TurnOrderStripView {
  round: number
  edge: StripEdge
  /** Its text faces the far side of the table, so the order also runs from the other end. */
  flipped: boolean
  /** How many times bigger it is drawn, on top of Table Scale. */
  size: StripSize
  /** In turn order, only those players have seen (ADR-0015): PCs, the Lair, and monsters once their Token was Sent where players could see it. */
  combatants: StripCombatantView[]
  /** The Groups with at least one Combatant in `combatants`, in the order made. */
  groups: StripGroupView[]
}

/** What a Ping draws the eye to: a Token, or a point of the Map in Map pixels. */
export type PingTarget = { tokenId: string } | { point: Point }

/** A running Ping. `startedAt` is a wall-clock time in ms (`Date.now()`); the renderers animate from it. */
export interface PingView {
  id: string
  target: PingTarget
  startedAt: number
}

/** An end of the Ruler in Map pixels: at a half-Square point (a Square's centre, corner or edge midpoint), or with `offGrid` left where the DM put it. */
export type RulerPoint = Point & { offGrid?: true }

/** The Ruler as the DM drags it, from `a` to `b`. */
export interface RulerInput {
  a: RulerPoint
  b: RulerPoint
}

/** The Ruler as a screen shows it: its ends snapped to that screen's Squares, and the distance between them. */
export interface RulerView extends RulerInput {
  feet: number
}

export interface TableViewWindowModel {
  map: MapInfo | null
  /** The Handouts as last Sent (#319), drawn over everything, Fog too. */
  handouts: HandoutView[]
  calibration: Calibration
  tableViewRect: TableViewRectView
  display: DisplaySettings & {
    /** Display pixels per Square at Table Scale (one Square per inch). */
    squarePx: number
    /** Display pixels per Map pixel at Table Scale; the Table Zoom multiplies it. */
    scale: number
  }
  /**
   * Every Area, with whether Fog covers it. Anything outside a revealed Area is Fogged too. An Inverse Area covers
   * the Map outside its polygons rather than inside them.
   */
  areas: { id: string; fogged: boolean; inverse: boolean; polygons: Point[][] }[]
  /** The Clearings as last Sent, as strokes to replay in order (ADR-0030); clear on top of whatever the Areas leave. */
  clearings: ClearingStroke[]
  fogEdge: FogEdge
  /** Tokens players may see: Sent, not hidden from players, and with some part over a revealed Area or a Clearing (ADR-0016, ADR-0030). */
  tokens: PlayerTokenView[]
  /**
   * Tokens that end under Fog but are clear of it somewhere along their `path` (ADR-0026, #245): drawn, under the Fog,
   * only while they travel it. Players do not see them otherwise, so they count for nothing else.
   */
  passingTokens: PlayerTokenView[]
  effectMarkers: EffectMarkerView[]
  /** The Marker Textures the DM chose for the Effect Markers (#286, #451); live, like them. */
  markerTextures: ChosenMarkerTextures
  gridOverlay: boolean
  /** The Backdrop colour (`#rrggbb`) shown past the Map edge where a revealed Inverse Area reaches; null until sampled. */
  backdropColour: string | null
  /** The Turn Order Strip while Combat is going on, else null. Live, without Send (ADR-0013). */
  combat: TurnOrderStripView | null
  /**
   * The 5e and Custom Conditions (ADR-0025) on each Combatant, by Combatant id, with their turns left, for the Turn
   * Order Strip (live, ADR-0013). Only PCs and Combatants whose Token players see; free-text tags never. Empty outside
   * Combat.
   */
  combatConditions: Record<string, PlayerConditionView[]>
  /** The running Pings players could see: on a Token in `tokens`, or a point inside a revealed Area or a Clearing. */
  pings: PingView[]
  /** The Ruler, over Fog too; null while players see another Map than the open one. */
  ruler: RulerView | null
}

/** A 5e or Custom Condition players see, with its turns left as the DM sees it (null without a duration). */
export type PlayerConditionView = PlayerCondition & { turnsLeft: number | null }

export interface AreaView {
  id: string
  name: string
  revealed: boolean
  /** An Inverse Area covers the Map outside its Shapes rather than inside them. */
  inverse: boolean
  shapes: { id: string; kind: ShapeInput['kind']; points: Point[] }[]
}

/** One Map of the Project, as its tab on the DM View shows it. */
export interface MapTabView {
  id: string
  name: string
  /** How many Tokens and Areas are on it, and how many of those Tokens are in Combat, for the question before deleting it. */
  tokenCount: number
  areaCount: number
  inCombatCount: number
}

/** A Note, image or Story Board (#531) pinned at a point of a Map (#317), in Map coordinates; only the DM sees it. */
export interface NotePin {
  id: string
  /** The Note's path in the Notes folder; in `.trash` once deleted. */
  path: string
  x: number
  y: number
  /** Set while the DM shows it to players (#319): its Handout's width and middle in Map pixels, starting at the pin (#324); `stats`: Show HP and AC (#327). Never on a Story Board's. */
  handout?: { width: number; x: number; y: number; stats?: true }
}

export interface DmViewModel {
  projectName: string
  /** The Project's Notes folder (#272), an absolute path, or null when none is picked. */
  notesFolder: string | null
  /** The Project's Maps in order; empty before the first Map is imported. */
  maps: MapTabView[]
  /** The Map the DM View shows and edits (`map`), or null before the first Map is imported. */
  openMapId: string | null
  /** The Map players see: the one last Sent, or null while the Table View window is black. It may have been deleted since. */
  shownMapId: string | null
  /** The open Map. */
  map: MapInfo | null
  calibration: Calibration
  areas: AreaView[]
  /** The open Map's Clearings as strokes to replay in order (ADR-0030). */
  clearings: ClearingStroke[]
  fogEdge: FogEdge
  tokens: TokenView[]
  /** The open Map's Note Pins (#317). */
  notePins: NotePin[]
  effectMarkers: EffectMarkerView[]
  /** The running Pings on the open Map, each with whether players see it too (else it is drawn grey). */
  pings: (PingView & { seenByPlayers: boolean })[]
  /** The Ruler on the open Map, or null. */
  ruler: RulerView | null
  tableViewRect: TableViewRectView
  tableZoom: {
    /** The Table Zoom players see now, or null before the first Send. */
    sent: number | null
    /** The smallest Table Zoom allowed: ⅛×, or less if Fit Map needs it. */
    min: number
    /** The Table Zoom that shows the whole Map at the current rotation, or null without a Map. */
    fit: number | null
  }
  display: DisplaySettings
  gridOverlay: { dm: boolean; player: boolean }
  /** The Backdrop colour (`#rrggbb`, null until sampled) and whether the DM picked it rather than it being sampled. */
  backdrop: { colour: string | null; custom: boolean }
  /** The Combat going on, or null (ADR-0013). */
  combat: CombatView | null
  pcs: PcView[]
  /** The Project's own lair actions, which join the Lair of every Combat. */
  lairActions: LairActionView[]
  /** The names of the Spells most recently placed from the Spell search in this Project, most recent first (ADR-0022). */
  recentSpells: string[]
  /** The Vault window and the Item windows as last saved (#401): the DM View takes them from here when it opens the Project. */
  windowArrangement: WindowArrangement
  /** The uploaded Condition Icons drawn in place of built-in ones now, the Library's or the Project's (ADR-0032). */
  fiveEIcons: Partial<Record<FiveECondition, string>>
  /** The Marker Textures the DM chose, the Library's or the Project's (#286, #451); without one the default is drawn. */
  markerTextures: ChosenMarkerTextures
  /** The Map Piece images the Session has no pixels for yet; the DM View then provides them (provideMapPixels). */
  mapPixelsNeeded: string[]
  canUndo: boolean
  canRedo: boolean
  unsent: UnsentChanges
}

/** What the DM View shows of the open Map that players cannot see yet, compared with that Map's last Send. */
export interface UnsentChanges {
  /** How many Unsent Changes there are; what the Send button reads. */
  count: number
  /** True when the open Map has never been Sent (or the Table View window was blacked out since). Counts as one change. */
  nothingSent: boolean
  /** True when the open Map was Sent before but players now see another Map, so Send switches them. Counts as one change. */
  otherMapShown: boolean
  /** Areas whose Shapes, Inverse flag or Reveal State differ from the last Send, or that are new. Area names never reach players, so renames do not count. */
  areaIds: string[]
  /** Areas deleted since the last Send; counted but not listed, since they are gone from On this Map. */
  removed: number
  /** Tokens that are new, or that players would see change (moved, relabelled, recoloured, hidden or shown). */
  tokenIds: string[]
  /** Tokens deleted since the last Send. */
  removedTokens: number
  /** The Clearings (ADR-0030): any stroke added, or Fog everything; one change. */
  clearings: boolean
  fogEdge: boolean
  /** The Grid, or a Map Piece's Calibration. */
  calibration: boolean
  /** Map Pieces added, moved, turned, reordered or removed: one change. */
  mapPieces: boolean
  /** Position, rotation or Table Zoom; one change, since rotating and zooming re-centre the Table View rectangle. */
  tableViewRect: boolean
  gridOverlay: boolean
  backdrop: boolean
  /** Handouts shown, hidden, resized, moved or their Note changed (#319): one change. */
  handouts: boolean
}
