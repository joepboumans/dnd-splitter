import { useEffect, useRef, useState } from 'react'
import type { NotesResponse, NotionChoice, NotionConflict, NotionImportResult, NotionImportSummary } from '../../../shared/api'
import { api } from '../api'
import { Dialog, useAsk } from './dialogs'
import { NotionConflicts } from './NotionConflicts'

type Choices = Record<string, NotionChoice>
type Step =
  | { kind: 'ready'; error?: string }
  | { kind: 'picking' }
  | { kind: 'importing'; fraction: number }
  | { kind: 'choosing'; conflicts: NotionConflict[]; choices: Choices }
  | { kind: 'done'; summary: NotionImportSummary }

/**
 * The import box of Import from Notion… (#289): how to export from Notion, picking the downloaded zip, the Notes changed
 * on both sides, and what came in. Closing it at that list drops the import. A failed import writes nothing, says why,
 * and can be tried again. While it imports, the box shows how far it is and moves aside, so the DM goes on using the DM
 * Screen (#372).
 */
export function NotionImportDialog({ onClose }: { onClose: () => void }) {
  const [step, setStep] = useState<Step>({ kind: 'ready' })
  const ask = useAsk()
  /** While the question is up, Esc and clicks belong to it, not to this box. */
  const asking = useRef(false)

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
    show(await api.importNotion())
  }
  async function apply(choices: Choices) {
    if (asking.current) return
    const taking = Object.values(choices).filter((c) => c === 'notion').length
    if (taking) {
      asking.current = true
      const ok = await ask(`Replace your text in ${taking === 1 ? '1 Note' : `${taking} Notes`} with Notion’s? This can’t be undone.`, 'Replace')
      asking.current = false
      if (!ok) return
    }
    setStep({ kind: 'importing', fraction: 0.5 })
    show(await api.resolveNotionImport(choices), choices)
  }
  /** `choices` are the ones just sent, for when the list comes back. */
  function show(r: NotesResponse<NotionImportResult | null>, choices: Choices = {}) {
    if (!r.ok) return setStep({ kind: 'ready', error: r.error })
    if (!r.value) return setStep({ kind: 'ready' })
    if ('conflicts' in r.value) return setStep({ kind: 'choosing', conflicts: r.value.conflicts, choices })
    setStep({ kind: 'done', summary: r.value.summary })
  }
  function close() {
    // Once the DM is picking, the box stays until they see how it ended.
    if (asking.current || step.kind === 'picking' || step.kind === 'importing') return
    if (step.kind === 'choosing') void api.resolveNotionImport(null)
    onClose()
  }

  return (
    <Dialog title="Import from Notion" onClose={close} className="notion-import" aside={step.kind === 'importing'}>
      {step.kind === 'choosing' ? (
        <NotionConflicts conflicts={step.conflicts} choices={step.choices} onApply={(choices) => void apply(choices)} onCancel={close} />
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
            <li>Pick the downloaded zip here. Its pages are copied into a folder in your Notes folder; import again to update them.</li>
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
