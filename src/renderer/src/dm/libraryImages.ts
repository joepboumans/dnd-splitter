import type { LibraryView } from '../../../shared/api'
import { api } from '../api'
import { prepareTokenImage } from './tokenImage'

/**
 * Shrinks and stores each Token Image of a Library just read that is still to be prepared (ADR-0012), one after the other
 * until `stopped`; without it a Token is placed without its image. Done when the Vault opens and after each change to the Library (useLibrary.ts).
 */
export async function prepareLibraryImages(library: LibraryView, on: { stopped: () => boolean; stored: (library: LibraryView) => void; failed?: (statBlockId: string, why: string) => void }) {
  for (const statBlock of library.statBlocks.filter((s) => s.imageState === 'pending')) {
    if (on.stopped()) return
    try {
      const source = await api.libraryImageSource(statBlock.id)
      if (!source.ok) throw new Error(source.error)
      const stored = await api.storeLibraryImage(statBlock.id, await prepareTokenImage(source.bytes))
      if (!stored.ok) throw new Error(stored.error)
      if (!on.stopped()) on.stored(stored.library)
    } catch (failure) {
      if (!on.stopped()) on.failed?.(statBlock.id, (failure as Error).message)
    }
  }
}
