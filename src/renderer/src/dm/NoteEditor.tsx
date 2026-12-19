import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { markdown } from '@codemirror/lang-markdown'
import { EditorView, keymap } from '@codemirror/view'
import { useEffect, useRef } from 'react'

/**
 * A Note's Markdown in a CodeMirror 6 source editor (#272): it never reformats what the DM did not touch. Ctrl+S saves.
 * It takes `value` once; give it a new `key` to load other text.
 */
export function NoteEditor({ value, onChange, onSave }: { value: string; onChange: (text: string) => void; onSave: () => void }) {
  const host = useRef<HTMLDivElement>(null)
  const latest = useRef({ onChange, onSave })
  latest.current = { onChange, onSave }

  useEffect(() => {
    const view = new EditorView({
      doc: value,
      parent: host.current!,
      extensions: [
        history(),
        keymap.of([{ key: 'Mod-s', preventDefault: true, run: () => (latest.current.onSave(), true) }, ...defaultKeymap, ...historyKeymap]),
        markdown(),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ 'aria-label': 'Note text' }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) latest.current.onChange(update.state.doc.toString())
        }),
      ],
    })
    view.focus()
    return () => view.destroy()
    // Loaded once per mount, as documented.
  }, [])

  return <div className="note-editor" ref={host} />
}
