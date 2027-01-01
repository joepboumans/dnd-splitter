/**
 * The Spell editor's form (ADR-0022): every field as the text the DM types, turned into a Spell through the same
 * checks as loading the Library, so invalid input is flagged before it is saved.
 */
import { hasArea, type AreaShape, type DamageType } from './areaEffects'
import { validateSpell, type Spell } from './library'
import { PUT_BACK, type MarkerTexture, type PutBackToDefault } from './markerTexture'
import { TEXT_DETAILS } from './spellWording'

/** A Spell's own fields: everything but the id, which the Library gives it. */
export type SpellFields = Omit<Spell, 'id'>
/** As the editor saves it: `texture` may also say that the DM put it back to From damage type (#447); an edit without one leaves it as it is. */
export type EditedSpellFields = Omit<SpellFields, 'texture'> & { texture?: MarkerTexture | PutBackToDefault }

export interface SpellDraft {
  name: string
  /** '' for no area (ADR-0041); the size and width then don't count. */
  shape: AreaShape | ''
  size: string
  /** Only used for a line. */
  width: string
  /** '' for no damage type. */
  damageType: DamageType | ''
  level: string
  castingTime: string
  range: string
  save: string
  duration: string
  concentration: boolean
  text: string
  /** Where it came from (#124); '' for the DM's own. */
  source: string
  /** Its own Marker Texture as saved (#286); null for its damage type's. A new upload is not part of the draft. */
  texture: MarkerTexture | null
}

export function blankSpellDraft(): SpellDraft {
  return { name: '', shape: 'sphere', size: '', width: '', damageType: '', level: '', castingTime: '', range: '', save: '', duration: '', concentration: false, text: '', source: '', texture: null }
}

export function draftFromSpell(spell: SpellFields): SpellDraft {
  return {
    name: spell.name,
    ...(hasArea(spell) ? { shape: spell.shape, size: String(spell.size), width: String(spell.width ?? '') } : { shape: '', size: '', width: '' }),
    damageType: spell.damageType ?? '',
    level: String(spell.level ?? ''),
    castingTime: spell.castingTime ?? '',
    range: spell.range ?? '',
    save: spell.save ?? '',
    duration: spell.duration ?? '',
    concentration: spell.concentration === true,
    text: spell.text ?? '',
    source: spell.source ?? '',
    texture: spell.texture ?? null,
  }
}

/** A typed whole number, or what the DM typed when it is not one, so the loading checks name the field. */
const wholeNumberOrText = (text: string): number | string => (/^\s*-?\d+\s*$/.test(text) ? Number(text) : text.trim())

export type SpellDraftResult = { ok: true; spell: SpellFields } | { ok: false; error: string }

/** The Spell the form describes, or the first thing wrong with it. Blank optional fields are left out. */
export function spellFromDraft(draft: SpellDraft): SpellDraftResult {
  const entry: Record<string, unknown> = { id: 'draft', name: draft.name.trim() }
  if (draft.shape) Object.assign(entry, { shape: draft.shape, size: wholeNumberOrText(draft.size) })
  if (draft.shape === 'line' && draft.width.trim()) entry.width = wholeNumberOrText(draft.width)
  if (draft.damageType) entry.damageType = draft.damageType
  if (draft.level.trim()) entry.level = wholeNumberOrText(draft.level)
  for (const { detail } of TEXT_DETAILS) if (draft[detail].trim()) entry[detail] = draft[detail].trim()
  if (draft.concentration) entry.concentration = true
  if (draft.text.trim()) entry.text = draft.text.trim()
  if (draft.source.trim()) entry.source = draft.source.trim()
  if (draft.texture) entry.texture = draft.texture

  const checked = validateSpell(entry)
  if (typeof checked === 'string') return { ok: false, error: checked }
  const { id: _id, ...spell } = checked
  return { ok: true, spell }
}

/**
 * The Spell as the editor saves it (#447). An edit names only a `texture` other than the one it `started` with, which may
 * be only the open Project's; a new Spell names any. One it started with and has no more is put back to From damage type.
 */
export function editedSpell({ texture, ...fields }: SpellFields, started: MarkerTexture | null, isNew: boolean): EditedSpellFields {
  if (texture) return isNew || JSON.stringify(texture) !== JSON.stringify(started) ? { ...fields, texture } : fields
  return started ? { ...fields, texture: PUT_BACK } : fields
}
