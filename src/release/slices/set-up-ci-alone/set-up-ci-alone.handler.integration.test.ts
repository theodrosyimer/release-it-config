/**
 * The scenario of a CI set up alone (src/release/prd.json) that needs this slice alone, in a scratch
 * project on the real disk, its When run through the handler. The others run the command line, or
 * `project setup` beside it, which is another slice's: they are in src/cli.integration.test.ts.
 */
import { BUDGETS, CALLED_SCRIPTS, SETUP_COMMAND, TEST_SCRIPTS } from '@thyi/test-config'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { z } from 'zod'

import { OxfmtFormatter } from '#/release/infrastructure/formatter/oxfmt-formatter'
import { GitCliRepository } from '#/release/infrastructure/git/git-cli-repository'
import { PnpmWorkspace } from '#/release/infrastructure/pnpm/pnpm-workspace'
import {
  type ScratchProject,
  createCheckedMonorepoFilesFixture,
  createCiWorkflowTemplateFixture,
  createScratchProjectFixture,
  createVulnerabilityFixTemplateFixture,
} from '#/release/infrastructure/project/scratch-project.fixture'
import { testConfigContractSchema } from '#/release/shared/test-config-contract'
import { SetUpCiAloneHandler } from '#/release/slices/set-up-ci-alone/set-up-ci-alone.handler'

const ciWorkflowSchema = z.looseObject({
  jobs: z.looseObject({
    static: z.looseObject({ steps: z.array(z.looseObject({ run: z.string().optional() })) }),
  }),
})

/** A scratch project removed when the block that holds it ends. */
const createScratch = (files: Record<string, string>): ScratchProject & Disposable => {
  const scratch = createScratchProjectFixture(files)

  return { ...scratch, [Symbol.dispose]: scratch.remove }
}

const setUpCiAlone = (scratch: ScratchProject) =>
  new SetUpCiAloneHandler(
    scratch.project,
    new GitCliRepository(scratch.root),
    new PnpmWorkspace(scratch.root),
    new OxfmtFormatter(scratch.root),
  ).execute({
    allowedPaths: [],
    ciTemplate: createCiWorkflowTemplateFixture(),
    vulnerabilityFixTemplate: createVulnerabilityFixTemplateFixture(),
    testConfig: testConfigContractSchema.parse({
      TEST_SCRIPTS,
      CALLED_SCRIPTS,
      BUDGETS,
      SETUP_COMMAND,
    }),
    version: '0.1.0',
  })

describe('release-it-config/release/set-up-ci-alone', () => {
  describe("Scenario: A check of the project's own in its CI alone", () => {
    it('runs pnpm check:own last in the static checks', () => {
      using scratch = createScratch(
        createCheckedMonorepoFilesFixture({ 'check:own': 'turbo run check' }),
      )

      setUpCiAlone(scratch)

      const { jobs } = ciWorkflowSchema.parse(
        parse(scratch.project.readText('.github/workflows/main.yml') ?? ''),
      )
      expect(jobs.static.steps.at(-1)?.run).toBe('pnpm check:own')
    })
  })
})
