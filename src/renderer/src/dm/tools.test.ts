import { describe, expect, it } from 'vitest'
import { railToolInfo, toolForKey, tooltip } from './tools'

describe('tool shortcuts', () => {
  it('M picks Sphere from any other tool', () => {
    expect(toolForKey('m', 'select')).toBe('sphere')
    expect(toolForKey('m', 'rectangle')).toBe('sphere')
  })

  it('pressing M again cycles Sphere → Cone → Line → Cube → Sphere', () => {
    expect(toolForKey('m', 'sphere')).toBe('cone')
    expect(toolForKey('m', 'cone')).toBe('line')
    expect(toolForKey('m', 'line')).toBe('cube')
    expect(toolForKey('m', 'cube')).toBe('sphere')
  })

  it('letter shortcuts pick their tool, upper or lower case', () => {
    expect(toolForKey('s', 'cone')).toBe('select')
    expect(toolForKey('V', 'select')).toBe('viewport')
    expect(toolForKey('p', 'select')).toBe('polygon')
    expect(toolForKey('b', 'select')).toBe('rectangle')
    expect(toolForKey('e', 'select')).toBe('corners')
    expect(toolForKey('c', 'select')).toBe('calibrate')
  })

  it('other keys are not tool shortcuts', () => {
    expect(toolForKey('x', 'select')).toBeNull()
    expect(toolForKey('Shift', 'select')).toBeNull()
  })
})

describe('tooltips', () => {
  it('give the tool name and shortcut', () => {
    expect(tooltip(railToolInfo('rectangle'))).toBe('Rectangle (B)')
    expect(tooltip(railToolInfo('cube'))).toBe('Cube (M)')
  })
})
