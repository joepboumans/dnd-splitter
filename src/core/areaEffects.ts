// Area effects on a Stat Block (ADR-0013): which actions, traits, lair actions and spells have an area, so the DM
// can place an Effect Marker straight from them. Pure; the Stat Block view offers a "place" button per area found.
import { normaliseRotation } from './effectMarkers'
import { snapToHalfSquare } from './grid'
import srdSpellAreas from './srdSpellAreas.json'
import type { Spell } from './library'
import type { BuiltInMarkerTexture, BuiltInTexture } from './markerTexture'
import { spellKey } from './spells'
import type { TurnEdge } from './turnExpiry'
import type { Calibration, Caster, EffectKind, EffectMarkerInput, Point } from './types'

/** An area's shape as a stat block or spell gives it. Cylinders are drawn as circles (spheres) from above. */
export const AREA_SHAPES = ['sphere', 'cone', 'line', 'cube', 'cylinder'] as const
export type AreaShape = (typeof AREA_SHAPES)[number]

export const DAMAGE_TYPES = [
  'acid',
  'bludgeoning',
  'cold',
  'fire',
  'force',
  'lightning',
  'necrotic',
  'piercing',
  'poison',
  'psychic',
  'radiant',
  'slashing',
  'thunder',
] as const
export type DamageType = (typeof DAMAGE_TYPES)[number]

/**
 * The optional per-feature `effect` field of the Library Schema, for when the text does not say the area plainly.
 * `size` is a sphere's or cylinder's radius, a cone's or line's length, or a cube's side, in feet.
 */
export interface FeatureEffect {
  shape: AreaShape
  size: number
  /** Line width in feet; 5 when left out. */
  width?: number
  damageType?: DamageType
  /** As a spell gives it, such as "Up to 1 minute" or "Instantaneous" (the default). */
  duration?: string
}

/** A Spell's area, which it has whole or not at all (ADR-0041). */
export type SpellArea = Pick<FeatureEffect, 'shape' | 'size' | 'width'>
/** A Spell that has an area: what everything that places one takes, so that one without can't get there. */
export type WithArea<T extends Partial<SpellArea>> = T & SpellArea

/** Whether a Spell has an area to place. */
export function hasArea<T extends Partial<SpellArea>>(spell: T): spell is WithArea<T> {
  return spell.shape !== undefined && spell.size !== undefined
}

/** An area the DM can place as an Effect Marker. */
export interface AreaEffect {
  /** The Effect Marker's label: the action's name (without "(Recharge 5–6)" and the like) or the spell's. */
  label: string
  kind: EffectKind
  sizeFt: number
  /** Lines only. */
  widthFt?: number
  /** Its damage type's; null without one: the Theme's (ADR-0037). */
  colour: string | null
  damageType?: DamageType
  /** Set when it is a Spell's, which may have its own Marker Texture. */
  spellId?: string
  /**
   * How many Rounds it lasts: null when instantaneous (cleared when the turn moves on), left out when it has no
   * duration in Rounds (such as "Until dispelled"), so it stays until the DM deletes it.
   */
  durationRounds?: number | null
  /** Whether a duration in Rounds ends at the start (the default) or the end of the caster's turn. */
  durationAt?: TurnEdge
  /**
   * Set for a Spell that needs concentration: placed in Combat, it marks its caster Concentrating, for `rounds` Rounds
   * when the Spell's duration is in Rounds or minutes, else with no duration.
   */
  concentration?: { rounds?: number }
}

const DAMAGE_COLOURS: Record<DamageType, string> = {
  acid: '#a3c814',
  bludgeoning: '#9aa0a6',
  cold: '#3d8bfd',
  fire: '#e8452c',
  force: '#d257e8',
  lightning: '#ffd21f',
  necrotic: '#6a3fa0',
  piercing: '#9aa0a6',
  poison: '#3fae49',
  psychic: '#ff6fb5',
  radiant: '#ffe88a',
  slashing: '#9aa0a6',
  thunder: '#7d6bf0',
}

/** The Effect Marker colour for a damage type: fire red, cold blue, poison green and so on; null without one. */
export function damageColour(damageType: DamageType): string
export function damageColour(damageType: DamageType | undefined): string | null
export function damageColour(damageType: DamageType | undefined): string | null {
  return damageType ? DAMAGE_COLOURS[damageType] : null
}

export const isDamageType = (value: unknown): value is DamageType => (DAMAGE_TYPES as readonly unknown[]).includes(value)

const FEET = String.raw`\s*-?\s*(?:feet|foot|ft\.?)\s*-?\s*`
const AREA_PATTERNS: { pattern: RegExp; area: (m: RegExpExecArray) => TextArea }[] = [
  // "20-foot-radius sphere", "10-foot-radius, 40-foot-high cylinder", "30-ft.-radius sphere"
  { pattern: new RegExp(String.raw`(\d+)${FEET}radius`, 'i'), area: (m) => ({ kind: 'sphere', sizeFt: Number(m[1]) }) },
  { pattern: new RegExp(String.raw`(\d+)${FEET}cone`, 'i'), area: (m) => ({ kind: 'cone', sizeFt: Number(m[1]) }) },
  // "30-foot line that is 5 feet wide"
  {
    pattern: new RegExp(String.raw`(\d+)${FEET}line(?:\s+that\s+is\s+(\d+)${FEET}wide)?`, 'i'),
    area: (m) => ({ kind: 'line', sizeFt: Number(m[1]), widthFt: m[2] ? Number(m[2]) : 5 }),
  },
  // "a line 100 feet long and 5 feet wide"
  {
    pattern: new RegExp(String.raw`line\s+(\d+)${FEET}long\s+and\s+(\d+)${FEET}wide`, 'i'),
    area: (m) => ({ kind: 'line', sizeFt: Number(m[1]), widthFt: Number(m[2]) }),
  },
  { pattern: new RegExp(String.raw`(\d+)${FEET}cube`, 'i'), area: (m) => ({ kind: 'cube', sizeFt: Number(m[1]) }) },
]

type TextArea = Pick<AreaEffect, 'kind' | 'sizeFt' | 'widthFt'>

/** The first area a stat block text names, such as "60-foot cone" or "20-foot-radius sphere", or null. */
export function areaFromText(text: string): TextArea | null {
  let first: { index: number; area: TextArea } | null = null
  for (const { pattern, area } of AREA_PATTERNS) {
    const m = pattern.exec(text)
    if (m && (!first || m.index < first.index)) first = { index: m.index, area: area(m) }
  }
  return first?.area ?? null
}

const ROUNDS_PER: Record<string, number> = { round: 1, minute: 10, hour: 600, day: 14400 }

/**
 * A spell duration in Rounds: null for "Instantaneous", 10 for "Up to 1 minute", and undefined when it is not a span
 * of time ("Until dispelled", "Special").
 */
export function durationRounds(text: string): number | null | undefined {
  if (/instantaneous/i.test(text)) return null
  const m = /(\d+)\s*(round|minute|hour|day)s?/i.exec(text)
  const rounds = m ? Number(m[1]) * ROUNDS_PER[m[2].toLowerCase()] : 0
  // A Character Sheet may say anything: no end is better than one that cannot be counted to.
  return rounds > 0 && Number.isSafeInteger(rounds) ? rounds : undefined
}

/**
 * The duration a stat block text gives its area, such as "for 1 minute" (10 Rounds) or "until the end of its next
 * turn" (1 Round, at the end of the caster's turn), or null when it names none.
 */
export function durationInText(text: string): Pick<AreaEffect, 'durationRounds' | 'durationAt'> | null {
  const turn = /until the (start|end) of (?:its|their|your|the [\w' -]+?'s) next turn/i.exec(text)
  if (turn) return { durationRounds: 1, durationAt: turn[1].toLowerCase() === 'end' ? 'end' : 'start' }
  const span = /\b(?:for|lasts)\s+(?:up to\s+)?(\d+|an?|one)\s+(round|minute|hour|day)s?\b/i.exec(text)
  if (!span) return null
  const count = /^\d+$/.test(span[1]) ? Number(span[1]) : 1
  return { durationRounds: count * ROUNDS_PER[span[2].toLowerCase()] }
}

/** The first damage type a text deals, as in "taking 63 (18d6) fire damage". */
export function damageTypeIn(text: string): DamageType | undefined {
  const pattern = /\b([a-z]+)\s+damage\b/gi
  for (let m = pattern.exec(text); m; m = pattern.exec(text)) {
    const type = m[1].toLowerCase()
    if (isDamageType(type)) return type
  }
  return undefined
}

interface SrdSpell {
  name: string
  shape: string
  size: number
  width?: number
  damageType?: string
  duration: string
}

/** A Spell in the Spell search's catalogue: a built-in SRD 5.1 one, or one of the Library's own. */
export interface CatalogueSpell extends Spell {
  kind: 'srd' | 'library'
}

/**
 * The built-in SRD 5.1 (2014) area spells. Their ids start with "srd:", which an id made from a name never does. The
 * table writes a concentration spell's duration as "Up to 1 minute", so that is what marks it as one.
 */
/** The Source a built-in Spell shows, in the Vault and its Spells filters (ADR-0031). */
export const SRD_SOURCE = 'SRD 5.1 (built-in)'

/** By id: the built-in Spells whose look no damage type gives (#452). */
const SPELL_DEFAULTS: ReadonlyMap<string, BuiltInTexture> = new Map([
  ['srd:darkness', 'darkness'],
  ['srd:fog cloud', 'smoke'],
])

/** The built-in Marker Texture a built-in Spell has of its own; null for its damage type's. */
export function defaultSpellTexture(spellId: string): BuiltInMarkerTexture | null {
  const builtIn = SPELL_DEFAULTS.get(spellId)
  return builtIn ? { builtIn } : null
}

export const SRD_SPELLS: WithArea<CatalogueSpell>[] = (srdSpellAreas.spells as SrdSpell[]).map((s) => {
  const id = `srd:${spellKey(s.name)}`
  const texture = defaultSpellTexture(id)
  return {
    id,
    name: s.name,
    shape: s.shape as AreaShape,
    size: s.size,
    ...(s.width ? { width: s.width } : {}),
    ...(isDamageType(s.damageType) ? { damageType: s.damageType } : {}),
    duration: s.duration,
    ...(/^up to\b/i.test(s.duration) ? { concentration: true } : {}),
    source: SRD_SOURCE,
    ...(texture ? { texture } : {}),
    kind: 'srd',
  }
})

/**
 * Every Spell, sorted by name: the SRD 5.1 table plus the Library's Spells, which may have no area (ADR-0041). A Library
 * Spell with the name of an SRD spell (ignoring case) replaces it (ADR-0022).
 */
export function spellCatalogue(librarySpells: readonly Spell[] = []): CatalogueSpell[] {
  const own = new Set(librarySpells.map((s) => spellKey(s.name)))
  return [
    ...SRD_SPELLS.filter((s) => !own.has(spellKey(s.name))),
    ...librarySpells.map((s): CatalogueSpell => ({ ...s, kind: 'library' })),
  ].sort((a, b) => a.name.localeCompare(b.name))
}

/** The Spells of the catalogue that have an area to place. One without hides a built-in one of its name here too. */
export function placeableSpells(librarySpells: readonly Spell[] = []): WithArea<CatalogueSpell>[] {
  return spellCatalogue(librarySpells).filter(hasArea)
}

/** The area a Spell places, labelled with its name: its shape, size, damage-type colour and duration in Rounds. */
export function areaEffectOfSpell(spell: WithArea<Spell>): AreaEffect {
  const concentration = concentrationOfSpell(spell)
  return { ...fromShape(spell.name, spell), spellId: spell.id, ...(concentration && { concentration }) }
}

/** The concentration a spell needs: for as many Rounds as its duration when that is in Rounds or minutes, else without an end of its own; null when it needs none. */
export function concentrationOfSpell({ duration = '', concentration }: Pick<Spell, 'duration' | 'concentration'>): NonNullable<AreaEffect['concentration']> | null {
  if (!concentration) return null
  const rounds = /\b(?:round|minute)s?\b/i.test(duration) && durationRounds(duration)
  return rounds ? { rounds } : {}
}

/**
 * Each Spell with a pattern for its name, longest names first, so "delayed blast fireball" is found before "fireball"; of
 * those that share a name, one with an area first.
 */
function namePatterns(spells: readonly Spell[]) {
  return spells
    .map((spell) => ({ spell, pattern: new RegExp(String.raw`\b${spell.name.trim().replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}\b`, 'i') }))
    .sort((a, b) => b.spell.name.length - a.spell.name.length || Number(hasArea(b.spell)) - Number(hasArea(a.spell)))
}

const SRD_PATTERNS = namePatterns(SRD_SPELLS)

function fromShape(label: string, effect: FeatureEffect): AreaEffect {
  const kind: EffectKind = effect.shape === 'cylinder' ? 'sphere' : effect.shape
  const rounds = durationRounds(effect.duration ?? 'Instantaneous')
  return {
    label,
    kind,
    sizeFt: effect.size,
    ...(kind === 'line' ? { widthFt: effect.width ?? 5 } : {}),
    colour: damageColour(effect.damageType),
    ...(effect.damageType ? { damageType: effect.damageType } : {}),
    ...(rounds === undefined ? {} : { durationRounds: rounds }),
  }
}

/** The area spells a Spellcasting text names, in the order it names them, from the catalogue. */
function spellsIn(text: string, librarySpells: readonly Spell[]): AreaEffect[] {
  const patterns = librarySpells.length ? namePatterns(spellCatalogue(librarySpells)) : SRD_PATTERNS
  let rest = text
  const found: { index: number; effect: AreaEffect }[] = []
  for (const { spell, pattern } of patterns) {
    const m = pattern.exec(rest)
    if (!m) continue
    // Blank it out so a shorter name inside it ("fireball" in "delayed blast fireball") is not found again, also for a
    // Spell without an area, which has nothing to place.
    rest = rest.slice(0, m.index) + ' '.repeat(m[0].length) + rest.slice(m.index + m[0].length)
    if (hasArea(spell)) found.push({ index: m.index, effect: areaEffectOfSpell(spell) })
  }
  return found.sort((a, b) => a.index - b.index).map((f) => f.effect)
}

/** A feature's name as an Effect Marker label: "Fire Breath (Recharge 5–6)" is "Fire Breath". */
function labelOf(name: string): string {
  return name.replace(/\s*\([^)]*\)\s*$/, '').trim() || name
}

/**
 * The areas a feature can place, first match wins: its `effect` field, else the area its text names, else (for a
 * Spellcasting feature) every area spell it lists that the SRD 5.1 table or `librarySpells` know, a Library Spell
 * replacing an SRD spell of the same name. Empty when it has no area.
 */
export function areaEffectsOf(feature: { name: string; text: string; effect?: FeatureEffect }, librarySpells: readonly Spell[] = []): AreaEffect[] {
  const label = labelOf(feature.name)
  if (feature.effect) return [fromShape(label, feature.effect)]
  const area = areaFromText(feature.text)
  if (area) {
    const damageType = damageTypeIn(feature.text)
    return [{ label, ...area, colour: damageColour(damageType), ...(damageType ? { damageType } : {}), ...(durationInText(feature.text) ?? { durationRounds: null }) }]
  }
  if (/spellcasting/i.test(feature.name)) return spellsIn(feature.text, librarySpells)
  return []
}

/** Where an area effect lands: its Origin, its rotation and whether the Origin is kept Off-Grid. */
export interface AreaPlacement {
  origin: Point
  rotation: number
  offGrid: boolean
}

/**
 * Where an area effect lands with the mouse at `pointer`. A cone or line starts at the edge of its caster's Token and
 * points at the mouse; anything else (or a cone without a caster) is centred on the mouse, snapped to the nearest
 * half-Square point unless `offGrid` (Shift).
 */
export function placeAreaEffect(
  effect: Pick<AreaEffect, 'kind'>,
  pointer: Point,
  caster: { centre: Point; diameterPx: number } | null,
  calibration: Calibration,
  offGrid = false,
): AreaPlacement {
  if (caster && (effect.kind === 'cone' || effect.kind === 'line')) {
    const dx = pointer.x - caster.centre.x
    const dy = pointer.y - caster.centre.y
    const angle = dx || dy ? Math.atan2(dy, dx) : 0
    const radius = caster.diameterPx / 2
    return {
      origin: { x: caster.centre.x + Math.cos(angle) * radius, y: caster.centre.y + Math.sin(angle) * radius },
      rotation: normaliseRotation(Math.round((angle * 180) / Math.PI)),
      offGrid: true,
    }
  }
  return { origin: offGrid ? pointer : snapToHalfSquare(pointer, calibration), rotation: 0, offGrid }
}

/**
 * The Effect Marker an area effect places: named after it, of its damage type, which colours it, lasting as it lasts. It
 * is cast by `caster`, or by nobody.
 */
export function markerFromAreaEffect(effect: AreaEffect, placement: AreaPlacement, caster?: Caster): EffectMarkerInput {
  const { durationRounds, durationAt } = effect
  const duration: EffectMarkerInput['duration'] =
    durationRounds === null
      ? 'instantaneous'
      : typeof durationRounds === 'number'
        ? { rounds: durationRounds, ...(durationAt ? { at: durationAt } : {}), ...caster }
        : undefined
  return {
    kind: effect.kind,
    origin: placement.origin,
    ...(placement.offGrid ? { offGrid: true } : {}),
    sizeFt: effect.sizeFt,
    ...(effect.widthFt ? { widthFt: effect.widthFt } : {}),
    rotation: placement.rotation,
    label: effect.label,
    ...(effect.spellId ? { spellId: effect.spellId } : {}),
    ...(effect.damageType ? { damageType: effect.damageType } : {}),
    ...(duration ? { duration } : {}),
    ...(effect.concentration && caster ? { concentration: { ...caster, ...effect.concentration } } : {}),
  }
}
