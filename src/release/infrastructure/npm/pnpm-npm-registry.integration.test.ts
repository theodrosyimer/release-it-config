/**
 * npm's answers as pnpm prints them, read through a `pnpm` that prints one of them, and what pnpm
 * itself accepts to publish, through the real one, dry.
 */
import { execFileSync } from 'node:child_process'
import { chmodSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { PnpmNpmRegistry } from '#/release/infrastructure/npm/pnpm-npm-registry'
import {
  createMonorepoFilesFixture,
  createPackageJsonFixture,
  createScratchProjectFixture,
} from '#/release/infrastructure/project/scratch-project.fixture'

/** A folder holding a `pnpm` that prints the text on standard output and exits with the code. */
const createPnpmFixture = (stdout: string, exitCode: number) => {
  const folder = mkdtempDisposableSync(join(tmpdir(), 'release-it-config-pnpm-'))
  writeFileSync(join(folder.path, 'answer.txt'), stdout)
  const pnpm = join(folder.path, 'pnpm')
  writeFileSync(pnpm, `#!/bin/sh\ncat '${join(folder.path, 'answer.txt')}'\nexit ${exitCode}\n`)
  chmodSync(pnpm, 0o755)
  vi.stubEnv('PATH', [folder.path, process.env['PATH']].join(delimiter))

  return folder
}

/** A folder holding an `npx` that refuses, printing the text on standard error. */
const createNpxFixture = (stderr: string) => {
  const folder = mkdtempDisposableSync(join(tmpdir(), 'release-it-config-npx-'))
  writeFileSync(join(folder.path, 'answer.txt'), stderr)
  const npx = join(folder.path, 'npx')
  writeFileSync(npx, `#!/bin/sh\ncat '${join(folder.path, 'answer.txt')}' >&2\nexit 1\n`)
  chmodSync(npx, 0o755)
  vi.stubEnv('PATH', [folder.path, process.env['PATH']].join(delimiter))

  return folder
}

/** A folder holding a `pnpm` that runs the real one with `--dry-run`: its checks, no publish, no retry. */
const createDryPnpmFixture = () => {
  const folder = mkdtempDisposableSync(join(tmpdir(), 'release-it-config-pnpm-'))
  const realPnpm = execFileSync('which', ['pnpm'], { encoding: 'utf8' }).trim()
  const pnpm = join(folder.path, 'pnpm')
  writeFileSync(pnpm, `#!/bin/sh\nexec '${realPnpm}' "$@" --dry-run --config.fetchRetries=0\n`)
  chmodSync(pnpm, 0o755)
  vi.stubEnv('PATH', [folder.path, process.env['PATH']].join(delimiter))

  return folder
}

/** A project tagged v1.2.0, that tag checked out on no branch; its registry answers nothing. */
const createAtTagFixture = (files: Record<string, string>) => {
  const scratch = createScratchProjectFixture({
    ...files,
    '.npmrc': 'registry=http://127.0.0.1:9/\n',
  })
  scratch.tag('v1.2.0')
  scratch.checkOut('v1.2.0')

  return { root: scratch.root, [Symbol.dispose]: () => scratch.remove() }
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('release-it-config/release/publish-to-npm', () => {
  describe('Scenario: npm does not list the release yet', () => {
    it('lists no version when pnpm prints its 404 on standard output, as it does with --json', () => {
      // pnpm 12.30.1, `pnpm view @thyi/affected-files versions --json`, right after its first publish
      using folder = createPnpmFixture(
        '{"error":{"code":"ERR_PNPM_FETCH_404","message":"GET https://registry.npmjs.org/@acme%2ftool: Not Found - 404"}}\n',
        1,
      )

      expect(new PnpmNpmRegistry(folder.path).listVersions('@acme/tool')).toEqual([])
    })
  })

  describe('Scenario: npm holds the package and not its latest release', () => {
    it('tells a version npm lacks from one it could not ask about', () => {
      // pnpm 12.11.2, `pnpm view @thyi/note-copies@0.1.1 version`, 2026-12-22
      using folder = createPnpmFixture(
        'Error: ERR_PNPM_PACKAGE_NOT_FOUND\n\n  × No matching version found for @acme/tool@1.2.0\n',
        1,
      )

      expect(new PnpmNpmRegistry(folder.path).holdsVersion('@acme/tool', '1.2.0')).toBe(false)
    })

    it('holds a version pnpm prints', () => {
      using folder = createPnpmFixture('1.2.0\n', 0)

      expect(new PnpmNpmRegistry(folder.path).holdsVersion('@acme/tool', '1.2.0')).toBe(true)
    })

    it('stops when npm cannot be asked', () => {
      using folder = createPnpmFixture('Error: ERR_PNPM_META_FETCH_FAIL\n', 1)

      expect(() => new PnpmNpmRegistry(folder.path).holdsVersion('@acme/tool', '1.2.0')).toThrow(
        'pnpm view @acme/tool@1.2.0 failed',
      )
    })
  })

  describe("Scenario: The owner publishes from the release's tag, main having moved past it", () => {
    it('publishes the package', () => {
      using _pnpm = createDryPnpmFixture()
      using project = createAtTagFixture({
        'package.json': createPackageJsonFixture({ packageManager: undefined }),
      })

      expect(new PnpmNpmRegistry(project.root).publish()).toBe(true)
    })

    it("publishes a monorepo's packages", () => {
      using _pnpm = createDryPnpmFixture()
      using project = createAtTagFixture({
        ...createMonorepoFilesFixture(),
        'package.json': createPackageJsonFixture({
          name: 'acme',
          private: true,
          packageManager: undefined,
        }),
      })

      expect(new PnpmNpmRegistry(project.root).publishWorkspace()).toBe(true)
    })
  })

  describe('Scenario: The package already has its trusted publisher', () => {
    it("takes npm's 409 on an existing trusted publisher as done", () => {
      // npm 12's answer to a second `npm trust github` for @thyi/affected-files, 2026-12-21
      using folder = createNpxFixture(
        'npm error code E409\nnpm error 409 Conflict - POST https://registry.npmjs.org/-/package/@acme%2ftool/trust - a trusted publisher configuration that a token could also match already exists for this package; list the package trusted publishers to find it\n',
      )

      expect(new PnpmNpmRegistry(folder.path).trust('@acme/tool', 'acme/tool', 'release.yml')).toBe(
        true,
      )
    })

    it('fails on any other refusal', () => {
      using folder = createNpxFixture('npm error code EOTP\n')

      expect(new PnpmNpmRegistry(folder.path).trust('@acme/tool', 'acme/tool', 'release.yml')).toBe(
        false,
      )
    })
  })

  describe("Scenario: The owner publishes a package with npm's stage placeholder", () => {
    it('lists every version npm holds', () => {
      using folder = createPnpmFixture('["0.0.0-stage","1.2.0"]\n', 0)

      expect(new PnpmNpmRegistry(folder.path).listVersions('@acme/tool')).toEqual([
        '0.0.0-stage',
        '1.2.0',
      ])
    })
  })
})
