import { describe, expect, it } from 'vitest'
import { aboleth, CC_BY, creaturePage, documentRecord, emberImp, OGL, recordedOpen5e } from './converters/open5eV2Fixtures'
import { downloadOpen5eCreatures, downloadOpen5eSpells, listOpen5eDocuments, open5eWebSource } from './open5eWeb'

const API = 'https://api.open5e.com/v2'
const documentsPage2 = `${API}/documents/?format=json&page=2`
const countUrl = (key: string) => `${API}/creatures/?format=json&document__key=${key}&limit=1`
const pageUrl = (key: string) => `${API}/creatures/?format=json&document__key=${key}&limit=100`
const spellCountUrl = (key: string) => `${API}/spells/?format=json&document__key=${key}&limit=1`
const spellPageUrl = (key: string) => `${API}/spells/?format=json&document__key=${key}&limit=100`

const srd51 = documentRecord('srd-2014', 'System Reference Document 5.1', 'Wizards of the Coast', [CC_BY])
const srd52 = documentRecord('srd-2024', 'System Reference Document 5.2', 'Wizards of the Coast', [CC_BY])
const codex = documentRecord('ccdx', 'Creature Codex', 'Kobold Press', [OGL])
const adventures = documentRecord('a5e-ag', "Adventurer's Guide", 'EN Publishing', [{ key: 'other', name: 'Some Licence' }])
const bestiary = documentRecord('bfrd', 'Black Flag Roleplaying Reference Document', 'Kobold Press', [])

/** A spell record as `/v2/spells/` gives it; only the count matters while listing. */
const spellRecord = { key: 'srd_fireball', name: 'Fireball', casting_time: 'action', shape_type: 'sphere', shape_size: 20, shape_size_unit: 'feet', desc: '' }

/**
 * Recorded answers: documents over two pages, SRD 5.2 before 5.1, a document with spells but no creatures, and one with
 * neither.
 */
const recorded = {
  [`${API}/documents/?format=json`]: creaturePage([srd52, codex, adventures], 5, documentsPage2),
  [documentsPage2]: creaturePage([bestiary, srd51], 5),
  [countUrl('srd-2014')]: creaturePage([aboleth], 325, `${countUrl('srd-2014')}&page=2`),
  [countUrl('srd-2024')]: creaturePage([aboleth], 331, `${countUrl('srd-2024')}&page=2`),
  [countUrl('ccdx')]: creaturePage([aboleth], 2, `${countUrl('ccdx')}&page=2`),
  [countUrl('a5e-ag')]: creaturePage([], 0),
  [countUrl('bfrd')]: creaturePage([], 0),
  [spellCountUrl('srd-2014')]: creaturePage([spellRecord], 319, `${spellCountUrl('srd-2014')}&page=2`),
  [spellCountUrl('srd-2024')]: creaturePage([spellRecord], 339, `${spellCountUrl('srd-2024')}&page=2`),
  [spellCountUrl('ccdx')]: creaturePage([], 0),
  [spellCountUrl('a5e-ag')]: creaturePage([spellRecord], 371, `${spellCountUrl('a5e-ag')}&page=2`),
  [spellCountUrl('bfrd')]: creaturePage([], 0),
}

describe('listing Open5e documents (ADR-0021)', () => {
  it('lists every document holding creatures or spells (#124): SRD 5.1 first, SRD 5.2 second, then the rest A-Z', async () => {
    const open5e = recordedOpen5e(recorded)

    const documents = await listOpen5eDocuments(open5e.fetch)

    expect(documents).toEqual([
      { key: 'srd-2014', name: 'System Reference Document 5.1', publisher: 'Wizards of the Coast', licence: 'CC-BY-4.0', creatureCount: 325, spellCount: 319, source: 'SRD 5.1 · CC-BY-4.0, via Open5e' },
      { key: 'srd-2024', name: 'System Reference Document 5.2', publisher: 'Wizards of the Coast', licence: 'CC-BY-4.0', creatureCount: 331, spellCount: 339, source: 'SRD 5.2 · CC-BY-4.0, via Open5e' },
      { key: 'a5e-ag', name: "Adventurer's Guide", publisher: 'EN Publishing', licence: 'Some Licence', creatureCount: 0, spellCount: 371, source: "Adventurer's Guide · Some Licence, via Open5e" },
      { key: 'ccdx', name: 'Creature Codex', publisher: 'Kobold Press', licence: 'OGL 1.0a', creatureCount: 2, spellCount: 0, source: 'Creature Codex · OGL 1.0a, via Open5e' },
    ])
    expect(open5e.requests.every((url) => url.includes('format=json'))).toBe(true)
  })

  it('asks for at most six creature counts at a time', async () => {
    const many = Array.from({ length: 20 }, (_, i) => documentRecord(`doc-${i}`, `Document ${i}`, 'Someone', [OGL]))
    const answers: Record<string, unknown> = { [`${API}/documents/?format=json`]: creaturePage(many, many.length) }
    for (const d of many) answers[countUrl(d.key)] = creaturePage([aboleth], 1)
    for (const d of many) answers[spellCountUrl(d.key)] = creaturePage([], 0)
    const open5e = recordedOpen5e(answers)
    let inFlight = 0
    let most = 0
    const slowFetch: typeof open5e.fetch = async (url, init) => {
      most = Math.max(most, ++inFlight)
      await new Promise((resolve) => setTimeout(resolve, 1))
      inFlight--
      return open5e.fetch(url, init)
    }

    const documents = await listOpen5eDocuments(slowFetch)

    expect(documents).toHaveLength(20)
    expect(most).toBe(6)
  })

  it('fails with a message saying Open5e could not be reached', async () => {
    const offline = async () => {
      throw new TypeError('fetch failed')
    }
    await expect(listOpen5eDocuments(offline)).rejects.toThrow('Could not reach Open5e: fetch failed')
    await expect(listOpen5eDocuments(recordedOpen5e({ [`${API}/documents/?format=json`]: creaturePage([codex], 1) }).fetch)).rejects.toThrow(/Open5e answered 404/)
  })
})

describe('downloading a document from Open5e (ADR-0021)', () => {
  const page2 = `${API}/creatures/?format=json&document__key=srd-2014&limit=100&page=2`
  const twoPages = {
    [pageUrl('srd-2014')]: creaturePage([aboleth, emberImp], 3, page2),
    [page2]: creaturePage([{ ...emberImp, key: 'srd_ember-imp-2', name: 'Ember Imp II' }], 3),
  }

  it('walks every page and reports progress after each one', async () => {
    const progress: [number, number][] = []

    const records = await downloadOpen5eCreatures(recordedOpen5e(twoPages).fetch, 'srd-2014', { onProgress: ({ loaded, total }) => progress.push([loaded, total]) })

    expect(records.map((r) => (r as { name: string }).name)).toEqual(['Aboleth', 'Ember Imp', 'Ember Imp II'])
    expect(progress).toEqual([
      [0, 0],
      [2, 3],
      [3, 3],
    ])
  })

  it('fails as a whole when a page fails', async () => {
    const { [page2]: _, ...firstPageOnly } = twoPages
    await expect(downloadOpen5eCreatures(recordedOpen5e(firstPageOnly).fetch, 'srd-2014')).rejects.toThrow('Open5e answered 404 Not Found')
  })

  it('stops when cancelled', async () => {
    const cancel = new AbortController()
    const open5e = recordedOpen5e(twoPages)

    const download = downloadOpen5eCreatures(open5e.fetch, 'srd-2014', { signal: cancel.signal, onProgress: ({ loaded }) => loaded > 0 && cancel.abort() })

    await expect(download).rejects.toThrow()
    expect(open5e.requests).toEqual([pageUrl('srd-2014')])
  })

  it('reports no progress for a page that arrives after a cancel', async () => {
    const cancel = new AbortController()
    const open5e = recordedOpen5e(twoPages)
    const progress: number[] = []
    // Cancelled while page 2 is on its way: the page still comes in, but nothing more is heard of it.
    const cancelDuringPage2: typeof open5e.fetch = async (url, init) => {
      const response = await open5e.fetch(url, init)
      if (url === page2) cancel.abort()
      return response
    }

    const download = downloadOpen5eCreatures(cancelDuringPage2, 'srd-2014', { signal: cancel.signal, onProgress: ({ loaded }) => progress.push(loaded) })

    await expect(download).rejects.toThrow()
    expect(progress).toEqual([0, 2])
  })

  it('refuses a next link that leaves Open5e', async () => {
    const open5e = recordedOpen5e({ [pageUrl('srd-2014')]: creaturePage([aboleth], 2, 'https://example.com/more') })
    await expect(downloadOpen5eCreatures(open5e.fetch, 'srd-2014')).rejects.toThrow('Open5e sent a next page outside https://api.open5e.com')
    expect(open5e.requests).toEqual([pageUrl('srd-2014')])
  })

  it("downloads a document's spells the same way (#124)", async () => {
    const records = await downloadOpen5eSpells(recordedOpen5e({ [spellPageUrl('srd-2024')]: creaturePage([spellRecord], 1) }).fetch, 'srd-2024')
    expect(records).toEqual([spellRecord])
  })

  it('names the source with the licence, as the web import gives every Stat Block', () => {
    expect(open5eWebSource({ key: 'srd-2014', name: 'System Reference Document 5.1', licence: 'CC-BY-4.0' })).toBe('SRD 5.1 · CC-BY-4.0, via Open5e')
    expect(open5eWebSource({ key: 'x', name: 'Tome of Beasts', licence: '' })).toBe('Tome of Beasts, via Open5e')
  })
})
