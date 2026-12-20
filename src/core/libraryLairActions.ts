/**
 * The Library's own Lair Actions (ADR-0031): the `lairActions` list in `library.json`, each
 * `{ id, name, actions: [{ name, text }] }`, such as "Haunted Crypt". Read leniently like Spells: a bad entry is
 * reported and skipped. Changes take the file text and return the new text, keeping unknown fields; invalid Lair
 * Actions throw and nothing is written.
 */
import { freeId, idFromName, isRecord, parseLibrary, type LibraryEntryError } from './library'

/** A named list of lair actions kept in the Library, for the DM to add to the Lair of any Project. */
export interface LairActions {
  id: string
  name: string
  actions: { name: string; text: string }[]
}

const FIELDS: readonly string[] = ['id', 'name', 'actions']

/** Checks one entry the way loading does: the Lair Actions, or what is wrong with them. */
export function checkLairActions(entry: unknown): LairActions | string {
  if (!isRecord(entry)) return 'Must be an object'
  const { id, name, actions } = entry
  if (typeof id !== 'string' || !id) return 'Needs an "id"'
  if (typeof name !== 'string' || !name.trim()) return 'Needs a "name"'
  if (!Array.isArray(actions)) return '"actions" must be a list'
  if (!actions.every((a) => isRecord(a) && typeof a.name === 'string' && a.name.trim() && typeof a.text === 'string')) return 'Each action needs a "name" and a "text"'
  return { id, name: name.trim(), actions: actions.map((a) => ({ name: (a.name as string).trim(), text: a.text as string })) }
}

const labelOf = (entry: unknown, index: number) =>
  isRecord(entry) && typeof entry.id === 'string' && entry.id ? entry.id : isRecord(entry) && typeof entry.name === 'string' && entry.name ? entry.name : `Entry ${index + 1}`

/** The Library's Lair Actions and the entries skipped, and why. A Library without the list has none. */
export function readLairActions(json: string): { lairActions: LairActions[]; errors: LibraryEntryError[] } {
  const list = (JSON.parse(json) as Record<string, unknown>).lairActions
  if (list === undefined) return { lairActions: [], errors: [] }
  if (!Array.isArray(list)) return { lairActions: [], errors: [{ index: 0, label: 'lairActions', message: '"lairActions" must be a list' }] }
  const lairActions: LairActions[] = []
  const errors: LibraryEntryError[] = []
  list.forEach((entry, index) => {
    const checked = checkLairActions(entry)
    if (typeof checked === 'string') errors.push({ index, label: labelOf(entry, index), message: checked })
    else if (lairActions.some((l) => l.id === checked.id)) errors.push({ index, label: checked.id, message: `Other Lair Actions already have the id "${checked.id}"` })
    else lairActions.push(checked)
  })
  return { lairActions, errors }
}

/** The file's top level and its `lairActions` list (added when missing), ready to change. */
function editable(json: string): { root: Record<string, unknown>; list: unknown[] } {
  const parsed = parseLibrary(json)
  if (!parsed.ok) throw new Error(parsed.error)
  const root = JSON.parse(json) as Record<string, unknown>
  if (!Array.isArray(root.lairActions)) root.lairActions = []
  return { root, list: root.lairActions as unknown[] }
}

const serialise = (root: Record<string, unknown>) => `${JSON.stringify(root, null, 2)}\n`

function checked(entry: unknown, id: string): LairActions {
  const result = checkLairActions(isRecord(entry) ? { ...entry, id } : entry)
  if (typeof result === 'string') throw new Error(result)
  return result
}

const unknownFields = (entry: unknown) => (isRecord(entry) ? Object.fromEntries(Object.entries(entry).filter(([key]) => !FIELDS.includes(key))) : {})

function indexOf(list: unknown[], id: string): number {
  const index = list.findIndex((e) => isRecord(e) && e.id === id)
  if (index < 0) throw new Error(`No Lair Actions with the id "${id}"`)
  return index
}

/** Adds Lair Actions to the end of the list, with an id made from the name. Throws when they are invalid. */
export function addLairActions(json: string, fields: unknown): { json: string; id: string } {
  const { root, list } = editable(json)
  const ids = new Set(list.map((e) => (isRecord(e) && typeof e.id === 'string' ? e.id : '')))
  const id = freeId(isRecord(fields) && typeof fields.name === 'string' ? idFromName(fields.name) : 'lair-actions', ids)
  list.push(checked(fields, id))
  return { json: serialise(root), id }
}

/** Replaces Lair Actions with edited ones, keeping the id and fields outside the schema. Throws when invalid. */
export function updateLairActions(json: string, id: string, edited: unknown): string {
  const { root, list } = editable(json)
  const index = indexOf(list, id)
  list[index] = { ...checked(edited, id), ...unknownFields(list[index]) }
  return serialise(root)
}

/** Removes Lair Actions; Projects they were added to keep their own copy. */
export function deleteLairActions(json: string, id: string): string {
  const { root, list } = editable(json)
  list.splice(indexOf(list, id), 1)
  return serialise(root)
}

/** The Lair Actions whose name, or an action's name or text, holds `query` (ignoring case); all for an empty query. */
export function searchLairActions<T extends Pick<LairActions, 'name' | 'actions'>>(lists: readonly T[], query: string): T[] {
  const q = query.trim().toLowerCase()
  if (!q) return [...lists]
  return lists.filter((l) => [l.name, ...l.actions.flatMap((a) => [a.name, a.text])].some((t) => t.toLowerCase().includes(q)))
}
