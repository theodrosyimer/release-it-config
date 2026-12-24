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
  createCiWorkflowFixture,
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

const setUpCiAlone = (scratch: ScratchProject, allowedPaths: ReadonlyArray<string> = []) =>
  new SetUpCiAloneHandler(
    scratch.project,
    new GitCliRepository(scratch.root),
    new PnpmWorkspace(scratch.root),
    new OxfmtFormatter(scratch.root),
  ).execute({
    allowedPaths,
    ciTemplate: createCiWorkflowTemplateFixture(),
    vulnerabilityFixTemplate: createVulnerabilityFixTemplateFixture(),
    testConfig: testConfigContractSchema.parse({
      TEST_SCRIPTS,
      CALLED_SCRIPTS,
      BUDGETS,
      SETUP_COMMAND,
    }),
    version: '0.1.0',
    packageManager: 'pnpm@12.11.2',
    nodeVersion: '26.15.1',
  })

/** The files of a monorepo released nowhere, one text of the root's package.json replaced. */
const createFiles = (text: string, by: string): Record<string, string> => {
  const files = createCheckedMonorepoFilesFixture()

  return { ...files, 'package.json': (files['package.json'] ?? '').replace(text, by) }
}

const CHECK_WORKFLOW = '.github/workflows/check.yml'

const NEWER_CHECKOUT = `actions/checkout@${'a'.repeat(40)} # v7.0.1`

/** A monorepo released nowhere, whose own CI workflow pins actions/checkout past my template. */
const createPinnedFiles = (): Record<string, string> => ({
  ...createCheckedMonorepoFilesFixture(),
  [CHECK_WORKFLOW]: createCiWorkflowFixture('check', `      - uses: ${NEWER_CHECKOUT}\n`),
})

const readPackageManager = ({ project }: ScratchProject): string | undefined =>
  z
    .looseObject({ packageManager: z.string().optional() })
    .parse(JSON.parse(project.readText('package.json') ?? '{}')).packageManager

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

  describe('Scenario: A project on an older pnpm, for its CI alone', () => {
    it("moves packageManager to the setup's own pnpm", () => {
      using scratch = createScratch(createFiles('pnpm@12.11.2', 'pnpm@10.33.0'))

      setUpCiAlone(scratch)

      expect(readPackageManager(scratch)).toBe('pnpm@12.11.2')
    })
  })

  describe('Scenario: A project with no packageManager, for its CI alone', () => {
    it("sets packageManager to the setup's own pnpm", () => {
      using scratch = createScratch(createFiles('"packageManager": "pnpm@12.11.2",', ''))

      setUpCiAlone(scratch)

      expect(readPackageManager(scratch)).toBe('pnpm@12.11.2')
    })
  })

  describe('Scenario: A project on a newer pnpm, for its CI alone', () => {
    it('keeps its own', () => {
      using scratch = createScratch(createFiles('pnpm@12.11.2', 'pnpm@12.29.0'))

      setUpCiAlone(scratch)

      expect(readPackageManager(scratch)).toBe('pnpm@12.29.0')
    })
  })

  describe('Scenario: A project with no .nvmrc, for its CI alone', () => {
    it("writes the setup's own Node version there", () => {
      using scratch = createScratch(createCheckedMonorepoFilesFixture())
      scratch.project.remove('.nvmrc')

      setUpCiAlone(scratch)

      expect(scratch.project.readText('.nvmrc')).toBe('26.15.1\n')
    })
  })

  describe('Scenario: A replaced CI workflow that pins newer action digests', () => {
    it("uses actions/checkout at the project's digest and comment, in every job", () => {
      using scratch = createScratch(createPinnedFiles())

      setUpCiAlone(scratch, [CHECK_WORKFLOW])

      const text = scratch.project.readText('.github/workflows/main.yml') ?? ''
      const checkouts = text.match(/actions\/checkout@.*/g) ?? []
      expect(checkouts.length).toBeGreaterThan(1)
      expect([...new Set(checkouts)]).toStrictEqual([NEWER_CHECKOUT])
    })
  })

  describe('Scenario: The replacement of a CI workflow, run again', () => {
    it('writes nothing and removes nothing', () => {
      using scratch = createScratch(createPinnedFiles())
      setUpCiAlone(scratch, [CHECK_WORKFLOW])

      expect(setUpCiAlone(scratch, [CHECK_WORKFLOW])).toStrictEqual({
        _tag: 'SetUp',
        written: [],
        removed: [],
      })
    })
  })

  describe("Scenario: Another workflow of the project's, for its CI alone", () => {
    it('installs with pnpm ci, the rest of the workflow as it was', () => {
      const nightly =
        'name: Nightly\non:\n  schedule:\n    - cron: "0 3 * * *"\njobs:\n  nightly:\n    steps:\n      - run: pnpm install --frozen-lockfile\n      - run: pnpm nightly # Slow\n'
      const path = '.github/workflows/nightly.yml'
      using scratch = createScratch({ ...createCheckedMonorepoFilesFixture(), [path]: nightly })

      setUpCiAlone(scratch)

      expect(scratch.project.readText(path)).toBe(
        nightly.replace('pnpm install --frozen-lockfile', 'pnpm ci'),
      )
    })
  })
})
