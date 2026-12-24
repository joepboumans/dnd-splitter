// Marker Texture uploads (#286): what makes a PNG a usable sprite sheet, and where each frame is in it.
import { describe, expect, it } from 'vitest'
import { spellCatalogue } from './areaEffects'
import { checkMarkerTexture, drawnTexture, frameRects, layoutsThatFit, readMarkerTexture, shownColour, uploadFromDraft } from './markerTexture'
import { draftFromSpell } from './spellDraft'
import { fakeJpeg, fakePng } from './testing'

describe('the frames of a sprite sheet', () => {
  it('lie side by side in a row', () => {
    expect(frameRects({ width: 192, height: 16 }, { frames: 3, layout: 'row' })).toEqual([
      { x: 0, y: 0, width: 64, height: 16 },
      { x: 64, y: 0, width: 64, height: 16 },
      { x: 128, y: 0, width: 64, height: 16 },
    ])
  })

  it('lie under each other in a column', () => {
    expect(frameRects({ width: 64, height: 32 }, { frames: 2, layout: 'column' })).toEqual([
      { x: 0, y: 0, width: 64, height: 16 },
      { x: 0, y: 16, width: 64, height: 16 },
    ])
  })

  it('are the whole image when there is one: a still', () => {
    for (const layout of ['row', 'column'] as const) expect(frameRects({ width: 65, height: 17 }, { frames: 1, layout })).toEqual([{ x: 0, y: 0, width: 65, height: 17 }])
  })

  it('must divide the image evenly', () => {
    expect(() => frameRects({ width: 100, height: 16 }, { frames: 3, layout: 'row' })).toThrow('100 px does not divide evenly into 3 frames')
    expect(() => frameRects({ width: 64, height: 50 }, { frames: 4, layout: 'column' })).toThrow('50 px does not divide evenly into 4 frames')
  })

  it('must be a whole number from 1 to 64', () => {
    for (const frames of [0, -1, 1.5, 65, Number.NaN, '2' as unknown as number]) {
      expect(() => frameRects({ width: 6400, height: 16 }, { frames, layout: 'row' })).toThrow('from 1 to 64')
    }
  })
})

describe('whether a sheet is a row or a column', () => {
  it('follows from its size when only one divides evenly', () => {
    expect(layoutsThatFit({ width: 65, height: 32 }, 4)).toEqual(['column'])
    expect(layoutsThatFit({ width: 64, height: 33 }, 4)).toEqual(['row'])
    expect(layoutsThatFit({ width: 65, height: 33 }, 4)).toEqual([])
  })

  it('when both do, starts with the one whose frames are wide, as the outline is', () => {
    expect(layoutsThatFit({ width: 2048, height: 16 }, 8)).toEqual(['row', 'column'])
    expect(layoutsThatFit({ width: 256, height: 128 }, 8)).toEqual(['column', 'row'])
  })
})

describe('checking an upload', () => {
  const png = fakePng(192, 16)

  it('gives the texture, with an id from its content', () => {
    const texture = checkMarkerTexture({ png, frames: 3, layout: 'row' })
    expect(texture).toEqual({ image: expect.stringMatching(/^marker-texture-[0-9a-f]+-33$/), frames: 3, layout: 'row' })
    expect(readMarkerTexture(texture)).toEqual(texture)
  })

  it('refuses anything but a PNG', () => {
    expect(() => checkMarkerTexture({ png: fakeJpeg(192, 16), frames: 3, layout: 'row' })).toThrow('must be a PNG')
    expect(() => checkMarkerTexture({ png: new Uint8Array([1, 2, 3]), frames: 1, layout: 'row' })).toThrow('must be a PNG')
    expect(() => checkMarkerTexture({ png: 'x' as unknown as Uint8Array, frames: 1, layout: 'row' })).toThrow('must be a PNG')
  })

  it('refuses sizes a screen cannot draw, which a small file can claim', () => {
    expect(() => checkMarkerTexture({ png: fakePng(0, 16), frames: 1, layout: 'row' })).toThrow('at most 8192 px')
    expect(() => checkMarkerTexture({ png: fakePng(8193, 16), frames: 1, layout: 'row' })).toThrow('at most 8192 px')
    expect(() => checkMarkerTexture({ png: fakePng(8192, 8192), frames: 1, layout: 'row' })).toThrow('16 megapixels')
  })

  it('refuses a wrong frame count or layout', () => {
    expect(() => checkMarkerTexture({ png, frames: 5, layout: 'row' })).toThrow('evenly')
    expect(() => checkMarkerTexture({ png, frames: 2, layout: 'grid' as 'row' })).toThrow('row or a column')
  })
})

describe('a texture named in a file', () => {
  it('is ignored when it is not one the app writes, such as a path', () => {
    const good = { image: 'marker-texture-1f-33', frames: 3, layout: 'row' }
    expect(readMarkerTexture(good)).toEqual(good)
    for (const bad of [undefined, null, 'x', { ...good, image: '../../secret' }, { ...good, frames: 0 }, { ...good, layout: 'grid' }]) expect(readMarkerTexture(bad)).toBeNull()
  })

  it('may be a built-in one by name, with or without a colour (#451)', () => {
    for (const builtIn of ['fire', 'cold', 'lightning', 'acid', 'necrotic', 'radiant', 'poison', 'psychic', 'darkness', 'smoke']) {
      expect(readMarkerTexture({ builtIn })).toEqual({ builtIn })
      expect(readMarkerTexture({ builtIn, colour: '#35C94a', note: 'mine' })).toEqual({ builtIn, colour: '#35c94a' })
    }
  })

  it('ignores an unknown name, and a wrong colour, which leaves the original one', () => {
    for (const builtIn of ['thunder', 'Fire', 'constructor', '', 7, null, ['fire']]) expect(readMarkerTexture({ builtIn, colour: '#35c94a' })).toBeNull()
    for (const colour of ['green', '#fff', '#35c94a80', 7, null, ['#35c94a']]) expect(readMarkerTexture({ builtIn: 'fire', colour })).toEqual({ builtIn: 'fire' })
  })
})

describe('the upload box', () => {
  const png = fakePng(128, 64)
  const draft = { png, frames: '1', layout: null }

  it('starts as a still, and takes the frame count the DM types', () => {
    expect(uploadFromDraft(draft)).toEqual({ ok: true, upload: { png, frames: 1, layout: 'row' }, layouts: ['row', 'column'] })
    expect(uploadFromDraft({ ...draft, frames: ' 2 ' })).toMatchObject({ ok: true, upload: { frames: 2, layout: 'row' } })
  })

  it('takes the row or column the DM picks, as long as it divides evenly', () => {
    expect(uploadFromDraft({ ...draft, frames: '4' })).toMatchObject({ upload: { layout: 'column' }, layouts: ['column', 'row'] })
    expect(uploadFromDraft({ ...draft, frames: '4', layout: 'row' })).toMatchObject({ upload: { layout: 'row' } })
    expect(uploadFromDraft({ png: fakePng(128, 63), frames: '4', layout: 'column' })).toMatchObject({ upload: { layout: 'row' }, layouts: ['row'] })
  })

  it('says why frames do not fit', () => {
    expect(uploadFromDraft({ ...draft, frames: '3' })).toEqual({ ok: false, error: '128 × 64 px does not divide evenly into 3 frames, in a row or a column' })
    for (const frames of ['', '0', '1.5', 'two', '65']) expect(uploadFromDraft({ ...draft, frames })).toEqual({ ok: false, error: 'The number of frames must be a whole number from 1 to 64' })
  })
})

describe('the colour an Effect Marker shows in (#453)', () => {
  const blueFire = { builtIn: 'fire', colour: '#2f7dff' } as const
  const inDefault = { damageType: 'fire', colour: '#e8452c' } as const

  it("is its texture's picked colour while it is in its damage type's default colour", () => {
    expect(shownColour(inDefault, blueFire)).toBe('#2f7dff')
  })

  it('is so too while it has no colour of its own, with a damage type or without', () => {
    expect(shownColour({ colour: null }, { builtIn: 'smoke', colour: '#35c94a' })).toBe('#35c94a')
    expect(shownColour({ damageType: 'fire', colour: null }, blueFire)).toBe('#2f7dff')
  })

  it("without a colour of its own or its texture's, is its damage type's, else the Theme's: null", () => {
    for (const texture of [{ builtIn: 'smoke' } as const, null]) {
      expect(shownColour({ damageType: 'fire', colour: null }, texture)).toBe('#e8452c')
      expect(shownColour({ colour: null }, texture)).toBeNull()
    }
  })

  it('stays the colour picked for the marker, another default included', () => {
    for (const colour of ['#e040d0', '#3d8bfd', '#ff7a1a']) expect(shownColour({ damageType: 'fire', colour }, blueFire)).toBe(colour)
    expect(shownColour({ colour: '#e8452c' }, blueFire)).toBe('#e8452c')
  })

  it("is the marker's own with a texture in its original colour, an upload or a plain line", () => {
    for (const texture of [{ builtIn: 'cold' } as const, { image: 'marker-texture-1f-33', frames: 1, layout: 'row' } as const, null]) expect(shownColour(inDefault, texture)).toBe('#e8452c')
  })
})

describe('the Marker Texture an Effect Marker is drawn with (#452)', () => {
  const chosen = {
    spells: new Map([['green-flames', { builtIn: 'fire' as const, colour: '#35c94a' }]]),
    damageTypes: new Map([['cold' as const, { builtIn: 'smoke' as const }]]),
  }

  it("is its Spell's choice, else its damage type's, else that one's default, else none", () => {
    expect(drawnTexture({ spellId: 'green-flames', damageType: 'cold' }, chosen)).toEqual({ builtIn: 'fire', colour: '#35c94a' })
    expect(drawnTexture({ spellId: 'srd:ice storm', damageType: 'cold' }, chosen)).toEqual({ builtIn: 'smoke' })
    expect(drawnTexture({ damageType: 'acid' }, chosen)).toEqual({ builtIn: 'acid' })
    expect(drawnTexture({ damageType: 'thunder' }, chosen)).toBeNull()
    expect(drawnTexture({ spellId: 'constructor' }, chosen)).toBeNull()
  })

  it('is Darkness and Smoke for the built-in Spells Darkness and Fog Cloud, as their Library copies start with', () => {
    const spell = (name: string) => spellCatalogue().find((s) => s.name === name)!
    for (const [name, builtIn] of [['Darkness', 'darkness'], ['Fog Cloud', 'smoke']]) {
      expect(drawnTexture({ spellId: spell(name).id }, chosen), name).toEqual({ builtIn })
      expect(draftFromSpell(spell(name)).texture, name).toEqual({ builtIn })
    }
    expect(spellCatalogue().filter((s) => s.texture)).toHaveLength(2)
  })
})
