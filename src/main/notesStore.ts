import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { open, readFile } from 'node:fs/promises'
import { basename, dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path'
import { linkSafeName } from '../core/linkSafeName'
import { rewriteLinks } from '../core/noteLinks'
import { rewriteBoardPaths } from '../core/storyBoard'
import type { NoteEntry } from '../shared/api'
import { relinked } from './notionImport/stamp'
import { writeFileAtomic } from './projectStore'

/** What a Note link may open in the computer's default app: documents and media only, so a link can never run a program. */
const OPENABLE = new Set(
  'pdf txt md rtf doc docx odt xls xlsx ods ppt pptx odp csv epub zip mp3 wav ogg oga flac m4a aac opus mp4 m4v webm mkv mov avi png jpg jpeg gif webp bmp avif tif tiff'.split(' '),
)

/**
 * The files of one Notes folder (#272). Every path is relative to the folder, with `/`; a path that resolves outside
 * it, or to the folder itself, is refused.
 */
export class NotesStore {
  constructor(readonly folder: string) {}

  // A lexical check; `real` also follows symlinks, for what writes a file or opens one outside the app.
  private inside(path: string): string {
    const absolute = resolve(this.folder, path)
    if (!within(this.folder, absolute)) throw new Error(`${path || 'That'} is outside the Notes folder`)
    return absolute
  }

  /** `inside`, but resolving symlinks in the deepest part of the path that exists, so a link can't reach out of the folder. */
  private real(path: string): string {
    const absolute = this.inside(path)
    let existing = absolute
    while (!existsSync(existing)) existing = dirname(existing)
    const real = resolve(realpathSync(existing), relative(existing, absolute))
    if (!within(realpathSync(this.folder), real)) throw new Error(`${path} is outside the Notes folder`)
    return real
  }

  /** Where a save writes `path`: its real folder, but its own name, as a save puts a file in place of a symlink there. */
  private savePath(path: string): string {
    const absolute = this.inside(path)
    const folder = relative(this.folder, dirname(absolute))
    return folder ? resolve(this.real(folder), basename(absolute)) : absolute
  }

  /** Every file and folder, depth first, each folder's entries sorted by name; hidden ones (`.obsidian`, `.trash`) are left out. */
  list(): NoteEntry[] {
    const entries: NoteEntry[] = []
    const walk = (folder: string, prefix: string) => {
      const children = readdirSync(folder, { withFileTypes: true })
        .filter((d) => !d.name.startsWith('.'))
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
      for (const child of children) {
        const path = prefix + child.name
        entries.push({ path, folder: child.isDirectory() })
        if (child.isDirectory()) walk(resolve(folder, child.name), `${path}/`)
      }
    }
    walk(this.folder, '')
    return entries
  }

  read(path: string): string {
    return readFileSync(this.inside(path), 'utf8')
  }

  /** A file's bytes, for images a Note shows. */
  readBytes(path: string): Uint8Array {
    return new Uint8Array(readFileSync(this.inside(path)))
  }

  write(path: string, content: string | Uint8Array) {
    writeFileAtomic(this.savePath(path), typeof content === 'string' ? new TextEncoder().encode(content) : content)
  }

  /**
   * Writes `content` only where the file still holds the text `over`, with nothing between the look and the writing; else gives the text it
   * holds now. Refuses a file that is gone, which `write` would make again, and one whose bytes would not survive being read as text.
   */
  writeOver(path: string, content: string, over: string): string | null {
    const file = this.inside(path)
    if (!existsSync(file)) throw new Error(`${path} is no longer in the Notes folder`)
    const bytes = readFileSync(file)
    if (bytes.equals(Buffer.from(over))) return (this.write(path, content), null)
    const now = bytes.toString('utf8')
    if (now === over) throw new Error(`${path} is not in UTF-8, so saving it here would damage it`)
    return now
  }

  createNote(path: string, content: string | Uint8Array = '') {
    const absolute = this.savePath(path)
    mkdirSync(dirname(absolute), { recursive: true })
    try {
      writeFileSync(absolute, content, { flag: 'wx' })
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new Error(`${path} already exists`, { cause: error })
      throw error
    }
  }

  /**
   * `createNote` with the bytes of the file at `source`, a piece at a time, so its size doesn't matter. An error or
   * `signal` leaves the start of it at `path`.
   */
  async createCopy(path: string, source: string, signal?: AbortSignal) {
    this.createNote(path)
    const copy = await open(this.savePath(path), 'a')
    try {
      for await (const piece of createReadStream(source, { signal })) await copy.appendFile(piece as Buffer)
    } finally {
      await copy.close()
    }
  }

  /**
   * Saves a dropped or pasted file in `folder` ('' for the top level) under its name `given` made link-safe (#333), or
   * `name 1`, `name 2`… when that is taken, never overwriting (#326); returns its path. `given` must be a bare file name.
   */
  addFile(folder: string, given: string, bytes: Uint8Array): string {
    const name = linkSafeName(given)
    if (!name || name === '.' || name === '..' || /[\\/]/.test(name)) throw new Error(`${given} is not a file name`)
    const ext = extname(name)
    const stem = name.slice(0, name.length - ext.length)
    const prefix = folder ? `${folder}/` : ''
    for (let n = 0; ; n++) {
      const path = `${prefix}${n ? `${stem} ${n}${ext}` : name}`
      const absolute = this.real(path)
      mkdirSync(dirname(absolute), { recursive: true })
      try {
        writeFileSync(absolute, bytes, { flag: 'wx' })
        return path
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      }
    }
  }

  /**
   * Copies files the DM picked in the computer's file dialog into `folder` with `addFile` (#331): the paths it added,
   * and a message for each file it could not, the rest still copied. `sources` must come from main's own dialog, never
   * from the renderer.
   */
  async copyFiles(folder: string, sources: string[]): Promise<{ added: string[]; failed: string[] }> {
    const added: string[] = []
    const failed: string[] = []
    for (const source of sources) {
      try {
        added.push(this.addFile(folder, basename(source), new Uint8Array(await readFile(source))))
      } catch (error) {
        failed.push(`${basename(source)}: ${(error as Error).message}`)
      }
    }
    return { added, failed }
  }

  /**
   * The real path of a file in the folder, to open it in the computer's default app; refuses one outside it, and any
   * type not in OPENABLE (programs, scripts, shortcuts).
   */
  openablePath(path: string): string {
    const real = this.real(path)
    if (!OPENABLE.has(extname(real).slice(1).toLowerCase())) throw new Error("This kind of file can't be opened from a Note")
    return real
  }

  createFolder(path: string) {
    const absolute = this.inside(path)
    if (existsSync(absolute)) throw new Error(`${path} already exists`)
    mkdirSync(absolute, { recursive: true })
  }

  /** Renames or moves a Note, file or folder, then rewrites the links to what moved in every Note and `.canvas` file. */
  move(from: string, to: string) {
    const source = this.inside(from)
    const target = this.inside(to)
    if (existsSync(target)) throw new Error(`${to} already exists`)
    const before = this.list()
      .filter((e) => !e.folder)
      .map((e) => e.path)
    const moves = new Map<string, string>()
    for (const path of before) {
      if (path === from) moves.set(path, to)
      else if (path.startsWith(`${from}/`)) moves.set(path, to + path.slice(from.length))
    }
    mkdirSync(dirname(target), { recursive: true })
    renameSync(source, target)
    for (const path of before) {
      const rewrite = { '.md': rewriteLinks, '.canvas': rewriteBoardPaths }[extname(path).toLowerCase()]
      if (!rewrite) continue
      const now = moves.get(path) ?? path
      const text = this.read(now)
      const rewritten = rewrite(text, path, before, moves)
      if (rewritten !== text) this.write(now, relinked(Buffer.from(text), Buffer.from(rewritten)))
    }
  }

  /**
   * Deletes a Note, file or folder by moving it into `.trash` at the Notes folder's root (Obsidian's convention), under
   * a free name; returns its path there, so moving it back undoes the delete. Links to it are left as they were.
   */
  trash(path: string): string {
    const source = this.inside(path)
    const name = basename(source)
    const ext = statSync(source).isDirectory() ? '' : extname(name)
    const stem = name.slice(0, name.length - ext.length)
    let to = `.trash/${name}`
    for (let n = 1; existsSync(resolve(this.folder, to)); n++) to = `.trash/${stem} ${n}${ext}`
    mkdirSync(resolve(this.folder, '.trash'), { recursive: true })
    renameSync(source, resolve(this.folder, to))
    return to
  }

  isObsidianVault(): boolean {
    return existsSync(resolve(this.folder, '.obsidian'))
  }

  /** The `obsidian://` link that opens a Note in Obsidian, or null when the folder is not an Obsidian vault. */
  obsidianUri(path: string): string | null {
    const absolute = this.inside(path)
    return this.isObsidianVault() ? `obsidian://open?path=${encodeURIComponent(absolute)}` : null
  }

  /** Calls `changed` with the file's text whenever it changes on disk, by this app or another (Obsidian), and with null when it was deleted; returns a stop function. */
  watch(path: string, changed: (text: string | null) => void): () => void {
    const absolute = this.inside(path)
    // Polling, because editors save by replacing the file, which a native watcher on the file loses track of. Our own
    // poll, not fs.watchFile, whose first look is late: a change before it would never count.
    // Size and inode too: mtime ticks coarsely, and a save that replaces the file gives it a new inode.
    const stamp = () => {
      const s = statSync(absolute, { throwIfNoEntry: false })
      return s && `${s.mtimeMs}:${s.size}:${s.ino}`
    }
    let seen = stamp()
    let gone = false
    const timer = setInterval(() => {
      const now = stamp()
      if (now === seen) return void (gone = false)
      // Gone only at the second look: an app may delete a file to write it anew.
      if (!now && !gone) return void (gone = true)
      let text: string | null
      try {
        text = now ? readFileSync(absolute, 'utf8') : null
      } catch {
        // Gone or locked since: the next look tries again.
        return
      }
      gone = false
      seen = now
      changed(text)
    }, 300)
    timer.unref()
    return () => clearInterval(timer)
  }
}

function within(folder: string, absolute: string): boolean {
  const rel = relative(folder, absolute)
  return !!rel && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)
}
