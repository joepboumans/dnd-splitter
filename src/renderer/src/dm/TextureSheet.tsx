import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import { damageColour, type DamageType } from '../../../core/areaEffects'
import { defaultTexture, isBuiltIn, MAX_FRAMES, uploadFromDraft, type BuiltInMarkerTexture, type MarkerTexture, type MarkerTextureUpload, type SheetDraft } from '../../../core/markerTexture'
import { api } from '../api'
import { liveState, liveStrip } from '../render/liveTextures'
import { cutFrames, frameNow, uploadedFrames } from '../render/markerTextures'
import { AnimationsContext } from './animations'

/** A Marker Texture to preview: a damage type's default, one the DM chose, or an upload picked but not saved yet. */
type Source = DamageType | MarkerTexture | MarkerTextureUpload

/** What a preview draws: a built-in one, an upload's frames, or null for a plain line. */
async function loadPreview(source: Source): Promise<BuiltInMarkerTexture | HTMLCanvasElement[] | null> {
  const texture = typeof source === 'string' ? defaultTexture(source) : source
  if (!texture) return null
  if (isBuiltIn(texture)) return texture
  return 'png' in texture ? cutFrames(texture) : uploadedFrames(texture)
}

/** A piece of outline with its Marker Texture, animating as on the Map, or still with Animations off; a plain line for a damage type whose default that is. */
export function MarkerTexturePreview({ label, source }: { label: string; source: Source }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const animations = useContext(AnimationsContext)
  /** Null for a plain line, undefined for nothing: still being read, or unreadable. */
  const [texture, setTexture] = useState<BuiltInMarkerTexture | HTMLCanvasElement[] | null | undefined>(undefined)
  // Every model brings new objects for the same textures; one just picked keeps its own.
  const key = typeof source === 'object' && 'png' in source ? source : JSON.stringify(source)
  useEffect(() => {
    let cancelled = false
    loadPreview(source).then(
      (read) => !cancelled && setTexture(read),
      () => !cancelled && setTexture(undefined),
    )
    return () => void (cancelled = true)
  }, [key])
  useEffect(() => {
    const { width, height } = canvas.current!
    const context = canvas.current!.getContext('2d')!
    const draw = () => {
      context.clearRect(0, 0, width, height)
      if (texture === undefined) return
      if (texture === null) {
        context.fillStyle = damageColour(source as DamageType)
        context.fillRect(0, height / 2 - 2, width, 4)
        return
      }
      const frame = Array.isArray(texture) ? texture[animations ? frameNow(texture.length) : 0] : liveStrip(texture, height, !animations).canvas
      const tile = Math.max(1, (frame.width / frame.height) * height)
      for (let x = 0; x < width; x += tile) context.drawImage(frame, x, 0, tile, height)
    }
    draw()
    if (!texture) return
    /** Whether the next picture can differ from this one: a still one only waits until it can be drawn. */
    const goesOn = () => (Array.isArray(texture) ? animations && texture.length > 1 : animations || liveState(texture) === 'loading')
    // Stops while the window is hidden.
    let next = 0
    const again = () => {
      const more = goesOn()
      draw()
      if (more) next = requestAnimationFrame(again)
    }
    if (goesOn()) next = requestAnimationFrame(again)
    return () => cancelAnimationFrame(next)
  }, [texture, animations])
  const upload = typeof source === 'object' && !isBuiltIn(source)
  return <canvas ref={canvas} className={`texture-preview${upload ? ' upload' : ''}`} width={192} height={32} role="img" aria-label={label} />
}

/** Lets the DM pick a PNG sprite sheet; null when cancelled. Throws when it is not one the app can read. */
async function pickSheet(): Promise<SheetDraft | null> {
  const picked = await api.pickMarkerTexture()
  if (!picked.ok) throw new Error(picked.error)
  if (!picked.bytes) return null
  // The main process reads only the header, so a damaged picture shows here.
  await cutFrames({ png: picked.bytes, frames: 1, layout: 'row' }).catch(() => {
    throw new Error('Not an image this app can read')
  })
  return { png: picked.bytes, frames: '1', layout: null }
}

/** The button that lets the DM pick a sprite sheet, for the first time or to `replace` one; `label` names it where its text is not enough. */
export function PickSheetButton({ label, replace, onPicked, onError }: { label?: string; replace: boolean; onPicked: (sheet: SheetDraft) => void; onError: (error: string | null) => void }) {
  const pick = async () => {
    try {
      const sheet = await pickSheet()
      if (!sheet) return
      onError(null)
      onPicked(sheet)
    } catch (error) {
      onError((error as Error).message)
    }
  }
  return (
    <button type="button" className="small" aria-label={label} title="Upload a PNG sprite sheet, its frames in one row or one column" onClick={() => void pick()}>
      {replace ? 'Replace…' : 'Upload…'}
    </button>
  )
}

/** The upload box's fields for a picked sprite sheet: how many frames it has, and a live preview or what is wrong. */
export function TextureSheetFields({ sheet, onChange }: { sheet: SheetDraft; onChange: (sheet: SheetDraft) => void }) {
  const result = useMemo(() => uploadFromDraft(sheet), [sheet])
  return (
    <div className="texture-sheet">
      <label className="field">
        <span>Frames</span>
        <input type="number" aria-label="Frames" min={1} max={MAX_FRAMES} step={1} value={sheet.frames} onChange={(e) => onChange({ ...sheet, frames: e.target.value })} />
        <span className="suffix">1 for a still</span>
      </label>
      {/* Only the DM can tell when the sheet divides evenly both ways. */}
      {result.ok && result.upload.frames > 1 && result.layouts.length > 1 && (
        <div className="field">
          <span>Frames lie in</span>
          <div className="segmented" role="group" aria-label="Frames lie in">
            {(['row', 'column'] as const).map((layout) => (
              <button key={layout} type="button" aria-pressed={result.upload.layout === layout} className={result.upload.layout === layout ? 'active' : ''} onClick={() => onChange({ ...sheet, layout })}>
                {layout === 'row' ? 'A row' : 'A column'}
              </button>
            ))}
          </div>
        </div>
      )}
      {result.ok ? (
        <MarkerTexturePreview label="Preview" source={result.upload} />
      ) : (
        <p className="small error" role="alert">
          {result.error}
        </p>
      )}
    </div>
  )
}
