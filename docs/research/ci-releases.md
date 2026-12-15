# CI-built installers on GitHub Releases

Research for #256. Checked 2026-12-15. Code signing is out of scope.

## Starting point

- The repo is **public** (`gh repo view --json visibility`).
- Release `v1.0.0` is published (not a draft) with no assets. There is no `.github/workflows/`.
- `package.json` has `"version": "0.1.0"` and `build.publish: null`. `dist:linux` builds an AppImage and `dist:win` builds an NSIS installer into `release/`.
- The installed electron-builder is **25.1.8**. The only runtime dependency is `fflate`, which is pure JS, and no dependency has a `binding.gyp`, so there are no native modules to compile per platform.

## 1. How a tag push builds and attaches installers

A workflow with `on: push: tags: ['v*']` runs when a matching tag is pushed. Tag filters are matched against `refs/tags`, as in the docs' example `tags: [v2, v1.*]` ([workflow syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax)). Uploading to a release needs `permissions: contents: write`: "`contents: write` allows the action to create a release" (same page). Creating a release requires the Contents (write) permission ([permissions for GitHub Apps](https://docs.github.com/en/rest/authentication/permissions-required-for-github-apps?apiVersion=2022-11-28)).

There are two ways to get the files onto the release.

**A. electron-builder publishes them** (`--publish always` with `GH_TOKEN`). electron-builder's own guide shows this as a matrix over OSes ([electron-builder GitHub Actions guide](https://github.com/electron-userland/electron-builder/blob/master/website/docs/features/github-actions.md)). For this repo it has three traps. All three were checked in the installed 25.1.8 source, `node_modules/electron-publish/out/gitHubPublisher.js`:
- The release tag is **derived from `package.json`'s version**: `this.tag = vPrefixedTagName === false ? version : \`v${version}\``. A push of `v1.0.0` while `package.json` says `0.1.0` would target `v0.1.0` and create a new release for it, not upload to `v1.0.0`.
- If the matching release is already published, electron-builder **refuses to upload when it was published more than 2 hours ago** ("existing release published more than 2 hours ago"), unless `EP_GH_IGNORE_TIME` is set. The existing `v1.0.0` release is in that state.
- `build.publish: null` turns publishing off, so the config would have to change too.
- On top of that, publishing rules change between versions. In v27 "implicit publishing was removed": you must pass `--publish` explicitly ([publish docs, master](https://github.com/electron-userland/electron-builder/blob/master/website/docs/publish.md)). v25 still guesses the policy from CI and tags (`PublishManager.js`, "CI detected").

**B. Build with `--publish never` (the current scripts), then upload with `gh release upload`.** The tag in `github.ref_name` names the release, so no hidden rules apply. `gh` is preinstalled on GitHub-hosted runners and accepts `--clobber` to replace assets. `build.publish: null` can stay as it is. This is the simpler path for this repo.

Sketch (option B, hosted runners):

```yaml
name: Release
on:
  push:
    tags: ['v*']
permissions:
  contents: write
jobs:
  build:
    strategy:
      matrix:
        include:
          - os: ubuntu-latest
            script: dist:linux
            files: release/*.AppImage
          - os: windows-latest
            script: dist:win
            files: release/*.exe
    runs-on: ${{ matrix.os }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20, cache: npm }
      - name: Tag must match package.json version
        shell: bash
        run: test "v$(node -p 'require("./package.json").version')" = "$GITHUB_REF_NAME"
      - run: npm ci
      - run: npm run ${{ matrix.script }}
      - name: Attach to release
        shell: bash
        env: { GH_TOKEN: '${{ github.token }}' }
        run: |
          gh release view "$GITHUB_REF_NAME" >/dev/null 2>&1 || gh release create "$GITHUB_REF_NAME" --verify-tag --generate-notes
          gh release upload "$GITHUB_REF_NAME" ${{ matrix.files }} --clobber
```

(The two matrix jobs race to create the release. If that bites, add a small first job that creates it and have the build jobs use `needs:`.)

## 2. Cost of GitHub-hosted runners

From [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions):
- **Public repos: standard GitHub-hosted runners are free** and do not count against included usage. This covers `windows-latest` as well. This repo is public, so option B above costs nothing.
- Private repos on GitHub Free: the allowance is **$12/month of included compute**, "expressed as a monetary amount, not a fixed number of minutes". At the listed rates of $0.006/min for Linux 2-core and $0.010/min for Windows 2-core, that is roughly 2,000 Linux minutes (my arithmetic). One release run of a few minutes per OS would be a small part of that.
- Self-hosted runners are free to use. Their usage "does not reduce the included compute usage". You pay for the machine yourself ([self-hosted runners](https://docs.github.com/en/actions/concepts/runners/self-hosted-runners)).

## 3. Can a self-hosted Linux/WSL2 runner build the NSIS installer?

**Yes, with Wine.** It does not need Windows. electron-builder documents "Build for Windows on Linux": install Wine 2.0+, and Mono only for Squirrel.Windows ("NSIS doesn't require Mono"). It recommends the `ghcr.io/electron-userland/builder:wine` Docker image instead of installing these by hand ([multi-platform build](https://github.com/electron-userland/electron-builder/blob/master/website/docs/features/multi-platform-build.md)). The limit is native dependencies: "You cannot build for Windows using Docker if your app has native dependencies that don't use prebuild". This app has none today. Building the AppImage on Linux needs no extra tools.

Runner caveats:
- Supported Linux hosts include Ubuntu 20.04+ and Debian 10+. The host needs only **outbound HTTPS on 443**. If no runner is online, a job "will remain queued until a runner comes online", and fails after 24 hours ([self-hosted runner reference](https://docs.github.com/en/actions/reference/runners/self-hosted-runners)). WSL2 is not mentioned in the docs, so a WSL2 Ubuntu counts as an Ubuntu host as far as GitHub is concerned. It only runs jobs while WSL and the runner service are up.
- The runner updates itself, but "you are responsible for" the OS and other software (same page).

## 4. Security of a self-hosted runner on a public repo

GitHub's [secure use reference](https://docs.github.com/en/actions/reference/security/secure-use) says self-hosted runners "should almost never be used for public repositories" because "any user can open pull requests against the repository and compromise the environment". It also says they "can be persistently compromised by untrusted code in a workflow". The page further notes that environment protections do not isolate these workflows. Fork PR runs can be set to need maintainer approval ([approve runs from forks](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/approve-runs-from-forks)), but that relies on someone reviewing every workflow change by hand. On a WSL2 runner, a compromise reaches the user's own machine. WSL2 can read the Windows drives under `/mnt/c` by default.

A tag-only workflow lowers the risk, because only people with push access can push tags. But the runner's label can be targeted by any workflow file in a PR, so the risk is not gone.

## 5. Keeping `package.json` version in step with the tag

- `npm version <x.y.z>` in a git repo "will also create a version commit and tag" ([npm version](https://docs.npmjs.com/cli/v10/commands/npm-version)). The tag prefix defaults to `"v"` ([npm config `tag-version-prefix`](https://docs.npmjs.com/cli/v10/using-npm/config)). So the release flow is `npm version 1.0.1 && git push --follow-tags`, and the tag and version cannot differ.
- Guard it in CI anyway: fail the job when `v<package.json version>` ≠ `$GITHUB_REF_NAME` (the step in the sketch). The other option is to write the version from the tag in CI (`npm --no-git-tag-version version ${GITHUB_REF_NAME#v}`). That gives installers whose version matches the tag but leaves the repo's `package.json` stale, so the guard is the better choice.
- Electron-builder takes the installer file names and the app version from `package.json`. Today a `v1.0.0` tag would produce `…0.1.0…` files.

## Recommendation

1. **Use GitHub-hosted runners, not a self-hosted one.** The repo is public, so they are free, including Windows. GitHub's own guidance is against self-hosted runners on public repos.
2. Use a tag-push workflow as in the sketch (option B): `ubuntu-latest` runs `dist:linux`, `windows-latest` runs `dist:win` natively, so no Wine is needed. `gh release upload` attaches the files, and `--publish never` and `publish: null` stay as they are.
3. Release with `npm version X.Y.Z && git push --follow-tags`, plus the CI guard that fails on a mismatch.
4. For the existing empty `v1.0.0`, either bump `package.json` to `1.0.0`, move the tag to that commit and rerun, or skip to `v1.0.1`. Moving a published tag is visible to anyone who fetched it. Releasing `v1.0.1` is the cleaner choice.
5. Building on WSL2 with Wine remains a fallback for local or offline builds (`npm run dist:win` after installing Wine, or in the `builder:wine` image), not for CI.
