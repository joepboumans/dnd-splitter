import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { EditorView, keymap } from '@codemirror/view'
import { useEffect, useRef } from 'react'
import { resolveLink } from '../../../core/noteLinks'
import { api } from '../api'
import { headingPosition, livePreview } from './livePreview'

/**
 * The open Note as one live-preview page (#298): Markdown renders as the DM types it, the file stays plain Markdown and
 * is never reformatted. Links follow on click, task ticks toggle, Ctrl+S saves. It takes `text` once; give it a new
 * `key` to load other text. `heading` scrolls to that heading whenever a new object is passed.
 */
export function NotePage({ path, text, paths, heading, onChange, onSave, onFollowLink }: {
  /** The Note's path in the Notes folder. */
  path: string
  text: string
  /** Every file in the Notes folder, to resolve links and images. */
  paths: readonly string[]
  heading?: { name: string } | null
  onChange: (text: string) => void
  onSave: () => void
  /** Opens another Note or file the DM clicked a link to, with the heading the link names. */
  onFollowLink: (path: string, heading?: string) => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const latest = useRef({ onChange, onSave, onFollowLink, paths })
  latest.current = { onChange, onSave, onFollowLink, paths }

  const scrollTo = (name: string) => {
    const v = view.current
    const at = v && headingPosition(v.state.doc.toString(), name)
    if (v && at !== null) v.dispatch({ effects: EditorView.scrollIntoView(at, { y: 'start' }) })
  }

  useEffect(() => {
    // Images come from the Notes folder as bytes; an empty dispatch redraws once one is in.
    const urls = new Map<string, string>()
    const v = new EditorView({
      doc: text,
      parent: host.current!,
      extensions: [
        history(),
        keymap.of([{ key: 'Mod-s', preventDefault: true, run: () => (latest.current.onSave(), true) }, ...defaultKeymap, ...historyKeymap]),
        livePreview({
          resolve: (link) => resolveLink(link, path, latest.current.paths),
          imageUrl: (file) => {
            if (!urls.has(file)) {
              urls.set(file, '')
              void api.readNoteFile(file).then((r) => {
                if (!r.ok || !view.current) return
                urls.set(file, URL.createObjectURL(new Blob([r.value as Uint8Array<ArrayBuffer>])))
                view.current.dispatch({})
              })
            }
            return urls.get(file)!
          },
          open: (link, to) => (to === path ? link.heading && scrollTo(link.heading) : latest.current.onFollowLink(to, link.heading)),
        }),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ 'aria-label': 'Note text' }),
        EditorView.updateListener.of((u) => u.docChanged && latest.current.onChange(u.state.doc.toString())),
      ],
    })
    view.current = v
    return () => {
      view.current = null
      v.destroy()
      urls.forEach((url) => url && URL.revokeObjectURL(url))
    }
    // Loaded once per mount, as documented.
  }, [])

  useEffect(() => {
    if (heading) scrollTo(heading.name)
  }, [heading])

  return <div className="note-live" ref={host} />
}

/** An image file from the Notes folder, opened on its own. */
export function NoteImage({ path }: { path: string }) {
  const img = useRef<HTMLImageElement>(null)
  useEffect(() => {
    let url = ''
    let live = true
    void api.readNoteFile(path).then((r) => {
      if (!r.ok || !live) return
      url = URL.createObjectURL(new Blob([r.value as Uint8Array<ArrayBuffer>]))
      img.current!.src = url
    })
    return () => {
      live = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [path])
  return <img className="note-image" ref={img} alt={path.slice(path.lastIndexOf('/') + 1)} />
}
