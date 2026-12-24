import { capitalise } from '../../../core/library'
import { BUILT_IN_TEXTURES, type BuiltInMarkerTexture, type BuiltInTexture, type MarkerTexture } from '../../../core/markerTexture'
import { ColourField } from './fields'

/** About what colour each texture is, for its colour field until the DM picks another. Not Theme roles. */
const ORIGINAL_COLOURS: Record<BuiltInTexture, string> = {
  fire: '#ff7a1a',
  cold: '#7ac4f5',
  lightning: '#5b8cff',
  acid: '#6fd01f',
  necrotic: '#8a3fe0',
  radiant: '#ffc04d',
  poison: '#4fae2a',
  psychic: '#6a4cf0',
  darkness: '#14141c',
  smoke: '#b4b4b8',
}

/**
 * Chooses a built-in Marker Texture and its colour, for a damage type (#451) or a Spell (#452): the texture, any colour to repaint it in, and Original to take
 * that off. Another texture keeps the colour. An upload shows as such, with no colour. The preview is the caller's, as
 * is what a choice does.
 */
export function BuiltInTextureFields({
  of,
  texture,
  plain,
  onInput,
  onChange,
}: {
  /** What the texture is for, to name the controls. */
  of: string
  /** The one it has now, not one being tried; null for a plain line. */
  texture: MarkerTexture | null
  /** Whether a plain line can be chosen. */
  plain: boolean
  /** Every colour on the way while the colour picker is open, for the preview. */
  onInput: (texture: BuiltInMarkerTexture) => void
  onChange: (texture: BuiltInMarkerTexture | null) => void
}) {
  const builtIn = texture && 'builtIn' in texture ? texture : null
  const shown = builtIn && (builtIn.colour ?? ORIGINAL_COLOURS[builtIn.builtIn])
  return (
    <span className="built-in-texture">
      <select
        aria-label={`Texture for ${of}`}
        value={builtIn?.builtIn ?? (texture ? 'upload' : 'plain')}
        onChange={(e) => onChange(e.target.value === 'plain' ? null : { ...builtIn, builtIn: e.target.value as BuiltInTexture })}
      >
        {texture && !builtIn && (
          <option value="upload" disabled>
            Your upload
          </option>
        )}
        {plain && <option value="plain">Plain line</option>}
        {BUILT_IN_TEXTURES.map((name) => (
          <option key={name} value={name}>
            {capitalise(name)}
          </option>
        ))}
      </select>
      {builtIn && shown && (
        <>
          {/* Closing the picker without choosing brings back the colour it opened with. */}
          <ColourField aria-label={`Colour of the texture for ${of}`} value={shown} onInput={(colour) => onInput(colour === shown ? builtIn : { ...builtIn, colour })} onCommit={(colour) => onChange({ ...builtIn, colour })} />
          <button type="button" className="small" aria-label={`Original colour for ${of}`} title="Back to its original colour" disabled={!builtIn.colour} onClick={() => onChange({ builtIn: builtIn.builtIn })}>
            Original
          </button>
        </>
      )}
    </span>
  )
}
