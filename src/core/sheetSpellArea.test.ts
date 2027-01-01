// The area a sheet's words give a spell (#488). The wordings are those an MPMB sheet uses, of both editions; the spells are invented.
import { describe, expect, it } from 'vitest'
import { areaInSheetWords } from './sheetSpellArea'

const area = (summary: string | null, range: string | null = '120 ft') => {
  const found = areaInSheetWords(range, summary)
  return found && [found.shape, found.size, ...(found.width === undefined ? [] : [found.width])].join(' ')
}

describe('the area in a sheet\u2019s words (#488)', () => {
  it.each([
    ['S:15-ft cone', 'cone 15'],
    ['S:15ft cone', 'cone 15'],
    ['Self (15-foot cone)', 'cone 15'],
    ['S:10-ft rad', 'sphere 10'],
    ['5-ft rad', 'sphere 5'],
    ['S:15ft cube', 'cube 15'],
    ['S:100-ft line', 'line 100 5'],
    ['S:4.5m con', 'cone 15'],
  ])('is the one in the range, when that has one: %s', (range, expected) => {
    expect(area(null, range)).toBe(expected)
    expect(area('20-ft cube explodes', range)).toBe(expected)
  })

  it('has a line\u2019s width from the summary', () => {
    expect(area('100-ft long 10-ft wide; 8d6 Cold dmg', 'S:100-ft line')).toBe('line 100 10')
  })

  it.each([
    ['20-ft rad; 8d6 Fire dmg; save halves', 'sphere 20'],
    ['All in 20ft rad take 2d8 Cold dmg', 'sphere 20'],
    ['All in 20 ft radius take 2d8 Cold dmg', 'sphere 20'],
    ['5-ft rad 40-ft high; 2d10 Radiant dmg', 'cylinder 5'],
    ['10-ft rad, 40-ft high cylinder of ash', 'cylinder 10'],
    ['20-ft rad 20-ft high cyl', 'cylinder 20'],
    ['4\u00D7 40-ft rad; 20d6 Fire dmg', 'sphere 40'],
    ['10-ft dia sphere rolls 30 ft', 'sphere 5'],
    ['20-ft+20-ft/SL rad of mist', 'sphere 20'],
    ['10+5/SL-ft rad; crea save or are muddled', 'sphere 10'],
    ['20ft + 20ft/SL radius of mist', 'sphere 20'],
    ['15-ft cone of colours', 'cone 15'],
    ['20-ft cube; crea in it save or glow', 'cube 20'],
    ['10 connected 10-ft cubes of fire', 'cube 10'],
    ['5+5/SL-ft cube of wood', 'cube 5'],
    ['100+100/SL ft cube is warded', 'cube 100'],
    ['20-ft square of vines', 'cube 20'],
    ['20ft sq of oil', 'cube 20'],
    ['100-ft long 5-ft wide line; 8d6 Lightning dmg', 'line 100 5'],
    ['60-ft long, 10-ft wide line of wind', 'line 60 10'],
    ['60\u00D75ft line; 6d8 Radiant dmg', 'line 60 5'],
    ['60\u00D71\u00D720ft (l\u00D7w\u00D7h) or 10ft rad', 'line 60 1'],
    ['10ft rad or 10 10ft\u00D710ft panels', 'sphere 10'],
    ['6-m rad; 8d6 Fire dmg', 'sphere 20'],
    ['4,5-m cone of ash', 'cone 15'],
  ])('is else the first in the summary: %s', (summary, expected) => {
    expect(area(summary)).toBe(expected)
  })

  it.each([
    ['a light', '20-ft rad bright light, 20-ft rad dim light'],
    ['a light, named first', 'Obj sheds light: bright 20-ft rad and dim 20-ft rad'],
    ['how far a sound goes', '1 crea takes 1d6 Thunder dmg; 100-ft rad audible'],
    ['the size of a target', '1 obj of up to 10-ft cube turns to ash'],
    ['a distance', '2 crea within 30 ft of each other are bound'],
    ['a distance to go', 'I teleport 30 ft'],
    ['a diameter no marker can have', '5-ft dia sphere of fire'],
    ['a size in the range', 'See the range cell for the area'],
    ['minutes', 'Lasts 10 min; 5 cones of paper fold'],
    ['what it can mend (Mending, 2024)', 'Mends 1 obj: a crack that fits in a 1-ft cube'],
    ['the size of a target that fits in it', 'Hides 1 obj that fits inside a 10-ft cube'],
    ['what it makes something else of (Stone Shape, 2024)', 'Shape 5-ft cube of clay into any form; no fine work'],
    ['a place elsewhere (Demiplane, 2014)', 'Opens a way to a demiplane of 30-ft cube; it shuts when the spell ends'],
    ['how far it knows of, in miles, and less far elsewhere (Commune with Nature, 2014)', 'Learn 3 things of the land in 3 miles rad (300 ft rad underground)'],
    ['an object smaller than a square', '1-ft cube of sand takes a rough form'],
    ['a box smaller than a square', 'Sends 3\u00D73\u00D73 ft box of goods to a named crea'],
  ])('is none for %s', (_, summary) => {
    expect(area(summary)).toBeNull()
  })

  it('goes on to the next one after one that is a light or a target\u2019s size', () => {
    expect(area('10-ft rad dim light; as an action 20-ft cube explodes')).toBe('cube 20')
    expect(area('1 obj that fits in a 5-ft cube bursts; 20-ft rad 2d6 Fire dmg')).toBe('sphere 20')
  })

  it('is the first one in feet when one in miles comes after it', () => {
    expect(area('1 a: 100-ft rad of thorns; 8 h: 1 mile dia of crops')).toBe('sphere 100')
  })

  it.each([null, '', '\u2014', 'Self', 'S:5-mile rad', '9999999999999999999999 ft cube'])('is none for a range and summary that give none: %s', (words) => {
    expect(area(words, words)).toBeNull()
  })
})
