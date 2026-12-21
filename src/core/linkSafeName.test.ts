import { describe, expect, it } from 'vitest'
import { linkSafeName } from './linkSafeName'

describe('linkSafeName', () => {
  it('turns [ and ] into ( and ), and drops # ^ |, which Obsidian forbids in a linked name', () => {
    expect(linkSafeName('Church of Abbathor - Night [21x29].png')).toBe('Church of Abbathor - Night (21x29).png')
    expect(linkSafeName('Map #2 ^v1 | final.png')).toBe('Map 2 v1  final.png')
  })

  it('leaves a name that links fine as it is', () => {
    expect(linkSafeName('Campfire.jpg')).toBe('Campfire.jpg')
    expect(linkSafeName('Pasted image 20261220101500.png')).toBe('Pasted image 20261220101500.png')
  })
})
