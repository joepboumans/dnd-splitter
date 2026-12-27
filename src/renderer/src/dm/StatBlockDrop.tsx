import { useEffect, useRef, useState } from 'react'
import type { StatBlock } from '../../../core/library'
import { snapTokenCentre, tokenSquares } from '../../../core/tokens'
import type { Calibration, Point } from '../../../core/types'
import type { MapView } from './MapView'

/**
 * While the DM drags a Stat Block's row from the Vault (#396): lets it be dropped on the Map, and shows there the circle
 * its Token would cover, snapped to the Grid or, with Shift, Off-Grid. Mounted in the Map's host.
 */
export function StatBlockDrop({ view, statBlock, calibration, onDrop }: { view: MapView; statBlock: StatBlock; calibration: Calibration; onDrop: (at: Point, offGrid: boolean) => void }) {
  const layer = useRef<HTMLDivElement>(null)
  const [landing, setLanding] = useState<Point | null>(null)
  const latest = useRef(onDrop)
  latest.current = onDrop
  useEffect(() => {
    const host = layer.current!.parentElement!
    const onMap = (e: DragEvent): Point => {
      const r = host.getBoundingClientRect()
      return view.toMap({ x: e.clientX - r.left, y: e.clientY - r.top })
    }
    const over = (e: DragEvent) => {
      e.preventDefault()
      e.dataTransfer!.dropEffect = 'copy'
      setLanding(e.shiftKey ? onMap(e) : snapTokenCentre(onMap(e), statBlock.size, calibration))
    }
    const leave = (e: DragEvent) => !host.contains(e.relatedTarget as Node | null) && setLanding(null)
    const drop = (e: DragEvent) => {
      e.preventDefault()
      latest.current(onMap(e), e.shiftKey)
    }
    host.addEventListener('dragover', over)
    host.addEventListener('dragleave', leave)
    host.addEventListener('drop', drop)
    return () => {
      host.removeEventListener('dragover', over)
      host.removeEventListener('dragleave', leave)
      host.removeEventListener('drop', drop)
    }
  }, [view, statBlock, calibration])
  const at = landing && view.toScreen(landing)
  const across = tokenSquares(statBlock.size) * calibration.pixelsPerSquare * view.zoom
  return <div ref={layer}>{at && <div className="token-landing" style={{ left: at.x, top: at.y, width: across, height: across }} aria-hidden />}</div>
}
