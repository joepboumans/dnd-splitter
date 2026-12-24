import type { Locator, Page } from '@playwright/test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

/** The drawing (path data) of a Phosphor icon in regular weight, by the name phosphoricons.com and the spec use ("corners-out"). */
export async function phosphor(name: string): Promise<string> {
  const component = name.replace(/(^|-)(\w)/g, (_, _dash, letter: string) => letter.toUpperCase()) + 'Icon'
  // Its own file: the whole package is 3,000 files, which take 20 s and more to read on a busy computer.
  const icons = (await import(`@phosphor-icons/react/dist/ssr/${component.slice(0, -'Icon'.length)}`).catch(() => ({}))) as Record<string, Parameters<typeof createElement>[0]>
  if (!icons[component]) throw new Error(`Phosphor has no icon "${name}"`)
  return renderToStaticMarkup(createElement(icons[component], { weight: 'regular' } as object)).match(/ d="([^"]+)"/)![1]
}

/** The drawing of the one icon in `host`. */
export const drawingIn = (host: Locator): Promise<string | null> => host.locator('svg path').first().getAttribute('d')

/**
 * What is wrong with the icons shown in `page`: one squeezed to nothing, an icon-only button without a name or with its
 * icon off centre, an icon read out as a picture of its own, a Lucide drawing other than Select and Cone, or a text
 * character (✕, ↺, ⋮⋮) where an icon belongs.
 */
export function iconFaults(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const faults: string[] = []
    let icons = 0
    for (const svg of document.querySelectorAll<SVGSVGElement>('svg:not(.condition-icon-preview)')) {
      if (!svg.checkVisibility({ visibilityProperty: true })) continue
      icons++
      const button = svg.closest('button, summary, label.button')
      const name = button?.getAttribute('aria-label') ?? button?.getAttribute('title') ?? button?.textContent?.trim() ?? ''
      const at = `${name || svg.parentElement!.className}: `
      const icon = svg.getBoundingClientRect()
      if (icon.width < 8 || Math.abs(icon.width - icon.height) > 0.5) faults.push(`${at}${icon.width}×${icon.height} px`)
      if (svg.getAttribute('aria-hidden') !== 'true') faults.push(`${at}not hidden from screen readers`)
      if (svg.classList.contains('lucide') && !svg.matches('.lucide-mouse-pointer-2, .lucide-cone')) faults.push(`${at}${svg.getAttribute('class')}`)
      if (!button || button.textContent!.trim() || button.querySelectorAll('svg').length > 1) continue
      if (!name) faults.push(`${button.outerHTML.slice(0, 80)}: no name`)
      const box = button.getBoundingClientRect()
      const off = [icon.x + icon.width / 2 - box.x - box.width / 2, icon.y + icon.height / 2 - box.y - box.height / 2]
      if (off.some((d) => Math.abs(d) > 1)) faults.push(`${at}icon off centre by ${off.map((d) => d.toFixed(1))} px`)
    }
    // Left as they are: an Area's Reveal State, the Ruler's ✕ on the Map, a Character Sheet's proficiency marks, a Note's text.
    const kept = '.reveal, .ruler-remove, .cs-mark, .note-live, .note-preview'
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (texts.nextNode()) {
      const [text, host] = [texts.currentNode.textContent!.trim(), texts.currentNode.parentElement!]
      const control = host.closest('button, summary, label.button, [role="button"], [role^="menuitem"], [role="option"]')
      const drawn = /^[←-⇿⌀-⏿■-➿⬀-⯿⋮]+$/.test(text) || (control && (/^[←-⇿⌀-⏿■-➿⬀-⯿⋮]/.test(text) || /^[×−+-]$/.test(control.textContent!.trim())))
      if (drawn && !host.closest(kept) && host.checkVisibility({ visibilityProperty: true })) faults.push(`${control?.getAttribute('aria-label') ?? host.className}: "${text}" is a text character, not an icon`)
    }
    return icons ? faults : ['no icons shown']
  })
}
