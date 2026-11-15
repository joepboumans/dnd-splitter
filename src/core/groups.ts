// Groups (ADR-0015): monster Combatants the DM joined by hand to share one initiative roll. Pure rules; the Session keeps
// the state and the Undo history.
import { compareInitiative, type Combat, type CombatGroup, type Combatant } from './combat'

/**
 * What a Group adds to its one d20 roll: the average of its members' initiative modifiers (each `initiativeModifier`),
 * rounded up, so -0.5 is 0.
 */
export function groupInitiativeModifier(modifiers: number[]): number {
  if (modifiers.length === 0) return 0
  const average = Math.ceil(modifiers.reduce((sum, m) => sum + m, 0) / modifiers.length)
  // Math.ceil(-0.5) is -0, which prints as 0 but is not Object.is 0.
  return average === 0 ? 0 : average
}

/** A Group's one roll (ADR-0015): d20 + {@link groupInitiativeModifier} of its members' modifiers. One member: its own. */
export function rollGroupInitiative(modifiers: number[], rollD20: () => number): number {
  return rollD20() + groupInitiativeModifier(modifiers)
}

/** Words whose plural is not made by a rule. */
const IRREGULAR: Record<string, string> = {
  man: 'men',
  woman: 'women',
  child: 'children',
  mouse: 'mice',
  louse: 'lice',
  goose: 'geese',
  foot: 'feet',
  tooth: 'teeth',
  ox: 'oxen',
  sheep: 'sheep',
  deer: 'deer',
  fish: 'fish',
}

function pluralWord(word: string): string {
  const lower = word.toLowerCase()
  const irregular = IRREGULAR[lower]
  if (irregular) return word[0] + irregular.slice(1)
  if (lower.endsWith('folk')) return word
  if (/(?:[lr])f$/.test(lower)) return `${word.slice(0, -1)}ves`
  if (/[^aeiou]y$/.test(lower)) return `${word.slice(0, -1)}ies`
  if (/(?:s|x|z|ch|sh)$/.test(lower)) return `${word}es`
  return `${word}s`
}

/**
 * A Stat Block name made plural for a Group's name: "Goblin" is "Goblins", "Wolf" "Wolves", "Swarm of Rats" "Swarms
 * of Rats". English rules good enough for monster names; the DM renames a Group whose name comes out wrong.
 */
export function pluralName(name: string): string {
  const of = / of /i.exec(name)
  const head = of ? name.slice(0, of.index) : name
  const tail = of ? name.slice(of.index) : ''
  const words = head.split(' ')
  words[words.length - 1] = pluralWord(words[words.length - 1])
  return words.join(' ') + tail
}

/**
 * A Group's name until the DM gives it one (ADR-0015): each of its members' Stat Block names once, in the order the
 * members come, plural when more than one member has it, joined as "Goblins & Wolves" or "Goblin, Wolves & Orc".
 */
export function defaultGroupName(memberStatBlockNames: string[]): string {
  const counts = new Map<string, number>()
  for (const name of memberStatBlockNames) counts.set(name, (counts.get(name) ?? 0) + 1)
  const names = [...counts].map(([name, count]) => (count > 1 ? pluralName(name) : name))
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} & ${names.at(-1)}`
}

/** What can be in a Group: of a list of Combatants (or rows) the ones with a `groupId`, monster Combatants only. */
export type GroupMember<C> = C extends { groupId?: unknown } ? C : never

/** The members of Group `groupId` among `items` (Combatants, their views or Start combat rows), in their order. */
export function groupMembers<C extends object>(items: C[], groupId: string): GroupMember<C>[] {
  return items.filter((c): c is GroupMember<C> => 'groupId' in c && c.groupId === groupId)
}

/** The Groups that still have two or more members among `items`; the others end (ADR-0015). */
export function groupsKept<G extends { id: string }>(groups: G[], items: object[]): G[] {
  return groups.filter((g) => groupMembers(items, g.id).length >= 2)
}

/** A Group as the DM sees it: its name (the DM's, else made from its Stat Blocks), initiative and members. */
export interface GroupSummary {
  id: string
  name: string
  defaultName: string
  initiative: number
  memberIds: string[]
}

/** Sums up Group `group` with `members` (in order), each named for the default name by `statBlockName`. */
export function groupSummary<M extends { id: string; initiative: number | null }>(group: CombatGroup, members: M[], statBlockName: (member: M) => string): GroupSummary {
  const defaultName = defaultGroupName(members.map(statBlockName))
  return { id: group.id, name: group.name ?? defaultName, defaultName, initiative: members[0]?.initiative ?? 0, memberIds: members.map((m) => m.id) }
}

/**
 * The turn order with each Group's members together, gathered at its first member. Whatever stood between them goes
 * right after the Group, keeping its order. The rest keep their order.
 */
export function keepGroupsTogether<C extends Combatant>(combatants: C[]): C[] {
  const placed = new Set<C>()
  const order: C[] = []
  for (const c of combatants) {
    if (placed.has(c)) continue
    const group = c.kind === 'monster' ? c.groupId : undefined
    const run = group ? groupMembers(combatants, group) : [c]
    for (const member of run) {
      order.push(member)
      placed.add(member)
    }
  }
  return order
}

/**
 * The turn order with Group `groupId` put back by its (shared) initiative, as one block: just after the last Combatant
 * that acts before its first member. The rest keep their order.
 */
export function placeGroupByInitiative<C extends Combatant>(combatants: C[], groupId: string): C[] {
  const members: C[] = groupMembers(combatants, groupId)
  if (members.length === 0) return combatants
  const rest = combatants.filter((c) => !members.includes(c))
  let at = 0
  rest.forEach((c, i) => {
    if (compareInitiative(c, members[0]) <= 0) at = i + 1
  })
  return [...rest.slice(0, at), ...members, ...rest.slice(at)]
}

/** The turn order with Combatant `id` moved to right after Group `groupId`'s last member. */
export function placeAfterGroup<C extends Combatant>(combatants: C[], groupId: string, id: string): C[] {
  const moved = combatants.find((c) => c.id === id)
  if (!moved) return combatants
  const rest = combatants.filter((c) => c !== moved)
  let last = -1
  rest.forEach((c, i) => {
    if (c.kind === 'monster' && c.groupId === groupId) last = i
  })
  return [...rest.slice(0, last + 1), moved, ...rest.slice(last + 1)]
}

/**
 * Tidies a Combat's Groups after a change: members of a Group that is gone leave it, a Group left with fewer than two
 * members ends, and each Group's members stand together (`keepGroupsTogether`).
 */
export function tidyGroups(combat: Pick<Combat, 'combatants' | 'groups'>) {
  const kept = groupsKept(combat.groups ?? [], combat.combatants)
  const keptIds = new Set(kept.map((g) => g.id))
  for (const c of combat.combatants) if (c.kind === 'monster' && c.groupId && !keptIds.has(c.groupId)) delete c.groupId
  if (kept.length) combat.groups = kept
  else delete combat.groups
  combat.combatants = keepGroupsTogether(combat.combatants)
}
