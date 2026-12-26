import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

it('the Windows icon has a picture of its own for each small size', () => {
  const ico = readFileSync('build/icon.ico')
  const sizes = Array.from({ length: ico.readUInt16LE(4) }, (_, i) => ico[6 + 16 * i] || 256)

  expect(sizes).toEqual(expect.arrayContaining([16, 24, 32, 48, 256]))
})
