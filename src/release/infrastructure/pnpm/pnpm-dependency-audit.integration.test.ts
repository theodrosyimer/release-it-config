/** pnpm's audit as pnpm 12.11.2 prints it, read through a `pnpm` that prints the same. */
import { chmodSync, writeFileSync } from 'node:fs'
import { delimiter, join } from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { PnpmDependencyAudit } from '#/release/infrastructure/pnpm/pnpm-dependency-audit'
import {
  type ScratchProject,
  createScratchProjectFixture,
} from '#/release/infrastructure/project/scratch-project.fixture'

const scratches: Array<ScratchProject> = []

afterEach(() => {
  vi.unstubAllEnvs()

  for (const scratch of scratches.splice(0)) scratch.remove()
})

const createReport = (paths: Record<string, Array<string>>): string =>
  JSON.stringify({
    advisories: Object.fromEntries(
      Object.entries(paths).map(([name, found], id) => [
        id,
        { module_name: name, findings: [{ version: '1.0.0', paths: found }] },
      ]),
    ),
  })

/** A project, and a `pnpm` that prints the reports given and whose `--fix` writes the text given. */
const createAudited = (all: string, shipped: string, fixed: string): ScratchProject => {
  const scratch = createScratchProjectFixture({
    'pnpm-workspace.yaml': "minimumReleaseAgeExclude:\n  - '@thyi/*'\noverrides:\n  own: 1.0.0\n",
    'bin/all.txt': all,
    'bin/shipped.txt': shipped,
    'bin/fixed.txt': fixed,
  })
  scratches.push(scratch)
  const bin = join(scratch.root, 'bin')
  writeFileSync(
    join(bin, 'pnpm'),
    `#!/bin/sh\ncase "$*" in\n  *--fix*) cat '${bin}/fixed.txt' > pnpm-workspace.yaml; exit 0 ;;\n  *--prod*) cat '${bin}/shipped.txt' ;;\n  *) cat '${bin}/all.txt' ;;\nesac\nexit 1\n`,
  )
  chmodSync(join(bin, 'pnpm'), 0o755)
  vi.stubEnv('PATH', [bin, process.env['PATH']].join(delimiter))

  return scratch
}

describe('release-it-config/release/fix-vulnerabilities', () => {
  describe('Scenario: A vulnerability has no fix yet', () => {
    it('answers what --fix wrote, with nothing for extract-zip, and leaves the file as it was', () => {
      const scratch = createAudited(
        createReport({
          'extract-zip': ['.>puppeteer>extract-zip'],
          qs: ['.>tool>qs'],
          minimist: ['.>mkdirp>minimist', 'packages__core>minimist'],
        }),
        createReport({ zod: ['.>library>zod'] }),
        "minimumReleaseAgeExclude:\n  - '@thyi/*'\n  - qs@6.16.1\noverrides:\n  own: 1.0.0\n  qs@<6.16.1: ^6.16.1\n",
      )

      const audited = new PnpmDependencyAudit(scratch.root).read()

      expect({ audited, workspace: scratch.project.readText('pnpm-workspace.yaml') }).toStrictEqual(
        {
          audited: {
            overrides: { 'qs@<6.16.1': '^6.16.1' },
            releaseAgeExclusions: ['qs@6.16.1'],
            direct: ['minimist'],
            shipped: ['zod'],
          },
          workspace: "minimumReleaseAgeExclude:\n  - '@thyi/*'\noverrides:\n  own: 1.0.0\n",
        },
      )
    })
  })

  describe("Scenario: The vulnerability check can't be read", () => {
    it('answers nothing when the registry does not answer pnpm', () => {
      const error = 'Error: ERR_PNPM_AUDIT_BAD_RESPONSE\n'
      const scratch = createAudited(error, error, '')

      expect(new PnpmDependencyAudit(scratch.root).read()).toBeUndefined()
    })
  })
})
