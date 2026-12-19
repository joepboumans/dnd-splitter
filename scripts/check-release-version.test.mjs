import { describe, expect, it } from 'vitest'
import { releaseVersionError } from './check-release-version.mjs'

describe('releaseVersionError', () => {
  it('passes a tag that is v plus the package.json version', () => {
    expect(releaseVersionError('v1.0.1', '1.0.1')).toBeNull()
  })

  it('fails a tag whose version differs from package.json', () => {
    expect(releaseVersionError('v1.0.1', '0.1.0')).toBe('Tag v1.0.1 does not match package.json version 0.1.0 (expected tag v0.1.0).')
  })

  it('fails a tag without the v prefix', () => {
    expect(releaseVersionError('1.0.1', '1.0.1')).toMatch(/does not match/)
  })

  it('fails when there is no tag', () => {
    expect(releaseVersionError(undefined, '1.0.1')).toMatch(/does not match/)
  })
})
