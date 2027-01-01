/** A Note Pin's Note is deleted once it is in the Notes folder's `.trash` (Obsidian's convention). */
export const inTrash = (path: string) => path.startsWith('.trash/')

/** A Note Pin's Note is not found once it is in `.trash` or gone from the Notes folder's `paths` (null while they are still being listed). */
export const pinMissing = (path: string, paths: readonly string[] | null) => inTrash(path) || (!!paths && !paths.includes(path))

/** A Note's or Story Board's name: its file name, without `.md` or `.canvas` (an image keeps its extension). */
export const noteName = (path: string) => path.slice(path.lastIndexOf('/') + 1).replace(/\.(md|canvas)$/i, '')

/** What a Note Pin reads on the DM Map: its Note's name, or "Not found" (`pinMissing`). */
export function pinLabel(path: string, paths: readonly string[] | null): string {
  return pinMissing(path, paths) ? 'Not found' : noteName(path)
}
