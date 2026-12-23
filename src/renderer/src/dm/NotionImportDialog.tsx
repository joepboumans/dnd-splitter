import { useEffect, useState } from 'react'
import type { NotionImportSummary } from '../../../shared/api'
import { api } from '../api'
import { Dialog } from './dialogs'

type Step = { kind: 'ready'; error?: string } | { kind: 'picking' } | { kind: 'importing'; fraction: number } | { kind: 'done'; summary: NotionImportSummary }

/**
 * The import box of Import from Notion… (#289): how to export from Notion, picking the downloaded zip, and what came
 * in. A failed import writes nothing, says why, and can be tried again. While it imports, the box shows how far it is and
 * moves aside, so the DM goes on using the DM Screen (#372).
 */
export function NotionImportDialog({ onClose }: { onClose: () => void }) {
  const [step, setStep] = useState<Step>({ kind: 'ready' })

  useEffect(
    () =>
      api.onNotionProgress((fraction) =>
        // The last message can come in after the import's answer, which then stands.
        setStep((s) => (s.kind === 'picking' || s.kind === 'importing' ? { kind: 'importing', fraction } : s)),
      ),
    [],
  )

  async function pick() {
    setStep({ kind: 'picking' })
    const r = await api.importNotion()
    if (!r.ok) return setStep({ kind: 'ready', error: r.error })
    if (!r.value) return setStep({ kind: 'ready' })
    setStep({ kind: 'done', summary: r.value })
  }

  return (
    // Once the DM is picking, the box stays until they see how it ended.
    <Dialog title="Import from Notion" onClose={() => step.kind !== 'picking' && onClose()} className="notion-import" aside={step.kind === 'importing'}>
      {step.kind === 'done' ? (
        <>
          <p role="status">{`${step.summary.added} new ${step.summary.added === 1 ? 'Note' : 'Notes'} in ${step.summary.folder}.`}</p>
          <div className="row">
            <button className="primary" autoFocus onClick={onClose}>
              Close
            </button>
          </div>
        </>
      ) : step.kind === 'importing' ? (
        <div className="notion-progress">
          <progress value={step.fraction} aria-label="Import progress" />
          <span className="muted small">{`${Math.round(step.fraction * 100)}% imported. You can go on using the DM Screen.`}</span>
        </div>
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
            <button className="primary" disabled={step.kind === 'picking'} onClick={() => void pick()}>
              Pick the zip…
            </button>
            <button disabled={step.kind === 'picking'} onClick={onClose}>
              Close
            </button>
          </div>
        </>
      )}
    </Dialog>
  )
}
