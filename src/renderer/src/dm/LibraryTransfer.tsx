import { FileArrowDownIcon, FileArrowUpIcon, FolderOpenIcon, GlobeIcon, ListChecksIcon, XIcon } from '@phosphor-icons/react'
import { useEffect, useState, type ReactNode } from 'react'
import { CONVERTERS } from '../../../core/converters'
import type { FileImportReport, ImportReport } from '../../../core/converters/converter'
import type { LibraryView } from '../../../shared/api'
import { api } from '../api'
import { addedLine, importSummary, isNoArea, plural } from './importReport'
import { Open5eImportDialog } from './Open5eImportDialog'

type Outcome =
  | { kind: 'import'; files: FileImportReport[] }
  | { kind: 'export'; format: string; path: string; count: number; spellCount: number; notes: { label: string; message: string }[] }
  | { kind: 'error'; message: string }

const folderName = (folder: string) => folder.split(/[\\/]/).filter(Boolean).pop() ?? folder

/** The Library folder, which every Project shares (ADR-0011): its name, and the button that picks another. */
export const LibraryFolder = ({ folder, onChoose, children }: { folder: string | null; onChoose: () => void; children: ReactNode }) => (
  <div className="row">
    <span className="muted small library-folder" title={folder ?? undefined}>
      {folder ? `Library folder: ${folderName(folder)}` : 'Loading…'}
    </span>
    {children}
    <button className="icon" aria-label="Choose Library folder" title="Choose another Library folder" onClick={onChoose}>
      <FolderOpenIcon size={16} />
    </button>
  </div>
)

/**
 * Import into and export from the Library in outside formats (ADR-0011), one row per converter. Export takes the
 * whole Library, Spells included (ADR-0028), or the Stat Blocks the DM ticks in their section of the Vault (ADR-0023).
 */
export function LibraryTransfer({
  onImported,
  chosen,
  onChoose,
  onExported,
}: {
  /** Called with the Library as it is after an import. */
  onImported: (library: LibraryView) => void
  /** The ticked Stat Blocks while choosing which to export; null when not choosing. */
  chosen: ReadonlySet<string> | null
  /** Goes to the Stat Blocks to tick them, or stops choosing. */
  onChoose: (on: boolean) => void
  /** An export was written. */
  onExported: () => void
}) {
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [busy, setBusy] = useState(false)
  /** How many files the import under way is reading, once the DM has picked them (ADR-0020). */
  const [importing, setImporting] = useState<number | null>(null)
  const [fromOpen5e, setFromOpen5e] = useState(false)

  useEffect(() => api.onImportFilesPicked(setImporting), [])

  const run = async (work: () => Promise<Outcome | null>) => {
    setBusy(true)
    try {
      const result = await work()
      if (result) setOutcome(result)
    } finally {
      setBusy(false)
      setImporting(null)
    }
  }

  const importFrom = (format: string) =>
    run(async () => {
      const response = await api.importLibrary(format)
      if (!response.ok) return { kind: 'error', message: response.error }
      onImported(response.library)
      return response.files && { kind: 'import', files: response.files }
    })

  const exportTo = (format: string) =>
    run(async () => {
      const response = await api.exportLibrary(format, chosen ? [...chosen] : undefined)
      if (!response.ok) return { kind: 'error', message: response.error }
      if (!response.path) return null
      onExported()
      return { kind: 'export', format, path: response.path, count: response.count, spellCount: response.spellCount, notes: response.notes }
    })

  const exportLabel = chosen ? `Export ${plural(chosen.size, 'chosen Stat Block')}` : 'Export the whole Library'

  return (
    <>
      <div className="small library-transfer">
        <div className="row wrap">
          <button className="small toggle" aria-pressed={!!chosen} onClick={() => onChoose(!chosen)} title={chosen ? 'Export the whole Library again' : 'Tick the Stat Blocks to export, in their section'}>
            <ListChecksIcon size={14} /> Choose Stat Blocks
          </button>
          {chosen && (
            <button className="small" onClick={() => onChoose(true)} title="Back to the Stat Blocks, to tick more or fewer">
              {`${chosen.size} chosen…`}
            </button>
          )}
        </div>
        <div className="row">
          <button
            className="small"
            disabled={busy}
            onClick={() => setFromOpen5e(true)}
            title="Download a whole Open5e document's creatures or spells, such as the SRD 5.1, into the Library"
          >
            <GlobeIcon size={14} /> From Open5e…
          </button>
        </div>
        {CONVERTERS.map((converter) => (
          <div className="row" key={converter.id}>
            <span className="library-format">{converter.name}</span>
            <button className="small" disabled={busy} onClick={() => void importFrom(converter.id)} title={`Add the monsters and spells in a ${converter.name} file to the Library`}>
              <FileArrowDownIcon size={14} /> Import…
            </button>
            <button className="small" disabled={busy || chosen?.size === 0} onClick={() => void exportTo(converter.id)} title={exportLabel}>
              <FileArrowUpIcon size={14} /> Export…
            </button>
          </div>
        ))}
        {importing !== null && <span className="muted">{`Importing ${plural(importing, 'file')}…`}</span>}
        {outcome && <OutcomeNote outcome={outcome} onDismiss={() => setOutcome(null)} />}
      </div>
      {fromOpen5e && (
        <Open5eImportDialog
          onClose={() => setFromOpen5e(false)}
          onImported={(library, report, open5eDocument, content) => {
            onImported(library)
            const name = `Open5e: ${open5eDocument.name}${content === 'spells' ? ' spells' : ''}`
            setOutcome({ kind: 'import', files: [{ name, ok: true, report }] })
            setFromOpen5e(false)
          }}
        />
      )}
    </>
  )
}

function OutcomeNote({ outcome, onDismiss }: { outcome: Outcome; onDismiss: () => void }) {
  const dismiss = (
    <button className="icon small" onClick={onDismiss} aria-label="Dismiss">
      <XIcon size={12} />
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
          <span>{`Exported ${plural(outcome.count, 'Stat Block')}${outcome.spellCount ? ` and ${plural(outcome.spellCount, 'Spell')}` : ''} to ${outcome.path}`}</span>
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
  const { files } = outcome
  const summary = importSummary(files)
  // Files that failed come first and start open; with a single file its list shows straight away (ADR-0020).
  const ordered = [...files.filter((f) => !f.ok), ...files.filter((f) => f.ok)]
  return (
    <div className="library-report">
      <div className="row">
        <span>{summary.line}</span>
        {dismiss}
      </div>
      {summary.noArea.length > 0 && (
        // Spells without an area are listed apart, closed, so a bulk import's many do not bury the rest (ADR-0028).
        <details className="library-report-file">
          <summary>{`${summary.noArea.length} skipped: no area`}</summary>
          <ul className="list compact" aria-label="Spells skipped for having no area">
            {summary.noArea.map((name, i) => (
              <li key={i}>
                <span>{name}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {ordered.map((f, i) => (
        <details key={`${i} ${f.name}`} className="library-report-file" open={!f.ok || files.length === 1}>
          <summary className={f.ok ? undefined : 'error'}>{f.ok ? `${f.name}: ${addedLine(f.report.added)} added` : `${f.name}: not imported`}</summary>
          {f.ok ? <EntryList report={f.report} /> : <span className="error">{f.error}</span>}
        </details>
      ))}
    </div>
  )
}

/** One file's per-entry list: what was added, and why the rest was skipped. */
function EntryList({ report: { added, skipped } }: { report: ImportReport }) {
  return (
    <ul className="list compact">
      {added.map((a) => (
        <li key={`a${a.index}`}>
          <span>{a.name}</span>
          <span className="muted">{[a.name !== a.label ? `Added as a copy of ${a.label}` : '', ...a.notes].filter(Boolean).join('. ')}</span>
        </li>
      ))}
      {skipped
        .filter((s) => !isNoArea(s))
        .map((s) => (
          <li key={`s${s.index}`}>
            <span className={s.duplicate ? undefined : 'error'}>{s.label}</span>
            <span className="muted">{s.duplicate ? s.reason : `Skipped: ${s.reason}`}</span>
          </li>
        ))}
    </ul>
  )
}
