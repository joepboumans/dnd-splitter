// Token Images from the main process (see `Session.tokenImageBytes`), shared by the DM Screen and Table View window.
import { api } from '../api'

/** A Project's Token Image as a WebP Blob; rejects when the main process has none by that id. */
export async function tokenImageBlob(imageId: string): Promise<Blob> {
  const response = await api.tokenImage(imageId)
  if (!response.ok) throw new Error(response.error)
  return new Blob([response.bytes as BlobPart], { type: 'image/webp' })
}

/** An uploaded Condition Icon (ADR-0032) as a WebP Blob; rejects when the main process has none by that id. */
export async function conditionIconBlob(iconId: string): Promise<Blob> {
  const response = await api.conditionIcon(iconId)
  if (!response.ok) throw new Error(response.error)
  return new Blob([response.bytes as BlobPart], { type: 'image/webp' })
}

/**
 * Object URLs for images from the main process (Token Images, uploaded Condition Icons), loaded on first use and
 * revoked by `keepOnly` once no longer shown, so a long Combat does not pile up blob URLs.
 */
export class ImageUrls {
  /** By image id; null while loading or after a failed load. */
  private readonly urls = new Map<string, string | null>()

  /** `onLoad` runs once a URL that was still loading is ready, so the caller can draw again; `load` fetches one. */
  constructor(
    private readonly onLoad: () => void,
    private readonly load: (imageId: string) => Promise<Blob> = tokenImageBlob,
  ) {}

  /** The image's URL, or null while it loads. */
  get(imageId: string): string | null {
    if (this.urls.has(imageId)) return this.urls.get(imageId)!
    this.urls.set(imageId, null)
    this.load(imageId).then(
      (blob) => {
        // Let go of while loading: nothing shows it any more.
        if (!this.urls.has(imageId)) return
        this.urls.set(imageId, URL.createObjectURL(blob))
        this.onLoad()
      },
      () => {},
    )
    return null
  }

  /** Revokes and forgets every URL but those of `imageIds`. */
  keepOnly(imageIds: Iterable<string>) {
    const keep = new Set(imageIds)
    for (const [id, url] of this.urls) {
      if (keep.has(id)) continue
      if (url) URL.revokeObjectURL(url)
      this.urls.delete(id)
    }
  }
}
