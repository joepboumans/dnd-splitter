import { useEffect, useState } from 'react'
import type { LibraryStatBlockView } from '../../../shared/api'
import { api } from '../api'
import { conditionIconBlob, tokenImageBlob } from '../render/tokenImage'

/** An object URL for a Token Image of the Project, released when it changes or the panel closes. */
export function useTokenImageUrl(imageId: string | null): string | null {
  return useBlobUrl(imageId, tokenImageBlob)
}

/** An object URL for an uploaded Condition Icon (ADR-0032), released when it changes or the panel closes. */
export function useConditionIconUrl(iconId: string | null | undefined): string | null {
  return useBlobUrl(iconId ?? null, conditionIconBlob)
}

/** An object URL for a Library Stat Block's Token Image once it is ready, released when it changes or the card closes. */
export function useLibraryImageUrl({ id, image, imageState }: LibraryStatBlockView): string | null {
  return useBlobUrl(imageState === 'ready' ? id : null, libraryImageBlob, image)
}

async function libraryImageBlob(statBlockId: string): Promise<Blob> {
  const response = await api.libraryImage(statBlockId)
  if (!response.ok) throw new Error(response.error)
  return new Blob([response.bytes as BlobPart], { type: 'image/webp' })
}

/** An object URL for what `load` gives for `id`, loaded again when `version` changes. */
function useBlobUrl(id: string | null, load: (id: string) => Promise<Blob>, version?: string): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!id) return
    let objectUrl: string | null = null
    let cancelled = false
    load(id).then(
      (blob) => {
        if (cancelled) return
        objectUrl = URL.createObjectURL(blob)
        setUrl(objectUrl)
      },
      () => {},
    )
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
      setUrl(null)
    }
  }, [id, load, version])
  return url
}
