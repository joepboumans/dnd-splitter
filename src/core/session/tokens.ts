// Tokens (ADR-0010, ADR-0034): Session hands these Commands here, with its context.
import { isHexColour } from '../colour'
import { contentId } from '../contentId'
import { finitePoint } from '../geometry'
import { snapToHalfSquare, type SquarePosition } from '../grid'
import { readImageInfo } from '../imageInfo'
import type { StatBlock } from '../library'
import { addMove, takingTurn } from '../movement'
import { isOnGrid, snapTokenCentre, tokenLabel, tokenSquares } from '../tokens'
import type { Calibration, Command, CommandResult, PlayerTokenView, Point, TokenChanges } from '../types'
import { addToCombat, combatantOfToken, dropCombatantsWithoutTokens, requireCombat } from './combat'
import { markerById } from './markers'
import { type ProjectStatBlock, type SessionContext, statBlockOf, type Token } from './state'

export type TokenCommand = Extract<
  Command,
  {
    type:
      | 'addToken'
      | 'moveToken'
      | 'moveTokenAlongPath'
      | 'nudge'
      | 'updateToken'
      | 'removeToken'
  }
>

/** Applies a Token Command on the open Map: placing, moving, nudging, changing or removing Tokens. */
export function applyTokens(ctx: SessionContext, command: TokenCommand): CommandResult {
  switch (command.type) {
    case 'addToken': {
      const tokenId = placeToken(ctx, command.statBlock, command.tokenImage, command.at, command.offGrid)
      // During Combat it joins at once (ADR-0015), marked new until the DM changes it.
      const combat = ctx.prep().combat
      if (combat) {
        addToCombat(ctx, combat, [tokenId], [])
        const joined = combat.combatants.find((c) => c.kind === 'monster' && c.tokenId === tokenId)
        if (joined?.kind === 'monster') joined.isNew = true
      }
      return { createdId: tokenId }
    }
    case 'moveToken': {
      const token = tokenById(ctx, command.tokenId)
      const from = token.centre
      token.centre = command.offGrid ? finitePoint(command.to) : snapTokenCentre(command.to, token.size, ctx.openMap().calibration)
      delete token.path
      // A drag counts as the shortest Square route from where it started (ADR-0026).
      countMove(ctx, token, [from, token.centre])
      return {}
    }
    case 'moveTokenAlongPath':
      moveAlongPath(ctx, tokenById(ctx, command.tokenId), command.waypoints)
      return {}
    case 'nudge':
      nudge(ctx, command.tokenIds, command.markerId ?? null, command.by)
      return {}
    case 'updateToken':
      applyTokenChanges(tokenById(ctx, command.tokenId), command.changes)
      return {}
    case 'removeToken':
      tokenById(ctx, command.tokenId)
      ctx.openMap().tokens = ctx.openMap().tokens.filter((t) => t.id !== command.tokenId)
      dropCombatantsWithoutTokens(ctx)
      delete ctx.openMap().tokenHp[command.tokenId]
      return {}
  }
}

/** A Token on the open Map, which Map-level commands act on. */
export function tokenById(ctx: SessionContext, id: string): Token {
  const token = ctx.openMap().tokens.find((t) => t.id === id)
  if (!token) throw new Error(`No Token with id ${id}`)
  return token
}

/** Places a Token, copying its Stat Block and Token Image into the Project; returns its id. */
function placeToken(ctx: SessionContext, statBlock: StatBlock, image: Uint8Array | undefined, at: Point, offGrid?: boolean): string {
  if (!statBlock?.id || !statBlock.name || tokenSquares(statBlock.size) === undefined) throw new Error('Pick a Stat Block to place')
  const centre = offGrid ? finitePoint(at) : snapTokenCentre(at, statBlock.size, ctx.openMap().calibration)
  let imageId: string | undefined
  if (image) {
    if (readImageInfo(image).mime !== 'image/webp') throw new Error('A Token Image must be WebP')
    imageId = contentId('token-image', image)
    if (!ctx.tokenImages.has(imageId)) ctx.tokenImages.set(imageId, new Uint8Array(image))
  }
  const { image: _libraryPath, ...copy } = statBlock
  const statBlockCopyId = keepStatBlockCopy(ctx, copy)
  // Numbered across the Project, as the Combat Tracker lists every Map's Tokens together (ADR-0029).
  const number = 1 + Math.max(0, ...ctx.prep().maps.flatMap((m) => m.tokens).filter((t) => t.statBlockId === statBlock.id).map((t) => t.number))
  const token: Token = {
    id: ctx.newId('token'),
    statBlockId: statBlock.id,
    statBlockCopyId,
    number,
    name: `${statBlock.name} ${number}`,
    label: tokenLabel(statBlock.name, number),
    size: statBlock.size,
    centre,
    ...(imageId ? { imageId } : {}),
    hiddenFromPlayers: false,
  }
  ctx.openMap().tokens.push(token)
  return token.id
}

/** Stores a Stat Block copy under its content hash, sharing an identical copy already stored; returns its id. */
function keepStatBlockCopy(ctx: SessionContext, copy: ProjectStatBlock): string {
  const json = JSON.stringify(copy)
  const base = contentId('stat-block', new TextEncoder().encode(json))
  for (let n = 1; ; n++) {
    const id = n === 1 ? base : `${base}-${n}`
    const kept = ctx.statBlocks.get(id)
    if (!kept) ctx.statBlocks.set(id, structuredClone(copy))
    if (!kept || JSON.stringify(kept) === json) return id
  }
}

/**
 * Moves a Token through `waypoints` and keeps the Path (ADR-0026). A Token on the Grid stays on it, each waypoint
 * snapped as a placed Token; an Off-Grid one's waypoints stay as given.
 */
function moveAlongPath(ctx: SessionContext, token: Token, waypoints: Point[]) {
  const c = ctx.openMap().calibration
  const onGrid = isOnGrid(token.centre, token.size, c)
  const path = [token.centre]
  for (const p of waypoints) {
    const at = onGrid ? snapTokenCentre(p, token.size, c) : finitePoint(p)
    if (!samePoint(at, path[path.length - 1])) path.push(at)
  }
  if (path.length < 2) throw new Error('A Path needs a waypoint away from the Token')
  token.centre = path[path.length - 1]
  token.path = { id: ctx.newId('path'), points: path }
  countMove(ctx, token, path)
}

/**
 * Adds a move through `points` to the movement this turn of the Token's monster Combatant (ADR-0026), if it is that
 * Combatant's turn or its Group's: measured on the Grid, carrying the diagonal parity on, unless a point is Off-Grid.
 */
function countMove(ctx: SessionContext, token: Token, points: Point[]) {
  const c = combatantOfToken(ctx, token.id)
  if (!c || !takingTurn(requireCombat(ctx), c)) return
  const cal = ctx.openMap().calibration
  c.moved = addMove(c.moved, points, cal, points.some((p) => !isOnGrid(p, token.size, cal)))
}

/** Moves Tokens and an Effect Marker whole Squares, keeping what is on the Grid snapped and what is Off-Grid exact. */
function nudge(ctx: SessionContext, tokenIds: string[], markerId: string | null, by: SquarePosition) {
  const c = ctx.openMap().calibration
  const step = { x: by.col * c.pixelsPerSquare, y: by.row * c.pixelsPerSquare }
  for (const id of tokenIds) {
    const token = tokenById(ctx, id)
    const from = token.centre
    token.centre = movedKeepingSnap(token.centre, step, (p) => snapTokenCentre(p, token.size, c))
    delete token.path
    countMove(ctx, token, [from, token.centre])
  }
  if (markerId) {
    const marker = markerById(ctx, markerId)
    marker.origin = movedKeepingSnap(marker.origin, step, (p) => snapToHalfSquare(p, c))
  }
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
  if (changes.colour === null) delete token.colour
  else if (changes.colour !== undefined) {
    if (!isHexColour(changes.colour)) throw new Error('Token colour must look like #rrggbb')
    token.colour = changes.colour.toLowerCase()
  }
  if (changes.hiddenFromPlayers !== undefined) token.hiddenFromPlayers = changes.hiddenFromPlayers
}

/** A point moved by `step`: snapped again if it was on a snap point (`snap` leaves it where it is), else exactly. */
function movedKeepingSnap(from: Point, step: Point, snap: (p: Point) => Point): Point {
  const to = { x: from.x + step.x, y: from.y + step.y }
  return samePoint(snap(from), from) ? snap(to) : to
}

/** Whether two Map points are the same, allowing for rounding. */
function samePoint(a: Point, b: Point): boolean {
  return Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6
}

/** The colour a Token shows in (ADR-0037): the one picked for it, else its Stat Block's; null without either, for the Theme's. */
export const tokenColour = (ctx: SessionContext, t: Token): string | null => t.colour ?? statBlockOf(ctx, t).colour ?? null

/** A Token's look as players see it, without marks. */
export function playerTokenView(ctx: SessionContext, t: Token, calibration: Calibration): Omit<PlayerTokenView, 'marks'> {
  return {
    id: t.id,
    label: t.label,
    colour: tokenColour(ctx, t),
    imageId: t.imageId ?? null,
    centre: { ...t.centre },
    diameterPx: tokenSquares(t.size) * calibration.pixelsPerSquare,
  }
}

/** A Sent Token as players see it, with the Path that Send moved it along (ADR-0026). */
export function sentTokenView(ctx: SessionContext, t: Token, calibration: Calibration): Omit<PlayerTokenView, 'marks'> {
  return { ...playerTokenView(ctx, t, calibration), ...(t.path ? { path: t.path.points.map((p) => ({ ...p })), pathId: t.path.id } : {}) }
}
