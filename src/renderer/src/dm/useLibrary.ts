import { useCallback, useRef, useState } from 'react'
import type { DmViewModel } from '../../../core/types'
import type { LibraryView } from '../../../shared/api'
import { api } from '../api'
import type { AddToLair } from './LairActionsCard'
import { prepareLibraryImages } from './libraryImages'

/** The Library (ADR-0011) as the Vault and the Item windows show it and change it. */
export interface LibraryShelf {
  /** As last read or changed; null until it was read. */
  library: LibraryView | null
  /** Why a Token Image could not be prepared since the Library was last read, by Stat Block id. */
  imageFailures: Readonly<Record<string, string>>
  /** The 5e conditions' uploaded icons and the damage types' chosen Marker Textures, by the Library or the open Project. */
  fiveEIcons: DmViewModel['fiveEIcons']
  damageTypeTextures: DmViewModel['markerTextures']['damageTypes']
  /** The Library after the DM changed it. */
  onChange: (library: LibraryView) => void
  onAddToLair: AddToLair
  onError: (message: string) => void
}

/**
 * Holds the Library as last read or changed, wherever that was, so what is made or edited is found at once. `show` also prepares
 * the Token Images that are new in it; `setLibrary` does not, which the start of the app does not wait for.
 */
export function useLibrary(onError: (message: string) => void) {
  const [library, setLibrary] = useState<LibraryView | null>(null)
  const [imageFailures, setImageFailures] = useState<LibraryShelf['imageFailures']>({})
  /** Counts what is shown, so the images of an older Library stop being prepared. */
  const round = useRef(0)
  const show = useCallback((library: LibraryView) => {
    const now = ++round.current
    setLibrary(library)
    setImageFailures({})
    void prepareLibraryImages(library, { stopped: () => round.current !== now, stored: setLibrary, failed: (id, why) => setImageFailures((failures) => ({ ...failures, [id]: why })) })
  }, [])
  /** Reads library.json again, as after the DM edited it, and tries the Token Images that failed once more. */
  const reload = useCallback(async () => {
    const r = await api.loadLibrary()
    if (r.ok) show(r.library)
    else onError(r.error)
  }, [show, onError])
  return { library, setLibrary, show, reload, imageFailures }
}
