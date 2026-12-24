// The Handouts on the Table View window (#319): HTML cards over everything, so over Fog too, upright like the Token Labels.
import type { Container } from 'pixi.js'
import type { HandoutView } from '../../../core/types'
import { api } from '../api'
import { CARD_BASE, CARD_CSS, cardElement, cardTransform } from '../render/handoutCard'

export function handoutLayer() {
  const root = Object.assign(document.createElement('div'), { id: 'handouts' })
  root.style.cssText = 'position:fixed;overflow:hidden;pointer-events:none;'
  document.head.append(Object.assign(document.createElement('style'), { textContent: CARD_CSS }))
  document.body.append(root)
  let shown: HandoutView[] = []
  let drawnKey = ''
  /** Object URLs of the images by id, fetched as bytes once each (never paths); a failed fetch is tried again on the next draw. */
  const urls = new Map<string, Promise<string | null>>()
  const url = (id: string) => {
    if (!urls.has(id)) {
      const pending = api.handoutImage(id).then((r) => (r.ok ? URL.createObjectURL(new Blob([r.bytes as Uint8Array<ArrayBuffer>])) : null))
      urls.set(id, pending)
      void pending.then((u) => u || (urls.get(id) === pending && urls.delete(id)))
    }
    return urls.get(id)!
  }
  return {
    draw(handouts: HandoutView[]) {
      const key = JSON.stringify(handouts)
      if (key === drawnKey) return
      drawnKey = key
      shown = handouts
      const used = new Set(handouts.flatMap((h) => h.images))
      for (const [id, pending] of urls) {
        if (used.has(id)) continue
        urls.delete(id)
        void pending.then((u) => u && URL.revokeObjectURL(u))
      }
      root.replaceChildren(
        ...handouts.map((h) => {
          const el = cardElement(h.html)
          el.dataset.handout = h.id
          el.querySelectorAll('img').forEach((img) => {
            const id = h.images[Number(img.dataset.image)]
            if (id) void url(id).then((u) => u && (img.src = u))
          })
          return el
        }),
      )
    },
    /** Places the cards on the Map as `world` draws it, inside the Player Display's `box` on the window. */
    layout(world: Container, box: { left: number; top: number; width: number; height: number }) {
      Object.assign(root.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` })
      shown.forEach((h, i) => {
        const at = world.toGlobal({ x: h.x, y: h.y })
        ;(root.children[i] as HTMLElement).style.transform = cardTransform({ x: at.x - box.left, y: at.y - box.top }, 0, (h.width / CARD_BASE) * world.scale.x)
      })
    },
  }
}
