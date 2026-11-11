import type { AreaView, Point } from '../../../core/types'
import { pointInPolygon } from '../../../core/geometry'

/** Whether an Area covers a point: inside a Shape, or for an Inverse Area, on the Map outside every Shape. */
export function areaCovers(area: AreaView, p: Point, map: { width: number; height: number }): boolean {
  const inShape = area.shapes.some((s) => pointInPolygon(p, s.points))
  if (!area.inverse) return inShape
  return !inShape && p.x >= 0 && p.y >= 0 && p.x <= map.width && p.y <= map.height
}

/**
 * The Area under a point. A normal Area always wins over an Inverse Area, so the rooms inside "everything outside"
 * stay easy to hit. Within each kind, selected Areas win so they stay easy to toggle, then the topmost.
 */
export function areaAt(areas: AreaView[], p: Point, selectedIds: string[], map: { width: number; height: number }): string | null {
  const hits = [...areas].reverse().filter((a) => areaCovers(a, p, map))
  for (const inverse of [false, true]) {
    const ofKind = hits.filter((a) => a.inverse === inverse)
    const hit = ofKind.find((a) => selectedIds.includes(a.id)) ?? ofKind[0]
    if (hit) return hit.id
  }
  return null
}
