/**
 * The Library's Custom Conditions (ADR-0025): the `customConditions` list in `library.json`, each `{ name,
 * description?, icon? }`, names unique ignoring case, and the `fiveEIcons` map of uploads replacing built-in 5e icons
 * (ADR-0032). Read leniently: an entry without a name is skipped. Changes take the
 * file text and return the new text, keeping unknown fields; a bad change throws and nothing is written.
 */
import { conditionIconTargets, customConditionKey, FIVE_E_CONDITIONS, isFiveECondition, takenConditionName, type CustomCondition, type FiveECondition } from './conditions'
import { isRecord, parseLibrary } from './library'

function readEntry(entry: unknown): CustomCondition | null {
  if (!isRecord(entry) || typeof entry.name !== 'string' || !entry.name.trim()) return null
  const description = typeof entry.description === 'string' ? entry.description.trim() : ''
  const icon = isIconId(entry.icon) ? entry.icon : null
  return { name: entry.name.trim(), ...(description ? { description } : {}), ...(icon ? { icon } : {}) }
}

/** A Condition Icon id as `conditionIconId` makes them; anything else (a path, say) is ignored. */
export function isIconId(id: unknown): id is string {
  return typeof id === 'string' && /^condition-icon-[0-9a-f]+-\d+$/.test(id)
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

/** Adds a Custom Condition to the end of the list. Throws when it has no name or the name is taken (`takenConditionName`). */
export function addCustomCondition(json: string, fields: CustomCondition): string {
  const { root, list } = editable(json)
  const entry = checked(fields)
  const taken = takenConditionName(entry.name, list.flatMap((e) => readEntry(e) ?? []))
  if (taken) throw new Error(taken)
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
 * On opening a Project: adds each of its Custom Conditions whose name the Library lacks, without asking, with its icon.
 * A name the Library has keeps the Library's description, and its icon (ADR-0032); one without an icon takes the
 * Project's. `hasImage` says which of the Project's icons the caller can store. Returns `json` itself when nothing
 * changes.
 */
export function mergeCustomConditions(json: string, project: CustomCondition[], hasImage: (icon: string) => boolean = () => false): string {
  const { root, list } = editable(json)
  let changed = false
  for (const c of project) {
    const read = readEntry(c)
    if (!read) continue
    const { icon, ...entry } = read
    const usable = icon && hasImage(icon) ? { icon } : {}
    const index = indexOf(list, entry.name)
    if (index < 0) {
      list.push({ ...entry, ...usable })
      changed = true
    } else if (usable.icon && !readEntry(list[index])!.icon) {
      list[index] = { ...(list[index] as object), icon: usable.icon }
      changed = true
    }
  }
  return changed ? serialise(root) : json
}

/** Sets (or, with null, takes off) the icon of the Custom Condition called `name`. Throws when it is not listed. */
export function setCustomConditionIcon(json: string, name: string, icon: string | null): string {
  const { root, list } = editable(json)
  const index = indexOf(list, name)
  if (index < 0) throw new Error(`No Custom Condition called "${name}"`)
  const { icon: _old, ...rest } = list[index] as Record<string, unknown>
  list[index] = icon ? { ...rest, icon } : rest
  return serialise(root)
}

/** The DM's replacements for built-in 5e icons, by condition: the `fiveEIcons` map in `library.json`. */
export function readFiveEIcons(json: string): Partial<Record<FiveECondition, string>> {
  const map = (JSON.parse(json) as Record<string, unknown>).fiveEIcons
  if (!isRecord(map)) return {}
  return Object.fromEntries(FIVE_E_CONDITIONS.flatMap((c) => (isIconId(map[c]) ? [[c, map[c]]] : [])))
}

/** Sets (or, with null, takes off: "Back to built-in") the icon replacing a 5e condition's built-in one. */
export function setFiveEIcon(json: string, condition: FiveECondition, icon: string | null): string {
  if (!isFiveECondition(condition)) throw new Error(`No 5e condition ${condition}`)
  const parsed = parseLibrary(json)
  if (!parsed.ok) throw new Error(parsed.error)
  const root = JSON.parse(json) as Record<string, unknown>
  const map = isRecord(root.fiveEIcons) ? { ...root.fiveEIcons } : {}
  if (icon) map[condition] = icon
  else delete map[condition]
  root.fiveEIcons = map
  return serialise(root)
}

/** Every icon id the Library's Custom Conditions and 5e replacements name. */
export function conditionIconsInUse(json: string): Set<string> {
  return new Set(conditionIconTargets(readCustomConditions(json), readFiveEIcons(json)).map(({ icon }) => icon))
}
