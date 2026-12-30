import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { EditorView, keymap } from '@codemirror/view'
import { useContext, useEffect, useRef } from 'react'
import { resolveLibraryRef } from '../../../core/libraryRefs'
import { isNoteOrImage, resolveLink, type NoteLink } from '../../../core/noteLinks'
import { api } from '../api'
import { FormatBar } from './FormatBar'
import { headingPosition, linkAt, livePreview, withLineEndingsOf, type LivePreviewHost } from './livePreview'
import { ADD_FILE_EVENT, formatKeymap, slashHint, slashMenu } from './noteCommands'
import { noteCompletion } from './noteCompletion'
import { fileLink, linksText, pastedImageName } from './noteDrop'
import { noteEmbeds } from './noteEmbeds'
import { dirOf } from './noteFiles'
import { noteTables } from './noteTables'
import { LibraryRefsContext } from './placeEffect'
import type { NoteTarget } from './itemWindowList'

/** A blob URL for a file in the Notes folder (revoke it when done), or null when it cannot be read. */
async function noteFileUrl(path: string): Promise<string | null> {
  const r = await api.readNoteFile(path)
  return r.ok ? URL.createObjectURL(new Blob([r.value as Uint8Array<ArrayBuffer>])) : null
}

/**
 * The open Note, live (#298): Markdown renders as the DM types it, the file stays plain Markdown and is never
 * reformatted, line endings included; only a file that mixes them gets its first one throughout, at the first edit (#490).
 * Links follow on click or Ctrl+Enter, task ticks toggle, Ctrl+S saves. It takes `text` once; give it a new `key` to load other text. The formatting bar, `/` menu and shortcuts write Markdown (#309); tables are edited in their cells (#311).
 * Files dropped on it, and pasted images, are copied next to it and linked where they land (#326); a link to a file that
 * is neither a Note nor an image opens in the computer's default app.
 * `heading` scrolls to that heading (or line, from 1) whenever a new object is passed.
 */
export function NoteView({ path, text, paths, heading, onChange, onSave, onFollowLink, onFollowLinkInNew, onCreateNote, onFilesAdded, onError }: {
  /** The Note's path in the Notes folder. */
  path: string
  text: string
  /** Every file in the Notes folder, to resolve links and images. */
  paths: readonly string[]
  heading?: NoteTarget | null
  onChange: (text: string) => void
  onSave: () => void
  /** Opens another Note or file the DM clicked a link to, with the heading the link names. */
  onFollowLink: (path: string, heading?: string) => void
  /** Opens a Note the DM Ctrl+clicked a link to (in an Item window that is kept open, #394). */
  onFollowLinkInNew: (path: string, heading?: string) => void
  /** Makes the missing Note an Embed names, and opens it. */
  onCreateNote: (path: string) => void
  /** Files were dropped or pasted into the Notes folder (their paths), so list it again and let the tree's Undo take them back. */
  onFilesAdded: (paths: string[]) => void
  onError: (message: string) => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const libraryRefs = useContext(LibraryRefsContext)
  const latest = useRef({ onChange, onSave, onFollowLink, onFollowLinkInNew, onCreateNote, onFilesAdded, onError, paths, libraryRefs })
  latest.current = { onChange, onSave, onFollowLink, onFollowLinkInNew, onCreateNote, onFilesAdded, onError, paths, libraryRefs }
  const libraryItem = (link: NoteLink) => resolveLibraryRef(link.target, latest.current.libraryRefs.entries)
  /** Files added here, so their links resolve before the Notes folder is listed again. */
  const added = useRef<string[]>([])
  const known = () => [...latest.current.paths, ...added.current]

  /** Copies files next to this Note and links them at `at`, a space between links; a folder is skipped with a message. */
  const addFiles = async (files: { name: string; bytes: Promise<ArrayBuffer> }[], at: number) => {
    const saved: string[] = []
    for (const file of files) {
      let bytes: ArrayBuffer
      try {
        bytes = await file.bytes
      } catch {
        // A dropped folder comes as a File whose bytes can't be read.
        latest.current.onError(`${file.name} is a folder: drop the files in it instead`)
        continue
      }
      const r = await api.addNoteFile(dirOf(path), file.name, new Uint8Array(bytes))
      if (!r.ok) {
        latest.current.onError(r.error)
        continue
      }
      saved.push(r.value)
    }
    linkFiles(saved, at)
  }
  /** Links files just added next to this Note at `at`, and tells the tree so its Undo can take them back. */
  const linkFiles = (saved: string[], at: number) => {
    if (!saved.length) return
    added.current.push(...saved)
    latest.current.onFilesAdded(saved)
    const v = view.current
    if (!v) return
    const from = Math.min(at, v.state.doc.length)
    const links = saved.map((p) => fileLink(p, path, known()))
    v.dispatch({ changes: { from, insert: linksText(links, v.state.sliceDoc(from - 1, from)) } })
  }
  /** Files dropped or pasted, with their bytes read now, while the event still holds them. */
  const filesOf = (list: FileList) => [...list].map((f) => ({ name: f.name, bytes: f.arrayBuffer() }))

  const scrollTo = (name: string) => {
    const v = view.current
    const at = v && headingPosition(v.state.doc.toString(), name)
    if (v && at !== null) v.dispatch({ effects: EditorView.scrollIntoView(at, { y: 'start' }) })
  }

  /** A file that is neither a Note nor an image opens in the computer's default app; the result is false when it did. */
  const openElsewhere = (to: string) => {
    if (isNoteOrImage(to)) return false
    void api.openNoteFile(to).then((r) => r.ok || latest.current.onError(r.error))
    return true
  }
  const follow = (to: string, heading?: string) => {
    if (to === path) return heading && scrollTo(heading)
    if (!openElsewhere(to)) latest.current.onFollowLink(to, heading)
  }
  /** Ctrl+Enter follows the link holding the cursor, the keyboard's way to a link; elsewhere it does what it did. */
  const followAtCursor = (v: EditorView) => {
    const link = linkAt(v.state, v.state.selection.main.head)
    const entry = link?.kind === 'library' && libraryItem(link)
    if (entry) return (latest.current.libraryRefs.open(entry, { keep: true }), true)
    const to = link && resolveLink(link, path, known())
    if (!link || !to) return false
    follow(to, link.heading)
    return true
  }

  useEffect(() => {
    // Images come from the Notes folder as bytes; an empty dispatch redraws once one is in.
    const urls = new Map<string, string>()
    const imageUrl = (file: string) => {
      if (!urls.has(file)) {
        urls.set(file, '')
        void noteFileUrl(file).then((url) => {
          if (!url) return
          if (!view.current) return URL.revokeObjectURL(url)
          urls.set(file, url)
          view.current.dispatch({})
        })
      }
      return urls.get(file)!
    }
    const links: LivePreviewHost = {
      resolve: (link) => resolveLink(link, path, known()),
      imageUrl,
      open: (link, to) => follow(to, link.heading),
      openNew: (link, to) => void (openElsewhere(to) || latest.current.onFollowLinkInNew(to, link.heading)),
      library: libraryItem,
      openLibrary: (entry) => latest.current.libraryRefs.open(entry, { keep: true }),
    }
    const readNote = (file: string) => api.readNote(file).then((r) => (r.ok ? r.value : null))
    const forFile = withLineEndingsOf(text)
    const v = new EditorView({
      doc: text,
      parent: host.current!,
      extensions: [
        history(),
        keymap.of([{ key: 'Mod-s', preventDefault: true, run: () => (latest.current.onSave(), true) }, { key: 'Mod-Enter', run: followAtCursor }, ...formatKeymap, ...defaultKeymap, ...historyKeymap]),
        noteCompletion({ path, paths: known, readNote, library: () => latest.current.libraryRefs.entries }, [slashMenu]),
        noteEmbeds({
          path,
          paths: known,
          readNote,
          imageUrl,
          open: follow,
          create: (to) => latest.current.onCreateNote(to),
          library: () => latest.current.libraryRefs.entries,
          openLibrary: (entry) => latest.current.libraryRefs.open(entry, { keep: true }),
        }),
        noteTables(links),
        livePreview(links),
        slashHint,
        EditorView.domEventHandlers({
          // A plain click below the last line types on an empty last line, adding one after text (#334). CodeMirror
          // still handles the press, so a drag from there selects; the line is added on release if the pointer stayed.
          mousedown: (e, v) => {
            const bottom = v.coordsAtPos(v.state.doc.length)?.bottom
            if (e.button !== 0 || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || bottom === undefined || e.clientY <= bottom) return false
            // On a line or block widget, such as an image, table or Embed on the last line.
            if ((e.target as Element).closest('.cm-content > *')) return false
            const { clientX, clientY } = e
            const up = (u: MouseEvent) => {
              if (Math.abs(u.clientX - clientX) > 3 || Math.abs(u.clientY - clientY) > 3) return
              const end = v.state.doc.length
              const add = v.state.doc.lineAt(end).length > 0
              v.dispatch({ changes: add ? { from: end, insert: v.state.lineBreak } : [], selection: { anchor: end + (add ? 1 : 0) }, scrollIntoView: true })
              v.focus()
            }
            window.addEventListener('mouseup', up, { once: true })
            return false
          },
          dragover: (e) => {
            if (!e.dataTransfer?.types.includes('Files')) return false
            e.preventDefault()
            return true
          },
          drop: (e, v) => {
            if (!e.dataTransfer?.files.length) return false
            e.preventDefault()
            void addFiles(filesOf(e.dataTransfer.files), v.posAtCoords({ x: e.clientX, y: e.clientY }) ?? v.state.selection.main.head)
            return true
          },
          paste: (e, v) => {
            const images = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'))
            if (!images.length) return false
            e.preventDefault()
            void addFiles(images.map((f) => ({ name: pastedImageName(new Date(), f.type), bytes: f.arrayBuffer() })), v.state.selection.main.head)
            return true
          },
        }),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ 'aria-label': 'Note text' }),
        EditorView.updateListener.of((u) => u.docChanged && latest.current.onChange(forFile(u.state.sliceDoc()))),
      ],
    })
    view.current = v
    // Add file… (#331), from the formatting bar or the `/` menu: main asks for the files and copies them next to this Note.
    const pick = async () => {
      const r = await api.pickNoteFiles(dirOf(path))
      if (!r.ok) return latest.current.onError(r.error)
      linkFiles(r.value.added, v.state.selection.main.head)
      if (r.value.failed.length) latest.current.onError(`Couldn't add ${r.value.failed.join('; ')}`)
    }
    const onPick = () => void pick()
    v.dom.addEventListener(ADD_FILE_EVENT, onPick)
    return () => {
      v.dom.removeEventListener(ADD_FILE_EVENT, onPick)
      view.current = null
      v.destroy()
      urls.forEach((url) => url && URL.revokeObjectURL(url))
    }
    // Loaded once per mount, as documented.
  }, [])

  // Its links, images and Embeds are drawn against the Notes folder as it is now, also after a rename or a move there.
  useEffect(() => {
    added.current = added.current.filter((p) => !paths.includes(p))
    view.current?.dispatch({})
  }, [paths])

  useEffect(() => {
    const v = view.current
    if (heading && 'line' in heading) {
      if (v && heading.line <= v.state.doc.lines) v.dispatch({ effects: EditorView.scrollIntoView(v.state.doc.line(heading.line).from, { y: 'center' }) })
    } else if (heading) scrollTo(heading.name)
  }, [heading])

  return (
    <>
      <div className="item-window-body">
        <div className="note-live" ref={host} />
      </div>
      <FormatBar view={() => view.current} />
    </>
  )
}

/** An image file from the Notes folder, opened on its own. */
export function NoteImage({ path }: { path: string }) {
  const img = useRef<HTMLImageElement>(null)
  useEffect(() => {
    let url = ''
    let live = true
    void noteFileUrl(path).then((u) => {
      if (!u) return
      if (!live) return URL.revokeObjectURL(u)
      url = u
      img.current!.src = url
    })
    return () => {
      live = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [path])
  return <img className="note-image" ref={img} alt={path.slice(path.lastIndexOf('/') + 1)} />
}
