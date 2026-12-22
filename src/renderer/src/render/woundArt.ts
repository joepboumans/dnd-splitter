/// <reference types="vite/client" />
import { WOUND_LAYERS, type RgbaImage, type WoundArt, type WoundLayer } from './wounds'

// Any PNG dropped into a folder is used, with no code change.
const FOLDERS: Record<WoundLayer, Record<string, string>> = {
  scratch: import.meta.glob('../assets/wounds/scratch/*.png', { eager: true, query: '?url', import: 'default' }),
  blood: import.meta.glob('../assets/wounds/blood/*.png', { eager: true, query: '?url', import: 'default' }),
  crack: import.meta.glob('../assets/wounds/crack/*.png', { eager: true, query: '?url', import: 'default' }),
}

/** The Wounds art in each folder of `assets/wounds/`, in name order. */
export function woundArtFiles(): Record<WoundLayer, { name: string; url: string }[]> {
  const files = (layer: WoundLayer) =>
    Object.entries(FOLDERS[layer])
      .map(([path, url]) => ({ name: path.slice(path.lastIndexOf('/') + 1), url }))
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  return { scratch: files('scratch'), blood: files('blood'), crack: files('crack') }
}

let loading: Promise<WoundArt> | null = null

/** The Wounds art decoded to pixels, loaded once. A picture that fails to load is left out. */
export function loadWoundArt(): Promise<WoundArt> {
  loading ??= (async () => {
    const files = woundArtFiles()
    const entries = await Promise.all(
      WOUND_LAYERS.map(async (layer) => {
        const images = await Promise.all(files[layer].map((f) => decode(f.url).catch(() => null)))
        return [layer, images.filter((i): i is RgbaImage => i !== null)] as const
      }),
    )
    return Object.fromEntries(entries) as WoundArt
  })()
  return loading
}

async function decode(url: string): Promise<RgbaImage> {
  // An <img>, not fetch, so the packaged app's file: URLs load too.
  const image = new Image()
  image.src = url
  await image.decode()
  const canvas = new OffscreenCanvas(image.naturalWidth, image.naturalHeight)
  const context = canvas.getContext('2d')!
  context.drawImage(image, 0, 0)
  return context.getImageData(0, 0, image.naturalWidth, image.naturalHeight)
}
