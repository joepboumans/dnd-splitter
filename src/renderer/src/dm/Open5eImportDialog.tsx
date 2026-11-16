import { useEffect, useRef, useState } from 'react'
import type { ImportReport } from '../../../core/converters/converter'
import type { Open5eDocument, Open5eProgress } from '../../../core/open5eWeb'
import type { LibraryView } from '../../../shared/api'
import { api } from '../api'
import { Dialog } from './dialogs'

type Step =
  | { kind: 'listing' }
  | { kind: 'listFailed'; error: string }
  | { kind: 'choosing' }
  | { kind: 'downloading'; progress: Open5eProgress }
  | { kind: 'failed'; error: string }
  | { kind: 'cancelled' }

/**
 * "From Open5e…" (ADR-0021): pick an Open5e document that holds creatures, and the app downloads all of them into
 * the Library. A failed page or Cancel adds nothing and offers Retry; a finished import closes the dialog with the
 * same per-entry report as a file import.
 */
export function Open5eImportDialog({
  onImported,
  onClose,
}: {
  /** Called with the Library and report once a document is in. */
  onImported: (library: LibraryView, report: ImportReport, document: Open5eDocument) => void
  onClose: () => void
}) {
  const [documents, setDocuments] = useState<Open5eDocument[]>([])
  const [chosen, setChosen] = useState<string | null>(null)
  const [step, setStep] = useState<Step>({ kind: 'listing' })
  /** The id of the download under way; progress from any other, such as one just cancelled, is ignored. */
  const downloadId = useRef(0)

  const list = async () => {
    setStep({ kind: 'listing' })
    const response = await api.open5eDocuments()
    if (!response.ok) return setStep({ kind: 'listFailed', error: response.error })
    setDocuments(response.documents)
    // SRD 5.1 is listed first and preselected.
    setChosen((current) => current ?? response.documents[0]?.key ?? null)
    setStep({ kind: 'choosing' })
  }

  useEffect(() => {
    void list()
    return api.onOpen5eProgress(({ downloadId: id, loaded, total }) => {
      if (id !== downloadId.current) return
      setStep((s) => (s.kind === 'downloading' ? { kind: 'downloading', progress: { loaded, total } } : s))
    })
  }, [])

  const chosenDocument = documents.find((d) => d.key === chosen)

  const download = async () => {
    if (!chosenDocument) return
    const id = ++downloadId.current
    setStep({ kind: 'downloading', progress: { loaded: 0, total: chosenDocument.creatureCount } })
    const response = await api.importOpen5eDocument(chosenDocument.key, id)
    if (id !== downloadId.current) return
    if (!response.ok) return setStep({ kind: 'failed', error: response.error })
    if (!response.report) return setStep({ kind: 'cancelled' })
    onImported(response.library, response.report, chosenDocument)
  }

  const close = () => {
    if (step.kind === 'downloading') void api.cancelOpen5eImport()
    onClose()
  }

  return (
    <Dialog title="Import from Open5e" onClose={close} className="open5e-import">
      {step.kind === 'listing' && <p className="muted">Asking Open5e which documents hold creatures…</p>}
      {step.kind === 'listFailed' && (
        <>
          <p className="error" role="alert">{`Could not list Open5e's documents: ${step.error}`}</p>
          <div className="row">
            <button className="primary" onClick={() => void list()}>
              Retry
            </button>
            <button onClick={close}>Close</button>
          </div>
        </>
      )}
      {step.kind !== 'listing' && step.kind !== 'listFailed' && (
        <>
          <p className="muted small">The whole document comes in; delete what you don't need afterwards. Entries already in the Library are skipped.</p>
          <ul className="list open5e-documents" aria-label="Open5e documents">
            {documents.map((d) => (
              <li key={d.key}>
                <label>
                  <input
                    type="radio"
                    name="open5e-document"
                    checked={chosen === d.key}
                    disabled={step.kind === 'downloading'}
                    onChange={() => {
                      setChosen(d.key)
                      if (step.kind !== 'choosing') setStep({ kind: 'choosing' })
                    }}
                  />
                  <span className="open5e-document-name">{d.name}</span>
                  <span className="muted small">{[`${d.creatureCount} creature${d.creatureCount === 1 ? '' : 's'}`, d.publisher, d.licence].filter(Boolean).join(' · ')}</span>
                </label>
              </li>
            ))}
          </ul>
          {step.kind === 'downloading' && (
            <div className="open5e-progress">
              <progress value={step.progress.loaded} max={step.progress.total || chosenDocument?.creatureCount || 1} aria-label="Download progress" />
              <span className="muted small">{`${step.progress.loaded} of ${step.progress.total || chosenDocument?.creatureCount || '?'} creatures downloaded`}</span>
            </div>
          )}
          {step.kind === 'failed' && (
            <p className="error" role="alert">{`The download failed, so nothing was added: ${step.error}`}</p>
          )}
          {step.kind === 'cancelled' && <p className="muted">Cancelled, so nothing was added.</p>}
          <div className="row">
            {step.kind === 'downloading' ? (
              <button onClick={() => void api.cancelOpen5eImport()}>Cancel</button>
            ) : (
              <>
                <button className="primary" disabled={!chosenDocument} onClick={() => void download()}>
                  {step.kind === 'failed' || step.kind === 'cancelled' ? 'Retry' : 'Import'}
                </button>
                <button onClick={close}>Close</button>
              </>
            )}
          </div>
        </>
      )}
    </Dialog>
  )
}
