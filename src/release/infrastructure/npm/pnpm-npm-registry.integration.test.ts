/** npm's answers as pnpm prints them, read through a `pnpm` that prints one of them. */
import { chmodSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { PnpmNpmRegistry } from '#/release/infrastructure/npm/pnpm-npm-registry'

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
