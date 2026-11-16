import { FileDown, FileUp, Globe, ListChecks, X } from 'lucide-react'
import { useState } from 'react'
import { CONVERTERS } from '../../../core/converters'
import type { ImportReport } from '../../../core/converters/converter'
import type { LibraryView } from '../../../shared/api'
import { api } from '../api'
import { Open5eImportDialog } from './Open5eImportDialog'

type Outcome =
  | { kind: 'import'; format: string; report: ImportReport }
  | { kind: 'export'; format: string; path: string; count: number; notes: { label: string; message: string }[] }
  | { kind: 'error'; message: string }

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/**
 * Import into and export from the Library in outside formats (ADR-0011), one row per converter. Export takes the
 * whole Library, or the Stat Blocks the DM ticks while choosing.
 */
export function LibraryTransfer({
  onImported,
  chosen,
  onChoose,
  shownIds,
}: {
  /** Called with the Library as it is after an import. */
  onImported: (library: LibraryView) => void
  /** The ticked Stat Blocks while choosing which to export; null when not choosing. */
  chosen: Set<string> | null
  onChoose: (chosen: Set<string> | null) => void
  /** The Stat Blocks the search and filters show, for "Tick all shown"; ticks on hidden ones stay (ADR-0023). */
  shownIds: string[]
}) {
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [busy, setBusy] = useState(false)
  const [fromOpen5e, setFromOpen5e] = useState(false)

  const run = async (work: () => Promise<Outcome | null>) => {
    setBusy(true)
    try {
      const result = await work()
      if (result) setOutcome(result)
    } finally {
      setBusy(false)
    }
  }

  const importFrom = (format: string) =>
    run(async () => {
      const response = await api.importLibrary(format)
      if (!response.ok) return { kind: 'error', message: response.error }
      onImported(response.library)
      return response.report && { kind: 'import', format, report: response.report }
    })

  const exportTo = (format: string) =>
    run(async () => {
      const response = await api.exportLibrary(format, chosen ? [...chosen] : undefined)
      if (!response.ok) return { kind: 'error', message: response.error }
      if (!response.path) return null
      onChoose(null)
      return { kind: 'export', format, path: response.path, count: response.count, notes: response.notes }
    })

  const exportLabel = chosen ? `Export ${plural(chosen.size, 'chosen Stat Block')}` : 'Export the whole Library'

  return (
    <details className="small library-transfer">
      <summary>Import and export</summary>
      <div className="library-transfer-body">
        <label className="row">
          <input type="checkbox" checked={chosen !== null} onChange={(e) => onChoose(e.target.checked ? new Set() : null)} />
          <ListChecks size={14} /> Choose Stat Blocks to export
        </label>
        {chosen && (
          <div className="row">
            <button className="small" onClick={() => onChoose(new Set([...chosen, ...shownIds]))} title="Tick every Stat Block the search and filters show">
              Tick all shown
            </button>
          </div>
        )}
        <div className="row">
          <button
            className="small"
            disabled={busy}
            onClick={() => setFromOpen5e(true)}
            title="Download a whole Open5e document, such as the SRD 5.1, into the Library"
          >
            <Globe size={14} /> From Open5e…
          </button>
        </div>
        {CONVERTERS.map((converter) => (
          <div className="row" key={converter.id}>
            <span className="library-format">{converter.name}</span>
            <button className="small" disabled={busy} onClick={() => void importFrom(converter.id)} title={`Add the monsters in a ${converter.name} file to the Library`}>
              <FileDown size={14} /> Import…
            </button>
            <button className="small" disabled={busy || chosen?.size === 0} onClick={() => void exportTo(converter.id)} title={exportLabel}>
              <FileUp size={14} /> Export…
            </button>
          </div>
        ))}
        {outcome && <OutcomeNote outcome={outcome} onDismiss={() => setOutcome(null)} />}
      </div>
      {fromOpen5e && (
        <Open5eImportDialog
          onClose={() => setFromOpen5e(false)}
          onImported={(library, report, open5eDocument) => {
            onImported(library)
            setOutcome({ kind: 'import', format: `Open5e: ${open5eDocument.name}`, report })
            setFromOpen5e(false)
          }}
        />
      )}
    </details>
  )
}

function OutcomeNote({ outcome, onDismiss }: { outcome: Outcome; onDismiss: () => void }) {
  const dismiss = (
    <button className="small" onClick={onDismiss} aria-label="Dismiss">
      <X size={12} />
    </button>
  )
  if (outcome.kind === 'error')
    return (
      <div className="row">
        <span className="error">{outcome.message}</span>
        {dismiss}
      </div>
    )
  if (outcome.kind === 'export')
    return (
      <div className="library-report">
        <div className="row">
          <span>{`Exported ${plural(outcome.count, 'Stat Block')} to ${outcome.path}`}</span>
          {dismiss}
        </div>
        {outcome.notes.length > 0 && (
          <ul className="list compact">
            {outcome.notes.map((n, i) => (
              <li key={i}>
                <span>{n.label}</span>
                <span className="muted">{n.message}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    )
  const { added, skipped } = outcome.report
  const already = skipped.filter((s) => s.duplicate).length
  const sourcesAdded = skipped.filter((s) => s.duplicate === 'sourceAdded').length
  const otherSkips = skipped.length - already
  return (
    <div className="library-report">
      <div className="row">
        <span>
          {[
            `Imported ${plural(added.length, 'Stat Block')}`,
            already ? `${already} already in the Library${sourcesAdded ? ` (${plural(sourcesAdded, 'source')} added)` : ''}` : '',
            otherSkips ? `skipped ${otherSkips}` : '',
          ]
            .filter(Boolean)
            .join(', ')}
        </span>
        {dismiss}
      </div>
      <ul className="list compact">
        {added.map((a) => (
          <li key={`a${a.index}`}>
            <span>{a.name}</span>
            <span className="muted">{[a.name !== a.label ? `Added as a copy of ${a.label}` : '', ...a.notes].filter(Boolean).join('. ')}</span>
          </li>
        ))}
        {skipped.map((s) => (
          <li key={`s${s.index}`}>
            <span className={s.duplicate ? undefined : 'error'}>{s.label}</span>
            <span className="muted">{s.duplicate ? s.reason : `Skipped: ${s.reason}`}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
