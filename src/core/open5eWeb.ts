/**
 * Importing whole documents from Open5e on the web (ADR-0021): listing the documents that hold creatures, and
 * downloading every page of one document's creatures from Open5e's v2 API. Fetching goes through an injected fetch,
 * so the main process passes Electron's `net.fetch` and tests pass recorded responses; nothing here writes the
 * Library. The records go through the Open5e converter like a file import.
 */
import { open5eDocumentName, OPEN5E_SITE, SRD_DOCUMENTS } from './converters/open5e'
import { isRecord } from './library'

/** What this module needs of fetch; `Response` fits it. */
export type Open5eFetch = (
  url: string,
  init?: { signal?: AbortSignal },
) => Promise<{ ok: boolean; status: number; statusText: string; json(): Promise<unknown> }>

/** An Open5e document that holds creatures, as the import dialog lists it. */
export interface Open5eDocument {
  key: string
  name: string
  publisher: string
  /** Short licence names, such as "CC-BY-4.0"; "" when Open5e names none. */
  licence: string
  creatureCount: number
  /** The `source` every Stat Block from this document gets, such as "SRD 5.1 · CC-BY-4.0, via Open5e". */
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

/** One page of a v2 list, or a clear error. Every URL carries `format=json`, or Open5e answers with its HTML view. */
async function fetchPage(fetch: Open5eFetch, url: string, signal?: AbortSignal): Promise<Page> {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  let response: Awaited<ReturnType<Open5eFetch>>
  let body: unknown
  try {
    response = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout })
    if (!response.ok) throw new Error(`Open5e answered ${response.status} ${response.statusText}`.trim())
    body = await response.json()
  } catch (error) {
    signal?.throwIfAborted()
    const message = (error as Error).message
    throw new Error(message.startsWith('Open5e answered') ? message : `Could not reach Open5e: ${message}`)
  }
  if (!isRecord(body) || typeof body.count !== 'number' || !Array.isArray(body.results)) throw new Error('Open5e answered with something that is not a list page')
  const next = typeof body.next === 'string' && body.next ? body.next : null
  if (next && !next.startsWith(`${OPEN5E_SITE}/`)) throw new Error(`Open5e sent a next page outside ${OPEN5E_SITE}`)
  return { count: body.count, next, results: body.results }
}

/** Every record of a v2 list, following `next` until it runs out. */
async function fetchAll(fetch: Open5eFetch, url: string, signal?: AbortSignal, onPage?: (loaded: number, total: number) => void): Promise<unknown[]> {
  const records: unknown[] = []
  let next: string | null = url
  for (let pages = 0; next; pages++) {
    if (pages >= MAX_PAGES) throw new Error('Open5e kept sending more pages')
    const page: Page = await fetchPage(fetch, next, signal)
    records.push(...page.results)
    onPage?.(records.length, page.count)
    next = page.next
  }
  return records
}

const creaturesUrl = (documentKey: string, limit: number) =>
  `${API}/creatures/?format=json&document__key=${encodeURIComponent(documentKey)}&limit=${limit}`

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

function licenceOf(document: Record<string, unknown>): string {
  const licences = Array.isArray(document.licenses) ? document.licenses.filter(isRecord) : []
  return licences
    .map((l) => SHORT_LICENCES[text(l.key)] ?? text(l.name))
    .filter(Boolean)
    .join(' / ')
}

/** The source text the web import gives a document's Stat Blocks: its name, licence and "via Open5e". */
export function open5eWebSource(document: { key: string; name: string; licence: string }): string {
  const name = open5eDocumentName(document) ?? document.key
  return `${name}${document.licence ? ` · ${document.licence}` : ''}, via Open5e`
}

function documentOrder(a: Open5eDocument, b: Open5eDocument): number {
  const rank = (d: Open5eDocument) => (FIRST_DOCUMENTS.includes(d.key) ? FIRST_DOCUMENTS.indexOf(d.key) : FIRST_DOCUMENTS.length)
  return rank(a) - rank(b) || a.name.localeCompare(b.name)
}

/**
 * Every Open5e document that holds creatures, with its creature count, publisher and licence: SRD 5.1 first, SRD 5.2
 * second, then the rest A-Z. Open5e's documents carry no creature count, so each is asked for one creature to read
 * the count, all at once.
 */
export async function listOpen5eDocuments(fetch: Open5eFetch, signal?: AbortSignal): Promise<Open5eDocument[]> {
  const records = (await fetchAll(fetch, `${API}/documents/?format=json`, signal)).filter(isRecord).filter((d) => text(d.key))
  const documents = await Promise.all(
    records.map(async (record): Promise<Open5eDocument> => {
      const key = text(record.key)
      const { count } = await fetchPage(fetch, creaturesUrl(key, 1), signal)
      const document = { key, name: text(record.name) || key, publisher: isRecord(record.publisher) ? text(record.publisher.name) : '', licence: licenceOf(record), creatureCount: count }
      return { ...document, source: open5eWebSource(document) }
    }),
  )
  return documents.filter((d) => d.creatureCount > 0).sort(documentOrder)
}

/**
 * All creature records of one document, page by page. `onProgress` hears how many have come in out of how many,
 * first with 0 of 0 before anything arrives. Any failed page fails the whole download, and aborting `signal` stops
 * it, so the caller either has every record or none (ADR-0021).
 */
export async function downloadOpen5eCreatures(
  fetch: Open5eFetch,
  documentKey: string,
  options: { signal?: AbortSignal; onProgress?: (loaded: number, total: number) => void } = {},
): Promise<unknown[]> {
  options.onProgress?.(0, 0)
  const records = await fetchAll(fetch, creaturesUrl(documentKey, PAGE_SIZE), options.signal, (loaded, total) => {
    options.onProgress?.(loaded, total)
    options.signal?.throwIfAborted()
  })
  return records
}
