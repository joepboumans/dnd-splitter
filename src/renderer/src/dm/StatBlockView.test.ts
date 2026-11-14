import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { StatBlockFeature } from '../../../core/library'
import { Features } from './StatBlockView'
import { PlaceEffectContext } from './placeEffect'

/** The Stat Block's feature lines as the DM Screen renders them, with Place buttons on. */
function render(features: StatBlockFeature[]): string {
  return renderToStaticMarkup(
    createElement(PlaceEffectContext.Provider, { value: () => {} }, createElement(Features, { features, section: 'actions', casterTokenId: 'tok-1' })),
  )
}

describe('Features: Place buttons (ADR-0014, Place button first)', () => {
  it('puts the Place button of an area action at the start of its line, before the name', () => {
    const html = render([{ name: 'Fire Breath', text: 'The dragon exhales fire in a 60-foot cone.' }])
    const button = html.indexOf('aria-label="Place Fire Breath"')
    expect(button).toBeGreaterThan(-1)
    expect(button).toBeLessThan(html.indexOf('Fire Breath.</strong>'))
  })

  it('puts every area spell of a Spellcasting entry in front of its text', () => {
    const html = render([{ name: 'Spellcasting', text: '3rd level (3 slots): fireball\n5th level (1 slot): cone of cold' }])
    const name = html.indexOf('Spellcasting.</strong>')
    expect(html.indexOf('aria-label="Place Fireball"')).toBeGreaterThan(-1)
    expect(html.indexOf('aria-label="Place Fireball"')).toBeLessThan(name)
    expect(html.indexOf('aria-label="Place Cone of Cold"')).toBeLessThan(name)
  })

  it('renders no Place button for a feature without an area', () => {
    expect(render([{ name: 'Bite', text: 'Melee Weapon Attack: +5 to hit.' }])).not.toContain('aria-label="Place')
  })
})
