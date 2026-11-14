import { useEffect, useState } from 'react'
import { tokenImageBlob } from '../render/tokenImage'

/** An object URL for a Token Image of the Project, released when it changes or the panel closes. */
export function useTokenImageUrl(imageId: string | null): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!imageId) return
    let objectUrl: string | null = null
    let cancelled = false
    tokenImageBlob(imageId).then(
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
  }, [imageId])
  return url
}
