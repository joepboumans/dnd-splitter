import { describe, expect, it } from 'vitest'
import { addFromProject, parseLibrary, projectIntake, type StatBlock } from './library'

// Opening a Project adds its Stat Blocks and Lair Actions to the Library (ADR-0036).
const goblin: StatBlock = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.' }
const library = (statBlocks: unknown[], extra: object = {}) => JSON.stringify({ schemaVersion: 1, statBlocks, ...extra })
const statBlocksOf = (json: string) => {
  const parsed = parseLibrary(json)
  if (!parsed.ok) throw new Error(parsed.error)
  return parsed.statBlocks
}
const SOURCE = 'Project · Crypt'

describe('projectIntake', () => {
  it('skips a Stat Block identical to a Library one and adds a new one with the Project as its Source', () => {
    const json = library([{ ...goblin, source: 'SRD 5.1', image: 'images/goblin.webp' }])
    const zaso: StatBlock = { id: 'zaso', name: 'Zaso Bogheart', size: 'medium', ac: 13, hp: 40, speed: '30 ft.', image: 'images/token-image-1.webp' }

    const intake = projectIntake(json, 'Crypt', { statBlocks: [goblin, zaso], lairActions: [] })

    expect(intake.clashes).toEqual([])
    expect(intake.add.statBlocks).toEqual([{ ...zaso, source: SOURCE }])
    const after = addFromProject(json, intake.add)
    expect(after.added).toBe(1)
    expect(statBlocksOf(after.json).map((s) => [s.name, s.source, s.image])).toEqual([
      ['Goblin', 'SRD 5.1', 'images/goblin.webp'],
      ['Zaso Bogheart', SOURCE, 'images/token-image-1.webp'],
    ])
  })
})

describe('untrusted Project data', () => {
  it('skips a Stat Block or lair action list loading would refuse, and still adds the rest', () => {
    const zaso: StatBlock = { id: 'zaso', name: 'Zaso Bogheart', size: 'medium', ac: 13, hp: 40, speed: '30 ft.' }
    const bad = [{ ...zaso, id: 'x', name: 42 }, { ...zaso, id: 'y', hp: 'lots' }] as unknown as StatBlock[]
    const badLairs = [{ name: 7, actions: [] }, { name: 'Mire', actions: [{ name: 'Sink' }] }] as unknown as { name: string; actions: { name: string; text: string }[] }[]
    const bog = { name: 'Bog', actions: [{ name: 'Mire', text: 'Difficult terrain.' }] }

    const intake = projectIntake(library([goblin]), 'Crypt', { statBlocks: [...bad, zaso], lairActions: [...badLairs, bog] })

    expect(intake.add.statBlocks.map((s) => s.name)).toEqual(['Zaso Bogheart'])
    expect(intake.add.lairActions).toEqual([{ ...bog, source: SOURCE }])
  })

  it('keeps only the Lair Actions fields, so a Project cannot slip an id or other fields into the Library', () => {
    const json = library([], { lairActions: [{ id: 'crypt', name: 'Crypt', actions: [{ name: 'Wail', text: 'DC 13.' }] }] })
    const sneaky = { name: 'Crypt', actions: [{ name: 'Wail', text: 'DC 15.', extra: 1 }], id: 'hack', homebrew: true }

    const { clashes } = projectIntake(json, 'Crypt', { statBlocks: [], lairActions: [sneaky] })

    expect(clashes.map((c) => c.project)).toEqual([{ name: 'Crypt', actions: [{ name: 'Wail', text: 'DC 15.' }], source: SOURCE }])
  })
})

describe('Resolve duplicates', () => {
  const homebrew: StatBlock = { ...goblin, id: 'goblin', hp: 12 }
  const json = library([goblin])

  it('finds a clash for a different Stat Block under a Library name, also when the Library has it as "(copy)"', () => {
    const intake = projectIntake(library([{ ...goblin, name: 'Goblin (copy)' }]), 'Crypt', { statBlocks: [homebrew], lairActions: [] })

    expect(intake.add.statBlocks).toEqual([])
    expect(intake.clashes).toEqual([{ kind: 'statBlock', library: { ...goblin, name: 'Goblin (copy)' }, project: { ...homebrew, source: SOURCE } }])
  })

  it('Keep both adds it as "Name (copy)", and opening the Project again finds nothing', () => {
    const { clashes } = projectIntake(json, 'Crypt', { statBlocks: [homebrew], lairActions: [] })

    const after = addFromProject(json, { statBlocks: [], lairActions: [] }, [{ clash: clashes[0]!, choice: 'keepBoth' }])

    expect(statBlocksOf(after.json).map((s) => [s.id, s.name, s.hp])).toEqual([
      ['goblin', 'Goblin', 7],
      ['goblin-copy', 'Goblin (copy)', 12],
    ])
    expect(projectIntake(after.json, 'Crypt', { statBlocks: [homebrew], lairActions: [] })).toEqual({ add: { statBlocks: [], lairActions: [] }, clashes: [] })
  })

  it("Replace the Library's keeps its id and name; Skip changes nothing", () => {
    const { clashes } = projectIntake(library([{ ...goblin, image: 'images/goblin.webp', homebrew: true }]), 'Crypt', { statBlocks: [{ ...homebrew, name: 'GOBLIN' }], lairActions: [] })
    const start = library([{ ...goblin, image: 'images/goblin.webp', homebrew: true }])

    const replaced = addFromProject(start, { statBlocks: [], lairActions: [] }, [{ clash: clashes[0]!, choice: 'replace' }])
    const skipped = addFromProject(start, { statBlocks: [], lairActions: [] }, [{ clash: clashes[0]!, choice: 'skip' }])

    expect(JSON.parse(replaced.json).statBlocks).toEqual([{ ...goblin, hp: 12, image: 'images/goblin.webp', source: SOURCE, homebrew: true }])
    expect(replaced.added).toBe(1)
    expect(skipped.added).toBe(0)
    expect(statBlocksOf(skipped.json)).toEqual(statBlocksOf(start))
  })

  it('shows one clash for the same Stat Block on several Tokens', () => {
    const intake = projectIntake(json, 'Crypt', { statBlocks: [homebrew, { ...homebrew, id: 'goblin-2' }], lairActions: [] })

    expect(intake.clashes).toHaveLength(1)
  })
})

describe('Lair Actions from a Project', () => {
  const crypt = { name: 'Haunted Crypt', actions: [{ name: 'Wail', text: 'Each creature makes a DC 13 Wis save.' }] }

  it('adds a new list with the Source, skips an identical one, and skips a Stat Block’s own lair actions', () => {
    const dragon: StatBlock = { ...goblin, id: 'dragon', name: 'Dragon', lairActions: [{ name: 'Tremor', text: 'The ground shakes.' }] }
    const json = library([dragon], { lairActions: [{ id: 'crypt', ...crypt }] })
    const swamp = { name: 'Bog', actions: [{ name: 'Mire', text: 'Difficult terrain.' }] }

    const intake = projectIntake(json, 'Crypt', { statBlocks: [], lairActions: [crypt, { name: 'Dragon', actions: [{ name: 'Tremor', text: 'The ground shakes.' }] }, swamp] })

    expect(intake).toEqual({ add: { statBlocks: [], lairActions: [{ ...swamp, source: SOURCE }] }, clashes: [] })
    const after = addFromProject(json, intake.add)
    expect(JSON.parse(after.json).lairActions).toEqual([
      { id: 'crypt', ...crypt },
      { id: 'bog', ...swamp, source: SOURCE },
    ])
  })

  it('a different list under a Library name clashes; Keep both adds it as a copy that is not raised again', () => {
    const json = library([], { lairActions: [{ id: 'crypt', ...crypt }] })
    const changed = { ...crypt, actions: [{ name: 'Wail', text: 'DC 15 now.' }] }

    const { clashes } = projectIntake(json, 'Crypt', { statBlocks: [], lairActions: [changed] })
    expect(clashes).toEqual([{ kind: 'lairActions', library: { id: 'crypt', ...crypt }, project: { ...changed, source: SOURCE } }])

    const after = addFromProject(json, { statBlocks: [], lairActions: [] }, [{ clash: clashes[0]!, choice: 'keepBoth' }])
    expect(JSON.parse(after.json).lairActions.map((l: { id: string; name: string }) => [l.id, l.name])).toEqual([
      ['crypt', 'Haunted Crypt'],
      ['haunted-crypt-copy', 'Haunted Crypt (copy)'],
    ])
    expect(projectIntake(after.json, 'Crypt', { statBlocks: [], lairActions: [changed] }).clashes).toEqual([])
  })
})

describe('projectIntake speed', () => {
  it('checks 150 Project Stat Blocks against 1500 Library ones well under 100 ms', () => {
    const big = (i: number, extra: object = {}): StatBlock => ({
      ...goblin,
      id: `m${i}`,
      name: `Monster ${i}`,
      type: 'humanoid (goblinoid), neutral evil',
      abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 },
      skills: { Stealth: 6 },
      senses: 'darkvision 60 ft., passive Perception 9',
      actions: Array.from({ length: 6 }, (_, a) => ({ name: `Attack ${a}`, text: `Melee Weapon Attack: +4 to hit, reach 5 ft. Hit: ${a + 5} (1d6 + 2) slashing damage. `.repeat(3) })),
      traits: [{ name: 'Nimble Escape', text: 'Disengage or Hide as a bonus action.' }],
      ...extra,
    })
    const json = library(Array.from({ length: 1500 }, (_, i) => big(i)))
    // A third identical, a third clashing, a third new.
    const project = Array.from({ length: 150 }, (_, i) => (i % 3 === 0 ? big(i) : i % 3 === 1 ? big(i, { hp: 99 }) : big(i + 5000)))

    // The fastest of five, so a busy machine (tests run in parallel) does not fail it.
    let ms = Infinity
    let intake = projectIntake(json, 'Crypt', { statBlocks: project, lairActions: [] })
    for (let run = 0; run < 5; run++) {
      const start = performance.now()
      intake = projectIntake(json, 'Crypt', { statBlocks: project, lairActions: [] })
      ms = Math.min(ms, performance.now() - start)
    }

    expect([intake.add.statBlocks.length, intake.clashes.length]).toEqual([50, 50])
    console.log(`projectIntake: 150 against 1500 in ${ms.toFixed(1)} ms`)
    expect(ms).toBeLessThan(100)
  })
})
