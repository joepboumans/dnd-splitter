/**
 * The Library's own Feature Templates (ADR-0019): the `featureTemplates` list in `library.json`, each
 * `{ name, section, template, effect? }`. Read leniently like Spells: a bad entry is reported and skipped. Changes take
 * the file text and return the new text, keeping unknown fields; an invalid template throws and nothing is written.
 */
import type { FeatureEffect } from './areaEffects'
import { templateProblem } from './templatePlaceholders'
import { FEATURE_SECTIONS, isRecord, LIBRARY_FILE, parseLibrary, readEffect, type FeatureSection, type LibraryEntryError } from './library'

/** One of the DM's own Feature Templates, offered first for its `section` by "Add from Library…". */
export interface FeatureTemplate {
  name: string
  section: FeatureSection
  template: string
  effect?: FeatureEffect
}

/** A Feature Template as loaded. */
export interface LibraryFeatureTemplate extends FeatureTemplate {
  /** Its position in the file's list, which another program can change. */
  index: number
  /** What it is edited and deleted by: made of all it says, so it never names another one (`featureTemplateId`). */
  id: string
}

/** The file keeps no ids for them, so one is known by what it says; two that say the same are the same. */
export const featureTemplateId = ({ name, section, template, effect }: FeatureTemplate): string => JSON.stringify([name, section, template, ...(effect ? [effect] : [])])

/** The name of the Feature Template with `id`, also of one that is gone. */
export const nameOfFeatureTemplateId = (id: string): string => (JSON.parse(id) as [string])[0]

const FIELDS: readonly string[] = ['name', 'section', 'template', 'effect']

/** Checks one Feature Template the way loading does: the template, or what is wrong with it. */
export function validateFeatureTemplate(entry: unknown): FeatureTemplate | string {
  if (!isRecord(entry)) return 'Must be an object'
  const { name, section, template, effect } = entry
  if (typeof name !== 'string' || !name.trim()) return 'Needs a "name"'
  if (typeof section !== 'string' || !(FEATURE_SECTIONS as readonly string[]).includes(section)) return `"section" must be one of ${FEATURE_SECTIONS.join(', ')}`
  if (typeof template !== 'string' || !template.trim()) return 'Needs a "template"'
  const problem = templateProblem(template)
  if (problem) return problem
  const checked: FeatureTemplate = { name: name.trim(), section: section as FeatureSection, template }
  if (effect !== undefined) {
    const read = readEffect(effect)
    if (typeof read === 'string') return `"effect": ${read}`
    checked.effect = read
  }
  return checked
}

/** The Library's Feature Templates and the entries skipped, and why. A Library without the list has none. */
export function readFeatureTemplates(json: string): { templates: LibraryFeatureTemplate[]; errors: LibraryEntryError[] } {
  const root = JSON.parse(json) as Record<string, unknown>
  const list = root.featureTemplates
  if (list === undefined) return { templates: [], errors: [] }
  if (!Array.isArray(list)) return { templates: [], errors: [{ index: 0, label: 'featureTemplates', message: '"featureTemplates" must be a list' }] }
  const templates: LibraryFeatureTemplate[] = []
  const errors: LibraryEntryError[] = []
  list.forEach((entry, index) => {
    const checked = validateFeatureTemplate(entry)
    if (typeof checked === 'string') {
      const label = isRecord(entry) && typeof entry.name === 'string' && entry.name ? entry.name : `Entry ${index + 1}`
      errors.push({ index, label, message: checked })
    } else templates.push({ index, id: featureTemplateId(checked), ...checked })
  })
  return { templates, errors }
}

/** The file's top level and its `featureTemplates` list (added when missing), ready to change. */
function editable(json: string): { root: Record<string, unknown>; list: unknown[] } {
  const parsed = parseLibrary(json)
  if (!parsed.ok) throw new Error(parsed.error)
  const root = JSON.parse(json) as Record<string, unknown>
  if (!Array.isArray(root.featureTemplates)) root.featureTemplates = []
  return { root, list: root.featureTemplates as unknown[] }
}

const serialise = (root: Record<string, unknown>) => `${JSON.stringify(root, null, 2)}\n`

function checked(entry: unknown): FeatureTemplate {
  const result = validateFeatureTemplate(entry)
  if (typeof result === 'string') throw new Error(result)
  return result
}

const unknownFields = (entry: unknown) => (isRecord(entry) ? Object.fromEntries(Object.entries(entry).filter(([key]) => !FIELDS.includes(key))) : {})

/** Where in the file the Feature Template with `id` is now. */
function placeOf(list: unknown[], id: string): number {
  const place = list.findIndex((entry) => {
    const read = validateFeatureTemplate(entry)
    return typeof read !== 'string' && featureTemplateId(read) === id
  })
  if (place < 0) throw new Error(`${LIBRARY_FILE} no longer has "${nameOfFeatureTemplateId(id)}" as it was here; Reload to see what it has now`)
  return place
}

/** Adds a Feature Template to the end of the list (made when the file has none). Throws when it is invalid. */
export function addFeatureTemplate(json: string, fields: unknown): string {
  const { root, list } = editable(json)
  list.push(checked(fields))
  return serialise(root)
}

/** Replaces the Feature Template with `id`, wherever in the list it is, keeping fields outside the schema. Throws when it is invalid, or not there as it was. */
export function updateFeatureTemplate(json: string, id: string, edited: unknown): string {
  const { root, list } = editable(json)
  const index = placeOf(list, id)
  list[index] = { ...checked(edited), ...unknownFields(list[index]) }
  return serialise(root)
}

/** Removes the Feature Template with `id`; throws when it is not there as it was. Monsters that used it keep their own copy. */
export function deleteFeatureTemplate(json: string, id: string): string {
  const { root, list } = editable(json)
  list.splice(placeOf(list, id), 1)
  return serialise(root)
}
