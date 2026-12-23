import { useRef, useState } from 'react'
import type { NotesResponse, NotionChoice, NotionConflict, NotionImportResult, NotionImportSummary } from '../../../shared/api'
import { api } from '../api'
import { Dialog, useAsk } from './dialogs'
import { NotionConflicts } from './NotionConflicts'

type Step = { kind: 'ready'; error?: string } | { kind: 'importing' } | { kind: 'choosing'; conflicts: NotionConflict[]; busy: boolean } | { kind: 'done'; summary: NotionImportSummary }

/**
 * The import box of Import from Notion… (#289): how to export from Notion, picking the downloaded zip, the Notes
 * changed on both sides, and what came in. Closing it at that list drops the import. A failed import writes nothing, says why, and can be tried again.
 */
export function NotionImportDialog({ onImported, onClose }: {
  /** Notes were added or updated, so a listing of the Notes folder is stale. */
  onImported: () => void
  onClose: () => void
}) {
  const [step, setStep] = useState<Step>({ kind: 'ready' })
  const ask = useAsk()
  /** While the question is up, Esc and clicks belong to it, not to this box. */
  const asking = useRef(false)

  async function pick() {
    setStep({ kind: 'importing' })
    show(await api.importNotion())
  }
  async function apply(conflicts: NotionConflict[], choices: Record<string, NotionChoice>) {
    if (asking.current) return
    const taking = Object.values(choices).filter((c) => c === 'notion').length
    if (taking) {
      asking.current = true
      const ok = await ask(`Replace your text in ${taking === 1 ? '1 Note' : `${taking} Notes`} with Notion’s? This can’t be undone.`, 'Replace')
      asking.current = false
      if (!ok) return
    }
    setStep({ kind: 'choosing', conflicts, busy: true })
    show(await api.resolveNotionImport(choices))
  }
  function show(r: NotesResponse<NotionImportResult | null>) {
    if (!r.ok) return setStep({ kind: 'ready', error: r.error })
    if (!r.value) return setStep({ kind: 'ready' })
    if ('conflicts' in r.value) return setStep({ kind: 'choosing', conflicts: r.value.conflicts, busy: false })
    setStep({ kind: 'done', summary: r.value.summary })
    onImported()
  }
  function close() {
    // While it imports the box stays, so the DM always sees how it ended.
    if (asking.current || step.kind === 'importing' || (step.kind === 'choosing' && step.busy)) return
    if (step.kind === 'choosing') void api.resolveNotionImport(null)
    onClose()
  }

  return (
    <Dialog title="Import from Notion" onClose={close} className="notion-import">
      {step.kind === 'choosing' ? (
        <NotionConflicts conflicts={step.conflicts} busy={step.busy} onApply={(choices) => void apply(step.conflicts, choices)} onCancel={close} />
      ) : step.kind === 'done' ? (
        <>
          <p role="status">
            {`${step.summary.folder}: ${step.summary.added} new, ${step.summary.updated} updated, ${step.summary.conflicts} ${step.summary.conflicts === 1 ? 'conflict' : 'conflicts'}, ${step.summary.gone.length} no longer in Notion.`}
          </p>
          {step.summary.gone.length > 0 && (
            <>
              <p>Kept, though no longer in Notion:</p>
              <ul className="notion-gone" aria-label="No longer in Notion">
                {step.summary.gone.map((path) => (
                  <li key={path}>{path.replace(/\.md$/i, '')}</li>
                ))}
              </ul>
            </>
          )}
          <div className="row">
            <button className="primary" autoFocus onClick={onClose}>
              Close
            </button>
          </div>
        </>
      ) : (
        <>
          <ol>
            <li>
              In Notion, open the top page of your campaign and choose <strong>•••</strong> › <strong>Export</strong>.
            </li>
            <li>
              Pick <strong>Markdown &amp; CSV</strong> as the format, include subpages, and export.
            </li>
            <li>Pick the downloaded zip here. Its pages are copied into a folder in your Notes folder; import again to update them.</li>
          </ol>
          {step.kind === 'ready' && step.error && (
            <p className="error" role="alert">
              {step.error}
            </p>
          )}
          <div className="row">
            <button className="primary" disabled={step.kind === 'importing'} onClick={() => void pick()}>
              Pick the zip…
            </button>
            <button disabled={step.kind === 'importing'} onClick={onClose}>
              Close
            </button>
          </div>
        </>
      )}
    </Dialog>
  )
}
