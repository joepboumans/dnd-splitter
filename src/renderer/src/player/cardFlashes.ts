// The health flash on Turn Order Strip cards (ADR-0027): each draw compares with the Strip drawn last, starts a card's
// flash class when its Health Description changed, keeps it through redraws and takes it off after FLASH_MS.
import type { TurnOrderStripView } from '../../../core/types'
import { healthFlashes, type HealthFlash } from './stripLook'

/** How long a card flashes when its Health Description changes, in ms; matches the CSS animation. */
export const FLASH_MS = 1400

/** What the flash needs of a card element. */
export interface FlashableCard {
  classList: { add(...names: string[]): void; remove(...names: string[]): void }
  readonly offsetWidth: number
}

export class CardFlashes {
  /** The Strip last drawn, to see whose Health Description changed. */
  private previous: TurnOrderStripView | null = null
  /** Cards flashing now, by card id, until their timer ends it. */
  private flashing = new Map<string, { flash: HealthFlash; card: FlashableCard; timer: ReturnType<typeof setTimeout> }>()

  /**
   * After the Strip drew `strip` (null: no Combat), with `cardOf` each card's element by card id, which the draw has
   * just written afresh: starts the flashes it calls for and puts back those still going. Nothing flashes on the first
   * draw, so nothing does as Combat starts.
   */
  draw(strip: TurnOrderStripView | null, cardOf: (id: string) => FlashableCard | undefined) {
    const flashes = strip ? healthFlashes(this.previous, strip) : new Map<string, HealthFlash>()
    this.previous = strip
    if (!strip) {
      for (const { timer } of this.flashing.values()) clearTimeout(timer)
      this.flashing.clear()
      return
    }
    for (const [id, flash] of flashes) {
      const card = cardOf(id)
      if (card) this.start(id, card, flash)
    }
    for (const [id, going] of this.flashing) {
      const card = cardOf(id)
      if (!flashes.has(id) && card) {
        going.card = card
        card.classList.add(going.flash)
      }
    }
  }

  private start(id: string, card: FlashableCard, flash: HealthFlash) {
    const going = this.flashing.get(id)
    if (going) clearTimeout(going.timer)
    card.classList.remove('flash-worse', 'flash-better')
    // Reading the layout restarts the animation when the same flash comes again.
    void card.offsetWidth
    const timer = setTimeout(() => {
      const now = this.flashing.get(id)
      this.flashing.delete(id)
      now?.card.classList.remove(flash)
    }, FLASH_MS)
    this.flashing.set(id, { flash, card, timer })
    card.classList.add(flash)
  }
}
