/**
 * Importing whole documents from Open5e on the web (ADR-0021): listing the documents that hold creatures or spells
 * (ADR-0028), and downloading every page of one document's creatures or spells from Open5e's v2 API. Fetching goes through an injected fetch,
 * so the main process passes Electron's `net.fetch` and tests pass recorded responses; nothing here writes the
 * Library. The records go through the Open5e converter like a file import.
 */
import { open5eDocumentName, OPEN5E_SITE, SRD_DOCUMENTS } from './converters/open5e'
import { isRecord } from './library'

/**
 * The fetch the app downloads with, injected so the main process passes Electron's `net.fetch` and tests pass
 * recorded responses. Open5e downloads and Token Image downloads (ADR-0012) both go through it.
 */
export type FetchImpl = (url: string, init?: { signal?: AbortSignal }) => Promise<Response>

/** How far an Open5e download has got: creatures or spells in so far, out of how many (0 of 0 before the first page). */
export interface Open5eProgress {
  loaded: number
  total: number
}

/** Cancelling and following a download: aborting `signal` stops it, and `onProgress` hears after each page. */
export interface Open5eDownloadOptions {
  signal?: AbortSignal
  onProgress?: (progress: Open5eProgress) => void
}

/** What the web import brings in from a document: its creatures as Stat Blocks, or its spells as Spells (ADR-0028). */
export type Open5eContent = 'creatures' | 'spells'

/** An Open5e document that holds creatures or spells, as the import dialog lists it. */
export interface Open5eDocument {
  key: string
  name: string
  publisher: string
  /** Short licence names, such as "CC-BY-4.0"; "" when Open5e names none. */
  licence: string
  creatureCount: number
  spellCount: number
  /** The `source` every Stat Block and Spell from this document gets, such as "SRD 5.1 · CC-BY-4.0, via Open5e". */
  source: string
}

const API = `${OPEN5E_SITE}/v2`
/** Creatures per page: small enough that progress moves, large enough that the SRD takes a few requests. */
const PAGE_SIZE = 100
/** Each request gives up after this long, so a dead connection never hangs the dialog. */
const REQUEST_TIMEOUT_MS = 30_000
/** A guard against a `next` link that never ends. */
const MAX_PAGES = 200

/** The SRDs come first, in this order; the sample Library and the spell areas are 5.1 (ADR-0021). */
const FIRST_DOCUMENTS = SRD_DOCUMENTS.map((srd) => srd.key)

const SHORT_LICENCES: Record<string, string> = { 'cc-by-40': 'CC-BY-4.0', ogl10a: 'OGL 1.0a' }

interface Page {
  count: number
  next: string | null
  results: unknown[]
}

/**
 * Waits for one step of a request, turning a network failure into "Could not reach Open5e"; a cancel stays a cancel.
 */
async function reaching<T>(step: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  try {
    return await step()
  } catch (error) {
    signal?.throwIfAborted()
    throw new Error(`Could not reach Open5e: ${(error as Error).message}`, { cause: error })
  }
}

/** One page of a v2 list, or a clear error. Every URL carries `format=json`, or Open5e answers with its HTML view. */
async function fetchPage(fetch: FetchImpl, url: string, signal?: AbortSignal): Promise<Page> {
  signal?.throwIfAborted()
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  const response = await reaching(() => fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout }), signal)
  if (!response.ok) throw new Error(`Open5e answered ${response.status} ${response.statusText}`.trim())
  const body: unknown = await reaching(() => response.json(), signal)
  if (!isRecord(body) || typeof body.count !== 'number' || !Array.isArray(body.results)) throw new Error('Open5e answered with something that is not a list page')
  const next = typeof body.next === 'string' && body.next ? body.next : null
  if (next && !next.startsWith(`${OPEN5E_SITE}/`)) throw new Error(`Open5e sent a next page outside ${OPEN5E_SITE}`)
  return { count: body.count, next, results: body.results }
}

/** Every record of a v2 list, following `next` until it runs out. */
async function fetchAll(fetch: FetchImpl, url: string, { signal, onProgress }: Open5eDownloadOptions = {}): Promise<unknown[]> {
  const records: unknown[] = []
  let next: string | null = url
  for (let pages = 0; next; pages++) {
    if (pages >= MAX_PAGES) throw new Error('Open5e kept sending more pages')
    const page: Page = await fetchPage(fetch, next, signal)
    // A page that arrives after a cancel is dropped unheard, so no progress outlives its download.
    signal?.throwIfAborted()
    records.push(...page.results)
    onProgress?.({ loaded: records.length, total: page.count })
    next = page.next
  }
  return records
}

/** `work` on every item, at most `limit` at a time, the results in the items' order. */
async function mapLimited<T, R>(items: readonly T[], limit: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let nextIndex = 0
  const worker = async () => {
    while (nextIndex < items.length) {
      const index = nextIndex++
      results[index] = await work(items[index]!)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return results
}

const listUrl = (content: Open5eContent, documentKey: string, limit: number) =>
  `${API}/${content}/?format=json&document__key=${encodeURIComponent(documentKey)}&limit=${limit}`

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

function licenceOf(open5eDocument: Record<string, unknown>): string {
  const licences = Array.isArray(open5eDocument.licenses) ? open5eDocument.licenses.filter(isRecord) : []
  return licences
    .map((l) => SHORT_LICENCES[text(l.key)] ?? text(l.name))
    .filter(Boolean)
    .join(' / ')
}

/** The source text the web import gives a document's Stat Blocks: its name, licence and "via Open5e". */
export function open5eWebSource(open5eDocument: { key: string; name: string; licence: string }): string {
  const name = open5eDocumentName(open5eDocument) ?? open5eDocument.key
  return `${name}${open5eDocument.licence ? ` · ${open5eDocument.licence}` : ''}, via Open5e`
}

function documentOrder(a: Open5eDocument, b: Open5eDocument): number {
  const rank = (d: Open5eDocument) => (FIRST_DOCUMENTS.includes(d.key) ? FIRST_DOCUMENTS.indexOf(d.key) : FIRST_DOCUMENTS.length)
  return rank(a) - rank(b) || a.name.localeCompare(b.name)
}

/** How many documents are counted at once while listing, so two dozen documents are not two dozen requests at once. */
const COUNT_REQUESTS_AT_ONCE = 6

/**
 * Every Open5e document that holds creatures or spells, with both counts, publisher and licence: SRD 5.1 first,
 * SRD 5.2 second, then the rest A-Z. Open5e's documents carry no counts, so each is asked for one creature and one
 * spell to read them, a few documents at a time.
 */
export async function listOpen5eDocuments(fetch: FetchImpl): Promise<Open5eDocument[]> {
  const records = (await fetchAll(fetch, `${API}/documents/?format=json`)).filter(isRecord).filter((d) => text(d.key))
  const documents = await mapLimited(records, COUNT_REQUESTS_AT_ONCE, async (record): Promise<Open5eDocument> => {
    const key = text(record.key)
    const creatureCount = (await fetchPage(fetch, listUrl('creatures', key, 1))).count
    const spellCount = (await fetchPage(fetch, listUrl('spells', key, 1))).count
    const doc = { key, name: text(record.name) || key, publisher: isRecord(record.publisher) ? text(record.publisher.name) : '', licence: licenceOf(record), creatureCount, spellCount }
    return { ...doc, source: open5eWebSource(doc) }
  })
  return documents.filter((d) => d.creatureCount > 0 || d.spellCount > 0).sort(documentOrder)
}

/**
 * All creature (or spell) records of one document, page by page. `onProgress` hears how many have come in out of how
 * many, first with 0 of 0 before anything arrives. Any failed page fails the whole download, and aborting `signal`
 * stops it, so the caller either has every record or none (ADR-0021).
 */
export async function downloadOpen5e(fetch: FetchImpl, content: Open5eContent, documentKey: string, options: Open5eDownloadOptions = {}): Promise<unknown[]> {
  options.onProgress?.({ loaded: 0, total: 0 })
  return fetchAll(fetch, listUrl(content, documentKey, PAGE_SIZE), options)
}

/** All creature records of one document, as `downloadOpen5e` gives them. */
export const downloadOpen5eCreatures = (fetch: FetchImpl, documentKey: string, options: Open5eDownloadOptions = {}) => downloadOpen5e(fetch, 'creatures', documentKey, options)

/** All spell records of one document (ADR-0028), as `downloadOpen5e` gives them. */
export const downloadOpen5eSpells = (fetch: FetchImpl, documentKey: string, options: Open5eDownloadOptions = {}) => downloadOpen5e(fetch, 'spells', documentKey, options)
