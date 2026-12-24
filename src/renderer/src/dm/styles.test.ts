import { readFileSync } from 'node:fs'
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
})
