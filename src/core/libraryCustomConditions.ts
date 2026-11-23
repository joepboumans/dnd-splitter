/**
 * The Library's Custom Conditions (ADR-0025): the `customConditions` list in `library.json`, each `{ name,
 * description? }`, names unique ignoring case. Read leniently: an entry without a name is skipped. Changes take the
 * file text and return the new text, keeping unknown fields; a bad change throws and nothing is written.
 */
import { customConditionKey, type CustomCondition } from './conditions'
import { isRecord, parseLibrary } from './library'

function readEntry(entry: unknown): CustomCondition | null {
  if (!isRecord(entry) || typeof entry.name !== 'string' || !entry.name.trim()) return null
  const description = typeof entry.description === 'string' ? entry.description.trim() : ''
  return { name: entry.name.trim(), ...(description ? { description } : {}) }
}

/** The Library's Custom Conditions, in the file's order. A Library without the list has none. */
export function readCustomConditions(json: string): CustomCondition[] {
  const list = (JSON.parse(json) as Record<string, unknown>).customConditions
  return Array.isArray(list) ? list.flatMap((entry) => readEntry(entry) ?? []) : []
}

/** The file's top level and its `customConditions` list (added when missing), ready to change. */
function editable(json: string): { root: Record<string, unknown>; list: unknown[] } {
  const parsed = parseLibrary(json)
  if (!parsed.ok) throw new Error(parsed.error)
  const root = JSON.parse(json) as Record<string, unknown>
  if (!Array.isArray(root.customConditions)) root.customConditions = []
  return { root, list: root.customConditions as unknown[] }
}

const serialise = (root: Record<string, unknown>) => `${JSON.stringify(root, null, 2)}\n`

function indexOf(list: unknown[], name: string): number {
  const key = customConditionKey(name)
  return list.findIndex((entry) => readEntry(entry) && customConditionKey(readEntry(entry)!.name) === key)
}

function checked(fields: CustomCondition): CustomCondition {
  const entry = readEntry(fields)
  if (!entry) throw new Error('A Custom Condition needs a name')
  return entry
}

/** Adds a Custom Condition to the end of the list. Throws when it has no name or the name is already there. */
export function addCustomCondition(json: string, fields: CustomCondition): string {
  const { root, list } = editable(json)
  const entry = checked(fields)
  const clash = indexOf(list, entry.name)
  if (clash >= 0) throw new Error(`"${readEntry(list[clash])!.name}" is already a Custom Condition`)
  list.push(entry)
  return serialise(root)
}

/** Sets the description of the Custom Condition called `name` (ignoring case); an empty one takes it off. */
export function updateCustomCondition(json: string, name: string, description: string): string {
  const { root, list } = editable(json)
  const index = indexOf(list, name)
  if (index < 0) throw new Error(`No Custom Condition called "${name}"`)
  const { description: _old, ...rest } = list[index] as Record<string, unknown>
  list[index] = description.trim() ? { ...rest, description: description.trim() } : rest
  return serialise(root)
}

/** Removes the Custom Condition called `name` (ignoring case). Chips already placed keep their Project's copy. */
export function deleteCustomCondition(json: string, name: string): string {
  const { root, list } = editable(json)
  const index = indexOf(list, name)
  if (index < 0) throw new Error(`No Custom Condition called "${name}"`)
  list.splice(index, 1)
  return serialise(root)
}

/**
 * On opening a Project: adds each of its Custom Conditions whose name the Library lacks, without asking. A name the
 * Library has keeps the Library's description. Returns `json` itself when nothing is added.
 */
export function mergeCustomConditions(json: string, project: CustomCondition[]): string {
  const known = new Set(readCustomConditions(json).map((c) => customConditionKey(c.name)))
  const missing: CustomCondition[] = []
  for (const c of project) {
    const entry = readEntry(c)
    if (!entry || known.has(customConditionKey(entry.name))) continue
    known.add(customConditionKey(entry.name))
    missing.push(entry)
  }
  if (!missing.length) return json
  const { root, list } = editable(json)
  list.push(...missing)
  return serialise(root)
}
