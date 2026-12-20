/** A Note Pin's Note is deleted once it is in the Notes folder's `.trash` (Obsidian's convention). */
export const inTrash = (path: string) => path.startsWith('.trash/')

/**
 * What a Note Pin reads on the DM Map: its Note's name (an image keeps its extension), or "Not found" once the Note is
 * in `.trash` or gone from the Notes folder's `paths` (null while they are still being listed).
 */
export function pinLabel(path: string, paths: readonly string[] | null): string {
  if (inTrash(path) || (paths && !paths.includes(path))) return 'Not found'
  return path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/i, '')
}
