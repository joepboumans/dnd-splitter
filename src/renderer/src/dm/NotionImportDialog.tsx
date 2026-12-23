import { useState } from 'react'
import type { NotionImportSummary } from '../../../shared/api'
import { api } from '../api'
import { Dialog } from './dialogs'

type Step = { kind: 'ready'; error?: string } | { kind: 'importing' } | { kind: 'done'; summary: NotionImportSummary }

/**
 * The import box of Import from Notion… (#289): how to export from Notion, picking the downloaded zip, and what came
 * in. A failed import writes nothing, says why, and can be tried again.
 */
export function NotionImportDialog({ onImported, onClose }: {
  /** Notes were added, so a listing of the Notes folder is stale. */
  onImported: () => void
  onClose: () => void
}) {
  const [step, setStep] = useState<Step>({ kind: 'ready' })

  async function pick() {
    setStep({ kind: 'importing' })
    const r = await api.importNotion()
    if (!r.ok) return setStep({ kind: 'ready', error: r.error })
    if (!r.value) return setStep({ kind: 'ready' })
    setStep({ kind: 'done', summary: r.value })
    onImported()
  }

  return (
    // While it imports the box stays, so the DM always sees how it ended.
    <Dialog title="Import from Notion" onClose={() => step.kind !== 'importing' && onClose()} className="notion-import">
      {step.kind === 'done' ? (
        <>
          <p role="status">{`${step.summary.added} new ${step.summary.added === 1 ? 'Note' : 'Notes'} in ${step.summary.folder}.`}</p>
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
            <li>Pick the downloaded zip here. Its pages are copied into a new folder in your Notes folder.</li>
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
