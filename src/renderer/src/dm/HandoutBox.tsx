import { EyeOff } from 'lucide-react'
import type { Command, DmScreenModel, HandoutContent, HandoutLayout } from '../../../core/types'
import { isImagePath } from '../../../core/noteLinks'
import { api } from '../api'
import { sanitizeHandoutHtml } from '../render/handoutHtml'
import { renderNoteWithEmbeds } from './noteRender'

async function fileBytes(path: string): Promise<Uint8Array> {
  const r = await api.readNoteFile(path)
  if (!r.ok) throw new Error(r.error)
  return r.value
}

/**
 * A Handout (#273) of an image or a whole Note in the Notes folder (`paths` is every file in it): the main process
 * reads the files, and what goes to players is the rendered Note with its Embeds (#312), never Link previews, cut
 * down to plain formatting, and image bytes.
 */
export async function handoutFrom(path: string, paths: readonly string[]): Promise<HandoutContent> {
  const name = path.slice(path.lastIndexOf('/') + 1)
  if (isImagePath(path)) return { name, html: null, images: [await fileBytes(path)] }
  const note = await api.readNote(path)
  if (!note.ok) throw new Error(note.error)
  const files: string[] = []
  const rendered = await renderNoteWithEmbeds(note.value, path, paths, (file) => api.readNote(file).then((r) => (r.ok ? r.value : null)))
  const html = sanitizeHandoutHtml(rendered, (file) => (files.includes(file) ? files.indexOf(file) : files.push(file) - 1))
  return { name, html, images: await Promise.all(files.map(fileBytes)) }
}

const LAYOUTS: { layout: HandoutLayout; label: string; title: string }[] = [
  { layout: 'card', label: 'Card', title: 'A card in the middle of the Player Screen, over the Map' },
  { layout: 'fill', label: 'Fill screen', title: 'Fill the whole Player Screen' },
]

/** On the Map's corner while a Handout is up on the Player Screen: its name, Card or Fill screen, and Hide. */
export function HandoutBox({ handout, dispatch }: { handout: NonNullable<DmScreenModel['handout']>; dispatch: (command: Command) => void }) {
  return (
    <section className="handout-box" aria-label="Handout">
      <span className="handout-name" title={`Players see ${handout.name}`}>
        Handout up: <strong>{handout.name.replace(/\.md$/i, '')}</strong>
      </span>
      <div className="row">
        <div className="segmented" role="group" aria-label="Handout layout">
          {LAYOUTS.map(({ layout, label, title }) => (
            <button key={layout} className={handout.layout === layout ? 'active' : ''} aria-pressed={handout.layout === layout} title={title} onClick={() => dispatch({ type: 'setHandoutLayout', layout })}>
              {label}
            </button>
          ))}
        </div>
        <button className="small" onClick={() => dispatch({ type: 'hideHandout' })} title="Take the Handout off the Player Screen">
          <EyeOff size={14} /> Hide
        </button>
      </div>
    </section>
  )
}
