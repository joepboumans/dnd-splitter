// Release guard (#280): the pushed tag must be `v` + package.json's version, since electron-builder names the
// installers and update files from package.json. Usage: node scripts/check-release-version.mjs [tag]
// (defaults to GITHUB_REF_NAME, which GitHub Actions sets to the tag name).
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** @param {string | undefined} tag @param {string} version @returns {string | null} */
export function releaseVersionError(tag, version) {
  return tag === `v${version}` ? null : `Tag ${tag} does not match package.json version ${version} (expected tag v${version}).`
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  const error = releaseVersionError(process.argv[2] ?? process.env.GITHUB_REF_NAME, version)
  if (error) {
    console.error(error)
    process.exit(1)
  }
  console.log(`Tag matches package.json version ${version}.`)
}
