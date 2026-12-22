/** test-config's contract, read from the copy a project installs, in a scratch project on the disk. */
import { mkdirSync, symlinkSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

import { BUDGETS, CALLED_SCRIPTS, SETUP_COMMAND, TEST_SCRIPTS } from '@thyi/test-config'
import { afterEach, describe, expect, it } from 'vitest'

import {
  type ScratchProject,
  createPackageJsonFixture,
  createScratchProjectFixture,
} from '#/release/infrastructure/project/scratch-project.fixture'
import { readTestConfigContract } from '#/release/infrastructure/test-config/read-test-config-contract'

/** The test-config this repository installs, linked into a scratch project as its own. */
const INSTALLED = resolve(import.meta.dirname, '../../../../node_modules/@thyi/test-config')

const scratches: Array<ScratchProject> = []

afterEach(() => {
  for (const scratch of scratches.splice(0)) scratch.remove()
})

const createProject = (): ScratchProject => {
  const scratch = createScratchProjectFixture({ 'package.json': createPackageJsonFixture() })
  scratches.push(scratch)

  return scratch
}

describe('release-it-config/release/set-up-project', () => {
  describe('Scenario: A single package with no CI workflow', () => {
    it("reads the scripts, the CI budget and the setup command of the project's own test-config", async () => {
      const scratch = createProject()
      mkdirSync(join(scratch.root, 'node_modules/@thyi'), { recursive: true })
      symlinkSync(INSTALLED, join(scratch.root, 'node_modules/@thyi/test-config'))

      const contract = await readTestConfigContract(scratch.root)

      expect({
        scripts: contract?.TEST_SCRIPTS.map(({ name }) => name),
        called: contract?.CALLED_SCRIPTS.map(({ name }) => name),
        ci: contract?.BUDGETS.ci.seconds,
        setUp: contract?.SETUP_COMMAND,
      }).toStrictEqual({
        scripts: TEST_SCRIPTS.map(({ name }) => name),
        called: CALLED_SCRIPTS.map(({ name }) => name),
        ci: BUDGETS.ci.seconds,
        setUp: SETUP_COMMAND,
      })
    })
  })

  describe('Scenario: test-config sets up its own CI', () => {
    it("reads the package's own built contract, which no node_modules of it holds", async () => {
      const scratch = createScratchProjectFixture({
        'package.json': `${JSON.stringify({ name: '@thyi/test-config', type: 'module', exports: './dist/index.js' })}\n`,
        'dist/index.js': `export * from ${JSON.stringify(pathToFileURL(join(INSTALLED, 'dist/index.js')).href)}\n`,
      })
      scratches.push(scratch)

      const contract = await readTestConfigContract(scratch.root)

      expect(contract?.TEST_SCRIPTS.map(({ name }) => name)).toStrictEqual(
        TEST_SCRIPTS.map(({ name }) => name),
      )
    })
  })

  describe('Scenario: A single package with no test-config', () => {
    it('reads nothing', async () => {
      expect(await readTestConfigContract(createProject().root)).toBeUndefined()
    })
  })
})
