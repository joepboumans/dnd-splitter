// Areas and Fog (ADR-0002, ADR-0030, ADR-0034): Session hands these Commands here, with its context.
import { validStroke } from '../clearings'
import { changedFogEdge, DEFAULT_FOG_EDGE } from '../fogEdge'
import { finitePoint } from '../geometry'
import { snapToGrid } from '../grid'
import type { Command, CommandResult, Point, ShapeInput } from '../types'
import type { Area, SessionContext, Shape } from './state'

export type AreaCommand = Extract<
  Command,
  {
    type:
      | 'addArea'
      | 'renameArea'
      | 'removeArea'
      | 'setAreaInverse'
      | 'addShape'
      | 'replaceShape'
      | 'moveShapeCorner'
      | 'removeShape'
      | 'addClearingStroke'
      | 'fogEverything'
      | 'setFogEdge'
  }
>

/** Applies an Area or Fog Command on the open Map: Areas and their Shapes, Clearings and the Fog Edge. */
export function applyAreas(ctx: SessionContext, command: AreaCommand): CommandResult {
  switch (command.type) {
    case 'addArea': {
      const area: Area = { id: ctx.newId('area'), name: command.name, shapes: command.shapes.map((s) => makeShape(ctx, s)) }
      if (command.inverse) area.inverse = true
      ctx.openMap().areas.push(area)
      return { createdId: area.id }
    }
    case 'renameArea':
      areaById(ctx, command.areaId).name = command.name
      return {}
    case 'removeArea':
      areaById(ctx, command.areaId)
      // Its Reveal State stays put, so undoing the delete restores what players had seen.
      ctx.openMap().areas = ctx.openMap().areas.filter((a) => a.id !== command.areaId)
      return {}
    case 'setAreaInverse': {
      const area = areaById(ctx, command.areaId)
      if (command.inverse) area.inverse = true
      else delete area.inverse
      return {}
    }
    case 'addShape': {
      const shape = makeShape(ctx, command.shape)
      areaById(ctx, command.areaId).shapes.push(shape)
      return { createdId: shape.id }
    }
    case 'replaceShape': {
      const area = areaById(ctx, command.areaId)
      const index = shapeIndex(area, command.shapeId)
      area.shapes[index] = { ...makeShape(ctx, command.shape), id: command.shapeId }
      return {}
    }
    case 'moveShapeCorner': {
      const area = areaById(ctx, command.areaId)
      const shape = area.shapes[shapeIndex(area, command.shapeId)]
      if (!(command.cornerIndex >= 0 && command.cornerIndex < shape.points.length)) throw new Error('No such corner')
      shape.points[command.cornerIndex] = command.offGrid ? finitePoint(command.to) : snapToMapGrid(ctx, command.to)
      // A rectangle with a moved corner is no longer a rectangle.
      shape.kind = 'polygon'
      return {}
    }
    case 'removeShape': {
      const area = areaById(ctx, command.areaId)
      area.shapes.splice(shapeIndex(area, command.shapeId), 1)
      return {}
    }
    case 'addClearingStroke':
      ctx.openMap().clearings = [...(ctx.openMap().clearings ?? []), validStroke(command.stroke)]
      return {}
    case 'fogEverything':
      if (!ctx.openMap().clearings?.length) throw new Error('This Map has no Clearings to fog')
      delete ctx.openMap().clearings
      return {}
    case 'setFogEdge':
      ctx.openMap().fogEdge = changedFogEdge((ctx.openMap().fogEdge ?? DEFAULT_FOG_EDGE), command.changes)
      return {}
  }
}

export function areaById(ctx: SessionContext, id: string): Area {
  const area = ctx.openMap().areas.find((a) => a.id === id)
  if (!area) throw new Error(`No Area with id ${id}`)
  return area
}

function shapeIndex(area: Area, shapeId: string): number {
  const index = area.shapes.findIndex((s) => s.id === shapeId)
  if (index < 0) throw new Error(`No Shape with id ${shapeId} in Area ${area.name}`)
  return index
}

function makeShape(ctx: SessionContext, input: ShapeInput): Shape {
  const id = ctx.newId('shape')
  if (input.kind === 'rectangle') {
    const a = snapToMapGrid(ctx, input.from)
    const b = snapToMapGrid(ctx, input.to)
    const [x0, x1] = [Math.min(a.x, b.x), Math.max(a.x, b.x)]
    const [y0, y1] = [Math.min(a.y, b.y), Math.max(a.y, b.y)]
    return { id, kind: 'rectangle', points: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }] }
  }
  return { id, kind: 'polygon', points: input.points.map((p) => (p.offGrid ? finitePoint(p) : snapToMapGrid(ctx, p))) }
}

/** Nearest Grid intersection, in Map pixels. */
function snapToMapGrid(ctx: SessionContext, p: Point): Point {
  return snapToGrid(p, ctx.openMap().calibration)
}
