import { useEffect, useState } from 'react'
import { conditionIconBlob, tokenImageBlob } from '../render/tokenImage'

/** An object URL for a Token Image of the Project, released when it changes or the panel closes. */
export function useTokenImageUrl(imageId: string | null): string | null {
  return useBlobUrl(imageId, tokenImageBlob)
}

/** An object URL for an uploaded Condition Icon (ADR-0032), released when it changes or the panel closes. */
export function useConditionIconUrl(iconId: string | null | undefined): string | null {
  return useBlobUrl(iconId ?? null, conditionIconBlob)
}

function useBlobUrl(id: string | null, load: (id: string) => Promise<Blob>): string | null {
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
  }, [id, load])
  return url
}
