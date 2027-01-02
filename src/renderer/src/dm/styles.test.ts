import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync(join(__dirname, 'styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
/** Every value `property` gets outside the variables, as `selector { value }`. */
const valuesOf = (property: string) =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, selector, body]) =>
    [...body.matchAll(new RegExp(`(?:^|[;\\s])${property}:\\s*([^;]+)`, 'g'))].map(([, value]) => ({ rule: `${selector.trim()} { ${value.trim()} }`, value: value.trim() })),
  )
const loose = (property: string, allowed: RegExp) => valuesOf(property).filter((v) => !allowed.test(v.value)).map((v) => v.rule)

// Fonts, corner sizes and shadows are named once, on :root (#418), so every part of the interface shares them.
describe('styles.css', () => {
  it('has no loose corner size but round things and joined edges', () => {
    expect(valuesOf('border-radius').length).toBeGreaterThan(30)
    const corner = '(var\\(--radius-[a-z]+\\)|50%|0)'
    expect(loose('border(?:-[a-z]+)*-radius', new RegExp(`^${corner}( ${corner})*$`))).toEqual([])
  })

  it('has no loose shadow but rings and accent bars, which have no blur', () => {
    expect(valuesOf('box-shadow').length).toBeGreaterThan(10)
    const shadow = '(none|var\\(--shadow-[a-z]+\\)|(-?\\d+(px)? ){2}0 [^,]*(\\([^)]*\\))?[^,]*)'
    expect(loose('box-shadow', new RegExp(`^${shadow}(, ${shadow})*$`))).toEqual([])
  })

  it('names no font outside the variables', () => {
    expect(loose('font-family', /^(inherit|var\(--font-[a-z]+\))( !important)?$/)).toEqual([])
    expect(loose('font', /^(inherit|.* var\(--font-[a-z]+\))$/)).toEqual([])
  })

  it('opens every menu, dialog and panel softly, but for those named here (#421)', () => {
    const still: Record<string, string> = {
      tour: 'its bubble opens; the dimming behind it is there at once, as behind a dialog',
      'item-window': 'stands on the Map',
      vault: 'stands on the Map',
      className: 'FloatingBox, which gets its class from those two',
      'map-box': 'comes with a selection on the Map',
      hotbar: 'always there',
      dock: 'always there',
      'above-hotbar': 'comes with the tool in hand',
      panel: 'comes with the tool in hand',
      'send-box': 'always there',
      'send-box-warning': 'comes with what is unsent',
      'board-tools': 'always there',
      'combat-column-card': 'always there, or comes with a selection on the Map',
      'map-tabs': 'always there',
      'note-preview': 'a hover card',
      list: 'inside a box that opens',
      'conditions-box-list': 'inside a box that opens',
    }
    const classesIn = (text: string) => text.match(/(?<=\.)[a-z][\w-]*/g) ?? []
    const opening = new Set([...css.matchAll(/([^{}]+)\{[^{}]*animation: opening /g)].flatMap(([, selector]) => classesIn(selector)))
    expect(opening.size).toBeGreaterThan(10)
    // What floats over the DM View has one of these shadows; what opens has one of these roles.
    const floating = [...css.matchAll(/([^{}]+)\{[^{}]*box-shadow: var\(--shadow-(?:menu|box|window|search)\)/g)].map(([, selector]) => ({ at: selector.trim(), classes: classesIn(selector) }))
    const withRole = readdirSync(__dirname, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.tsx')).flatMap((file) => {
      const code = readFileSync(join(__dirname, file), 'utf8')
      return [...code.matchAll(/\srole="(?:dialog|alertdialog|menu|listbox)"/g)].map(({ index }) => {
        const tag = code.slice(Math.max(...[...code.slice(0, index).matchAll(/<[a-z]+\s/g)].map((m) => m.index)))
        return { at: `${file}: ${tag.slice(0, 80)}`, classes: tag.match(/className=[{"`]+([^"`}$]+)/)?.[1].trim().split(/\s+/) ?? [] }
      })
    })
    expect(floating.length).toBeGreaterThan(10)
    expect(withRole.length).toBeGreaterThan(15)
    expect([...floating, ...withRole].filter(({ classes }) => !classes.some((name) => opening.has(name) || name in still)).map(({ at }) => at)).toEqual([])
  })
})
