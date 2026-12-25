/**
 * The setup's scenarios (src/release/prd.json), each in a scratch project on the real disk and
 * with real git: its Given written as files, its When run through the handler.
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

import { COMMIT_TYPES } from '@thyi/oxc-config/commitlint'
import {
  BUDGETS,
  CALLED_SCRIPTS,
  COMPILED_OUTPUT,
  SETUP_COMMAND,
  TEST_SCRIPTS,
} from '@thyi/test-config'
import { afterEach, describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { z } from 'zod'

import { VULNERABILITY_FIX_WORKFLOW_PATH } from '#/release/contracts/project-layout'
import { OxfmtFormatter } from '#/release/infrastructure/formatter/oxfmt-formatter'
import { GitCliRepository } from '#/release/infrastructure/git/git-cli-repository'
import { stripRepositoryVariables } from '#/release/infrastructure/git/strip-repository-variables'
import { NpmRegistryFake } from '#/release/infrastructure/npm/npm-registry.fake'
import { PnpmWorkspace } from '#/release/infrastructure/pnpm/pnpm-workspace'
import {
  type ScratchProject,
  createCiWorkflowFixture,
  createCiWorkflowTemplateFixture,
  createMonorepoFilesFixture,
  createPackageJsonFixture,
  createReleaseWorkflowTemplateFixture,
  createScratchProjectFixture,
  createVulnerabilityFixTemplateFixture,
} from '#/release/infrastructure/project/scratch-project.fixture'
import { CI_WORKFLOW_MARKER } from '#/release/shared/ci-workflow'
import {
  CheckedDocumentInvalidError,
  MainWorkflowTakenError,
  MissingTestScriptsError,
  OutputOutsideDistError,
  TestConfigMissingError,
} from '#/release/shared/project-setup.errors'
import { testConfigContractSchema } from '#/release/shared/test-config-contract'
import {
  SetUpProjectHandler,
  type SetUpProjectInput,
} from '#/release/slices/set-up-project/set-up-project.handler'

const SLICE = 'release-it-config/release/set-up-project'

/** This repository's own oxfmt, the formatter a project like @thyi/oxc-config checks with. */
const OXFMT = resolve(import.meta.dirname, '../../../../node_modules/.bin/oxfmt')

const VERSIONS = {
  releaseIt: '21.1.3',
  conventionalChangelog: '12.0.2',
  sharedConfiguration: '0.1.0',
  packageManager: 'pnpm@12.11.2+sha512.abc',
  nodeVersion: 'v26.15.0',
}

/** This repository: the package a project installs. */
const OWN_ROOT = resolve(import.meta.dirname, '../../../..')

const NPM_CI = createCiWorkflowFixture('NPM Package CI')

const stepSchema = z.object({
  name: z.string().optional(),
  uses: z.string().optional(),
  run: z.string().optional(),
  env: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
  with: z.record(z.string(), z.unknown()).optional(),
})

const releaseWorkflowSchema = z.object({
  on: z.record(z.string(), z.unknown()),
  jobs: z.object({
    'release-and-publish': z.object({
      if: z.string().optional(),
      permissions: z.record(z.string(), z.string()),
      steps: z.array(stepSchema),
    }),
  }),
})

const scratches: Array<ScratchProject> = []

afterEach(() => {
  for (const scratch of scratches.splice(0)) scratch.remove()
})

/**
 * A project with the files given, an `.nvmrc` unless told otherwise, and the CI workflow
 * NPM Package CI unless the files hold workflows of their own.
 */
const createScratch = (files: Record<string, string>, nvmrc = true): ScratchProject => {
  const hasWorkflows = Object.keys(files).some((path) => path.startsWith('.github/workflows/'))
  const scratch = createScratchProjectFixture({
    ...(nvmrc && { '.nvmrc': 'v26.14.0\n' }),
    ...(!hasWorkflows && { '.github/workflows/main.yml': NPM_CI }),
    ...files,
  })
  scratches.push(scratch)

  return scratch
}

/** The contract of the test-config this repository installs, as a project's own copy gives it. */
const TEST_CONFIG = testConfigContractSchema.parse({
  TEST_SCRIPTS,
  CALLED_SCRIPTS,
  BUDGETS,
  SETUP_COMMAND,
})

const setUp = (
  scratch: ScratchProject,
  input: Partial<SetUpProjectInput> = {},
  npmRegistry = new NpmRegistryFake(),
) =>
  new SetUpProjectHandler(
    scratch.project,
    new GitCliRepository(scratch.root),
    npmRegistry,
    new PnpmWorkspace(scratch.root),
    new OxfmtFormatter(scratch.root),
  ).execute({
    template: createReleaseWorkflowTemplateFixture(),
    ciTemplate: createCiWorkflowTemplateFixture(),
    vulnerabilityFixTemplate: createVulnerabilityFixTemplateFixture(),
    testConfig: TEST_CONFIG,
    versions: VERSIONS,
    ...input,
  })

/** A single package's scripts, as test-config's and oxc-config's setups write them, and a build. */
const TESTED_SCRIPTS = {
  'format:check': 'oxfmt --check',
  'lint:check': 'oxlint --type-aware --type-check --max-warnings=0',
  build: 'tsc',
  'ts:check': 'tsc --noEmit',
  'test:unit': 'vitest run --config vitest.config.unit.ts',
  'test:architecture': 'fitness check',
  'test:integration': 'vitest run --config vitest.config.integration.ts',
  'test:e2e': 'vitest run --config vitest.config.e2e.ts',
}

const ciJobSchema = z.looseObject({
  'timeout-minutes': z.number(),
  needs: z.union([z.string(), z.array(z.string())]).optional(),
  env: z.record(z.string(), z.unknown()).optional(),
  steps: z.array(stepSchema),
})

const readCiWorkflow = (scratch: ScratchProject) =>
  z
    .looseObject({ name: z.string(), jobs: z.record(z.string(), ciJobSchema) })
    .parse(parse(scratch.project.readText('.github/workflows/main.yml') ?? ''))

const ciTriggersSchema = z.object({
  on: z.object({
    push: z.object({ branches: z.array(z.string()), paths: z.array(z.string()).optional() }),
    pull_request: z.looseObject({ branches: z.array(z.string()) }),
  }),
})

const readCiTriggers = (scratch: ScratchProject) =>
  ciTriggersSchema.parse(parse(scratch.project.readText('.github/workflows/main.yml') ?? '')).on

/**
 * A pattern as GitHub reads the three shapes the setup writes: `**` is every file, a name starting
 * with a dot included (its default with no filter), `<path>/**` all a folder holds, and any other
 * the one file of that path. Node's own glob leaves the dot names out of `**`.
 */
const matchesPath = (file: string, pattern: string): boolean => {
  if (pattern === '**') return true

  return pattern.endsWith('/**')
    ? file.startsWith(pattern.substring(0, pattern.length - 2))
    : file === pattern
}

/**
 * Whether the written CI runs for a push to main that changes the files given, as GitHub reads its
 * paths: a file counts when the last pattern it matches is no exclusion, and one that counts is
 * enough.
 */
const runsForPush = (scratch: ScratchProject, files: ReadonlyArray<string>): boolean => {
  const { paths = ['**'] } = readCiTriggers(scratch).push

  return files.some((file) => {
    const last = paths.findLast((pattern) => matchesPath(file, pattern.replace(/^!/, '')))

    return last !== undefined && !last.startsWith('!')
  })
}

/** The commands a job's steps run. */
const getRuns = (job: z.infer<typeof ciJobSchema> | undefined): Array<string> =>
  (job?.steps ?? []).flatMap((step) => (step.run === undefined ? [] : [step.run]))

/** A single package with the scripts given and no workflow, as test-config's setup leaves one. */
const createTestedPackage = (
  scripts: Record<string, string> = TESTED_SCRIPTS,
  files: Record<string, string> = {},
): ScratchProject => {
  const scratch = createScratchProjectFixture({
    '.nvmrc': 'v26.14.0\n',
    'package.json': createPackageJsonFixture({ scripts }),
    ...files,
  })
  scratches.push(scratch)

  return scratch
}

/** A monorepo as test-config's, oxc-config's and fitness's setups leave one, with no workflow. */
const createTestedMonorepo = ({
  rootScripts = {},
  mutating = [],
}: {
  rootScripts?: Record<string, string | undefined>
  mutating?: ReadonlyArray<string>
} = {}): ScratchProject => {
  const scripts = { 'ts:check': 'tsc', 'test:unit': 'vitest run' }

  const createManifest = (name: string, own: Record<string, string> = {}): string => {
    const more = { ...own, ...(mutating.includes(name) && { 'test:mutation': 'stryker run' }) }

    return `${JSON.stringify({ name, version: '1.2.0', private: true, scripts: { ...scripts, ...more } })}\n`
  }
  const scratch = createScratchProjectFixture({
    ...createMonorepoFilesFixture(false),
    '.nvmrc': 'v26.14.0\n',
    'fitness.config.json': '{}\n',
    'package.json': createPackageJsonFixture({
      name: 'acme',
      private: true,
      scripts: {
        build: 'turbo run build',
        'format:check': 'oxfmt --check',
        'lint:check': 'oxlint && turbo run lint:check',
        'test:integration': 'turbo run test:integration',
        'test:e2e': 'turbo run test:e2e',
        ...rootScripts,
      },
    }),
    'packages/core/package.json': createManifest('@acme/core'),
    'packages/hours/package.json': createManifest('@acme/hours'),
    'apps/web/package.json': createManifest('@acme/web', { 'test:component': 'vitest run' }),
  })
  scratches.push(scratch)

  return scratch
}

/** An npm package in a git repository whose origin is acme/tool on GitHub, tagged at its release. */
const createReleasedPackage = (fields: Record<string, unknown> = {}): ScratchProject => {
  const scratch = createScratch({ 'package.json': createPackageJsonFixture(fields) })
  scratch.tag('v1.2.0')
  scratch.setOrigin('git@github.com:acme/tool.git')

  return scratch
}

const readWorkflow = (scratch: ScratchProject) => {
  const workflow = releaseWorkflowSchema.parse(
    parse(scratch.project.readText('.github/workflows/release.yml') ?? ''),
  )
  const job = workflow.jobs['release-and-publish']

  return { on: workflow.on, job, stepNames: job.steps.map((step) => step.name ?? step.uses) }
}

const readJson = (scratch: ScratchProject, path: string): unknown =>
  JSON.parse(scratch.project.readText(path) ?? 'null')

/** What release.yml's Publish step prints and runs, `pnpm` answering with the words it is given. */
const runPublishStep = (scratch: ScratchProject, isPrivate: boolean): Array<string> => {
  const publish = readWorkflow(scratch).job.steps.find((step) => step.name === 'Publish')
  expect(publish?.env).toMatchObject({
    PRIVATE_REPOSITORY: '${{ github.event.repository.private }}',
  })
  const { stdout } = spawnSync(
    'bash',
    ['-e', '-c', `pnpm() { echo "pnpm $*"; }\n${publish?.run ?? ''}`],
    { env: { ...process.env, PRIVATE_REPOSITORY: String(isPrivate) }, encoding: 'utf8' },
  )

  return stdout.trimEnd().split('\n')
}

const NPM_STEPS = ['Verify NPM CLI for Trusted Publishing', 'Publish']

describe(SLICE, () => {
  describe('Scenario: The owner sets up an npm package', () => {
    it('extends the shared configuration, writes the release workflow after the CI workflow, and adds the release scripts and exact devDependencies', () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture({ scripts: { build: 'tsc' } }),
        '.github/workflows/main.yml': NPM_CI,
      })
      scratch.tag('v1.2.0')

      const answer = setUp(scratch, { target: 'npm' })

      expect(answer).toEqual({
        _tag: 'SetUp',
        target: 'npm',
        chainedAfter: 'NPM Package CI',
        written: ['.release-it.json', '.github/workflows/release.yml', 'package.json'],
        keptChecks: [],
        packageManager: undefined,
        nodeVersion: undefined,
        monorepoPackages: [],
        npm: { _tag: 'NotInTerminal' },
      })
      expect(readJson(scratch, '.release-it.json')).toEqual({
        $schema: 'https://unpkg.com/release-it@21/schema/release-it.json',
        extends: './node_modules/@thyi/release-it-config',
        hooks: { 'before:init': ['test -f node_modules/@thyi/release-it-config/.release-it.json'] },
      })
      const { on, job, stepNames } = readWorkflow(scratch)
      expect(on).toEqual({
        workflow_run: { workflows: ['NPM Package CI'], types: ['completed'], branches: ['main'] },
      })
      expect(job.if).toBe(
        "github.event.workflow_run.conclusion == 'success' && github.event.workflow_run.event == 'push' && github.event.workflow_run.head_repository.full_name == github.repository",
      )
      expect(job.permissions).toEqual({ contents: 'write', 'id-token': 'write' })
      expect(stepNames).toEqual(
        expect.arrayContaining([
          'Release only the commit CI tested',
          'Build Package',
          ...NPM_STEPS,
        ]),
      )
      expect(readJson(scratch, 'package.json')).toEqual({
        name: '@acme/tool',
        version: '1.2.0',
        packageManager: 'pnpm@12.11.2',
        scripts: {
          build: 'tsc',
          release: 'release-it',
          'release:dry': 'release-it --dry-run',
          'release:first-publish': 'release-it-config package publish --text',
        },
        devDependencies: {
          '@release-it/conventional-changelog': '12.0.2',
          '@thyi/release-it-config': '0.1.0',
          'release-it': '21.1.3',
        },
      })
      expect(
        Object.keys(z.record(z.string(), z.unknown()).parse(readJson(scratch, 'package.json'))),
      ).toEqual(['name', 'version', 'packageManager', 'scripts', 'devDependencies'])
    })

    it("writes the owner's template unchanged but for the CI workflow's name, its strings' single quotes, and a build in place of the compiled output its CI does not upload", () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture({ scripts: { build: 'tsc' } }),
        '.github/workflows/validate.yml': createCiWorkflowFixture('validate'),
      })

      setUp(scratch, { target: 'npm' })

      const template = createReleaseWorkflowTemplateFixture()
      const download = template.substring(
        template.indexOf('      # The files the CI run compiled'),
        template.indexOf('      - name: Verify dependency integrity'),
      )
      // The CI is the project's own, which runs for documents too: the release names none
      const documents = template.substring(
        template.indexOf('          DOCUMENTS: |-'),
        template.indexOf('        # The two lists hold one git pattern a line'),
      )
      expect(scratch.project.readText('.github/workflows/release.yml')).toBe(
        template
          .replace('["NPM Package CI"]', "['validate']")
          .replace(
            'registry-url: "https://registry.npmjs.org"',
            "registry-url: 'https://registry.npmjs.org'",
          )
          .replace('      actions: read # The compiled output, downloaded from the CI run\n', '')
          .replace(documents, "          DOCUMENTS: ''\n          CHECKED_DOCUMENTS: ''\n")
          .replace(
            download,
            "      - name: Build Package\n        if: steps.tested.outputs.current == 'true'\n        run: pnpm build\n\n",
          ),
      )
    })
  })

  describe('Scenario: A single package with no CI workflow', () => {
    it("runs test-config's and oxc-config's scripts in each job, under the name the release follows", () => {
      const scratch = createTestedPackage()

      const answer = setUp(scratch)

      const { name, jobs } = readCiWorkflow(scratch)
      expect({
        name,
        static: getRuns(jobs['static']),
        unitTests: getRuns(jobs['unit-tests']),
        compile: getRuns(jobs['compile']),
        integrationTests: getRuns(jobs['integration-tests']),
      }).toStrictEqual({
        name: answer._tag === 'SetUp' ? answer.chainedAfter : answer,
        static: [
          'pnpm ci',
          'pnpm format:check',
          'pnpm lint:check',
          'pnpm ts:check',
          'pnpm test:architecture',
        ],
        unitTests: ['pnpm ci', 'pnpm test:unit'],
        compile: ['pnpm ci', 'pnpm build'],
        integrationTests: ['pnpm ci', 'pnpm test:integration', 'pnpm test:e2e'],
      })
    })

    it('runs the unit, integration and end-to-end tests on the output compile uploaded', () => {
      const scratch = createTestedPackage()

      setUp(scratch)

      const { jobs } = readCiWorkflow(scratch)

      const describeTests = (name: string) => {
        const names = jobs[name]?.steps.map((step) => step.name) ?? []

        return {
          needs: jobs[name]?.needs,
          variables: jobs[name]?.env,
          fromDownload: names.slice(names.indexOf('Download compiled output')),
        }
      }
      expect({
        unit: describeTests('unit-tests'),
        integration: describeTests('integration-tests'),
      }).toStrictEqual({
        unit: {
          needs: 'compile',
          variables: { [COMPILED_OUTPUT.variable]: 1 },
          fromDownload: ['Download compiled output', 'Unit tests'],
        },
        integration: {
          needs: 'compile',
          variables: { [COMPILED_OUTPUT.variable]: 1 },
          fromDownload: ['Download compiled output', 'Integration tests', 'End-to-end tests'],
        },
      })
    })

    it('says on its first line that the setup wrote it', () => {
      const scratch = createTestedPackage()

      setUp(scratch)

      const text = scratch.project.readText('.github/workflows/main.yml') ?? ''
      expect(text.substring(0, text.indexOf('\n'))).toBe(CI_WORKFLOW_MARKER)
    })

    it('runs once for a commit: on a push to main, or in its pull request', () => {
      const scratch = createTestedPackage()

      setUp(scratch)

      expect(readCiWorkflow(scratch)['on']).toStrictEqual({
        push: { branches: ['main'], paths: readCiTriggers(scratch).push.paths },
        pull_request: { branches: ['**'] },
        workflow_dispatch: null,
      })
    })

    it("holds each job and the whole run to test-config's CI budget", () => {
      const scratch = createTestedPackage()

      setUp(scratch, { testConfig: { ...TEST_CONFIG, BUDGETS: { ci: { seconds: 930 } } } })

      const { jobs } = readCiWorkflow(scratch)
      expect({
        timeouts: Object.values(jobs).map((job) => job['timeout-minutes']),
        budget: jobs['budget']?.steps[0]?.env?.['BUDGET_SECONDS'],
      }).toStrictEqual({ timeouts: [16, 16, 16, 16, 16, 16], budget: 930 })
    })

    it('publishes the compiled output its CI run uploaded, never building again', () => {
      const scratch = createTestedPackage()

      setUp(scratch)

      const { job, stepNames } = readWorkflow(scratch)
      expect(job.permissions).toEqual({ contents: 'write', actions: 'read' })
      expect(stepNames).toContain('Download compiled output')
      expect(stepNames).not.toContain('Build Package')
    })
  })

  describe('Scenario: A package that depends on React', () => {
    it('holds no component step without test:component', () => {
      const scratch = createTestedPackage()

      setUp(scratch)

      expect(getRuns(readCiWorkflow(scratch).jobs['unit-tests'])).toEqual([
        'pnpm ci',
        'pnpm test:unit',
      ])
    })

    it("runs test:component in main.yml's unit-tests", () => {
      const scratch = createTestedPackage({
        ...TESTED_SCRIPTS,
        'test:component': 'vitest run --config c.ts',
      })

      setUp(scratch)

      expect(getRuns(readCiWorkflow(scratch).jobs['unit-tests'])).toEqual([
        'pnpm ci',
        'pnpm test:unit',
        'pnpm test:component',
      ])
    })
  })

  describe('Scenario: A package that mutates', () => {
    it('runs test:mutation in mutation-tests, on main and on pull requests into main', () => {
      const scratch = createTestedPackage({ ...TESTED_SCRIPTS, 'test:mutation': 'stryker run' })

      expect(setUp(scratch)).toMatchObject({ _tag: 'SetUp', chainedAfter: 'NPM Package CI' })

      const { jobs } = readCiWorkflow(scratch)
      expect({
        runs: getRuns(jobs['mutation-tests']),
        if: jobs['mutation-tests']?.['if'],
        budgetNeeds: jobs['budget']?.needs,
      }).toStrictEqual({
        runs: ['pnpm ci', 'pnpm test:mutation'],
        if: "github.ref == 'refs/heads/main' || github.base_ref == 'main' || github.event_name == 'workflow_dispatch'",
        budgetNeeds: [
          'static',
          'unit-tests',
          'security',
          'compile',
          'integration-tests',
          'mutation-tests',
        ],
      })
    })

    it('holds no mutation-tests job without test:mutation, and waits on none', () => {
      const scratch = createTestedPackage()

      setUp(scratch)

      const { jobs } = readCiWorkflow(scratch)
      expect({ jobs: Object.keys(jobs), budgetNeeds: jobs['budget']?.needs }).toStrictEqual({
        jobs: ['static', 'unit-tests', 'security', 'compile', 'integration-tests', 'budget'],
        budgetNeeds: ['static', 'unit-tests', 'security', 'compile', 'integration-tests'],
      })
    })
  })

  describe('Scenario: A package that records its contract', () => {
    it('checks the contract reference in the static checks', () => {
      const scratch = createTestedPackage(TESTED_SCRIPTS, {
        'contract.json': '{ "packages": ["."], "pending": [] }\n',
        'package.json': createPackageJsonFixture({
          scripts: TESTED_SCRIPTS,
          devDependencies: { '@thyi/contract': '2.1.0' },
        }),
      })

      setUp(scratch)

      expect(getRuns(readCiWorkflow(scratch).jobs['static'])).toStrictEqual([
        'pnpm ci',
        'pnpm format:check',
        'pnpm lint:check',
        'pnpm ts:check',
        'pnpm exec contract reference check',
        'pnpm test:architecture',
      ])
    })
  })

  describe('Scenario: A package that records no contract', () => {
    it('holds no contract step for a contract.json with no @thyi/contract to check it', () => {
      const scratch = createTestedPackage(TESTED_SCRIPTS, {
        'contract.json': '{ "packages": ["."], "pending": [] }\n',
      })

      setUp(scratch)

      expect(getRuns(readCiWorkflow(scratch).jobs['static'])).not.toContain(
        'pnpm exec contract reference check',
      )
    })

    it('holds no contract step', () => {
      const scratch = createTestedPackage()

      setUp(scratch)

      expect(
        Object.values(readCiWorkflow(scratch).jobs)
          .flatMap(getRuns)
          .filter((run) => run.includes('contract')),
      ).toStrictEqual([])
    })
  })

  describe('Scenario: A push of documents alone', () => {
    it.each([
      { files: ['docs/performance/optimizations/README.md', 'plan.md'], runs: false },
      { files: ['handoff.md', 'AGENTS.md'], runs: false },
      { files: ['docs/contract-reference.md'], runs: true },
      { files: ['docs/rules/hooks.md'], runs: true },
      { files: ['docs/adr/0001-layers.md'], runs: true },
      { files: ['README.md'], runs: true },
      { files: ['skills/tool/SKILL.md'], runs: true },
      { files: ['src/docs/parse.ts'], runs: true },
      { files: ['plan.md', 'src/parse.ts'], runs: true },
      { files: ['.github/workflows/main.yml'], runs: true },
      { files: ['.nvmrc'], runs: true },
      { files: ['docs/.hidden/page.md'], runs: false },
      { files: ['plan.md/notes.ts'], runs: false },
    ])('runs the CI: $runs, for a push of $files', ({ files, runs }) => {
      const scratch = createTestedPackage()

      setUp(scratch)

      expect(runsForPush(scratch, files)).toBe(runs)
    })

    // Each a shape GitHub and git read alike: neither `*` alone, `?`, `+` nor a class is ever written
    it('writes every path as itself and as all it holds, with no other wildcard', () => {
      const scratch = createTestedPackage()

      setUp(scratch)

      expect(readCiTriggers(scratch).push.paths).toStrictEqual([
        '**',
        ...['docs', 'plan.md', 'handoff.md', 'AGENTS.md'].flatMap((path) => [
          `!${path}`,
          `!${path}/**`,
        ]),
        ...['docs/contract-reference.md', 'docs/rules', 'docs/adr'].flatMap((path) => [
          path,
          `${path}/**`,
        ]),
      ])
    })

    it('leaves out no file of a pull request', () => {
      const scratch = createTestedPackage()

      setUp(scratch)

      expect(readCiTriggers(scratch).pull_request).toStrictEqual({ branches: ['**'] })
    })
  })

  describe('Scenario: A document the project checks itself', () => {
    it('runs the CI for a push of docs/code-architecture.md, and still not for another document', () => {
      const scratch = createTestedPackage(TESTED_SCRIPTS, {
        'package.json': createPackageJsonFixture({
          scripts: TESTED_SCRIPTS,
          'release-it-config': { checkedDocuments: ['docs/code-architecture.md'] },
        }),
      })

      setUp(scratch)

      expect({
        named: runsForPush(scratch, ['docs/code-architecture.md']),
        other: runsForPush(scratch, ['docs/another.md']),
      }).toStrictEqual({ named: true, other: false })
    })

    it('runs the CI for what a checked folder holds, however deep', () => {
      const scratch = createTestedPackage(TESTED_SCRIPTS, {
        'package.json': createPackageJsonFixture({
          scripts: TESTED_SCRIPTS,
          'release-it-config': { checkedDocuments: ['docs/guides'] },
        }),
      })

      setUp(scratch)

      expect(runsForPush(scratch, ['docs/guides/deep/a.md'])).toBe(true)
    })
  })

  describe('Scenario: A checked document that is no plain path', () => {
    // GitHub and git read a pattern differently, so none is taken: `!src` would even stop the CI
    it.each([
      'docs/*.md',
      'docs/**',
      'docs/a?.md',
      '!src',
      '/docs/a.md',
      './docs/a.md',
      '../a.md',
      'docs/',
      'docs/a b.md',
      'docs/a+b.md',
      '${{ secrets.TOKEN }}',
      '',
    ])('refuses %j, which is no plain path of a file or a folder, and writes nothing', (entry) => {
      const scratch = createTestedPackage(TESTED_SCRIPTS, {
        'package.json': createPackageJsonFixture({
          scripts: TESTED_SCRIPTS,
          'release-it-config': { checkedDocuments: [entry] },
        }),
      })

      expect(setUp(scratch)).toStrictEqual({
        _tag: 'Refused',
        error: new CheckedDocumentInvalidError(entry),
      })
      expect(scratch.project.readText('.github/workflows/main.yml')).toBeUndefined()
    })

    it('runs the CI for what a published folder holds, its name holding a dot or not', () => {
      const scratch = createTestedPackage(TESTED_SCRIPTS, {
        'package.json': createPackageJsonFixture({
          scripts: TESTED_SCRIPTS,
          files: ['dist', 'docs/v1.2'],
        }),
      })

      setUp(scratch)

      expect(runsForPush(scratch, ['docs/v1.2/page.md'])).toBe(true)
    })
  })

  describe('Scenario: A package that publishes its documents', () => {
    it.each(['docs', './docs/', 'docs/**'])(
      'runs the CI for a push of docs/, and still not for plan.md, files naming %s',
      (published) => {
        const scratch = createTestedPackage(TESTED_SCRIPTS, {
          'package.json': createPackageJsonFixture({
            scripts: TESTED_SCRIPTS,
            files: ['dist', published],
          }),
        })

        setUp(scratch)

        expect({
          docs: runsForPush(scratch, ['docs/guide/start.md']),
          plan: runsForPush(scratch, ['plan.md']),
        }).toStrictEqual({ docs: true, plan: false })
      },
    )

    it.each([
      { files: ['dist', 'AGENTS.md'], pushed: 'AGENTS.md', runs: true },
      { files: ['dist', 'AGENTS.md'], pushed: 'plan.md', runs: false },
      { files: ['**/*.md'], pushed: 'plan.md', runs: true },
      { files: ['docs/guide?.md'], pushed: 'docs/other.md', runs: true },
      { files: ['docs/v1/*.md'], pushed: 'docs/v1/deep/a.md', runs: true },
      { files: ['docs/v1/*.md'], pushed: 'docs/v2/a.md', runs: false },
      { files: ['dist', '!docs/internal'], pushed: 'docs/a.md', runs: false },
      { files: ['src/**/*.md'], pushed: 'docs/a.md', runs: false },
      { files: ['./'], pushed: 'plan.md', runs: true },
      { files: [''], pushed: 'docs/a.md', runs: true },
    ])(
      'runs the CI: $runs, for a push of $pushed, files naming $files',
      ({ files, pushed, runs }) => {
        const scratch = createTestedPackage(TESTED_SCRIPTS, {
          'package.json': createPackageJsonFixture({ scripts: TESTED_SCRIPTS, files }),
        })

        setUp(scratch)

        expect(runsForPush(scratch, [pushed])).toBe(runs)
      },
    )
  })

  describe('Scenario: A package published with no files field', () => {
    it('runs the CI for every document: npm publishes them all', () => {
      const scratch = createTestedPackage()

      setUp(scratch, { target: 'npm' })

      expect({
        docs: runsForPush(scratch, ['docs/guide/start.md']),
        plan: runsForPush(scratch, ['plan.md']),
        agents: runsForPush(scratch, ['AGENTS.md']),
      }).toStrictEqual({ docs: true, plan: true, agents: true })
    })

    it('still skips them for a package that is released on GitHub alone, which publishes none', () => {
      const scratch = createTestedPackage()

      setUp(scratch, { target: 'github-release' })

      expect(runsForPush(scratch, ['docs/guide/start.md', 'plan.md'])).toBe(false)
    })

    it("still skips them in a monorepo, which publishes its packages and never its root's documents", () => {
      const scratch = createTestedMonorepo()
      scratch.project.writeText(
        'packages/core/package.json',
        `${JSON.stringify({ name: '@acme/core', version: '1.2.0', scripts: { 'ts:check': 'tsc', 'test:unit': 'vitest run' } })}\n`,
      )

      expect(setUp(scratch, { target: 'npm' })).toMatchObject({ _tag: 'SetUp' })
      expect(runsForPush(scratch, ['docs/guide/start.md', 'plan.md'])).toBe(false)
    })

    it('writes the same workflows on a second run, once the setup gave the package its files', () => {
      const scratch = createTestedPackage(TESTED_SCRIPTS, {
        'package.json': createPackageJsonFixture({
          scripts: TESTED_SCRIPTS,
          main: 'dist/index.js',
        }),
      })

      setUp(scratch, { target: 'npm' })

      expect(setUp(scratch, { target: 'npm' })).toMatchObject({ _tag: 'SetUp', written: [] })
      expect(runsForPush(scratch, ['plan.md'])).toBe(false)
    })
  })

  describe('Scenario: A tested commit git cannot read', () => {
    it('fails the release run, and releases nothing', () => {
      const scratch = createTestedPackage()
      setUp(scratch)
      const { job } = readWorkflow(scratch)
      const step = job.steps.find(({ name }) => name === 'Release only the commit CI tested')
      const folder = mkdtempSync(join(tmpdir(), 'release-it-config-unknown-'))
      scratches.push({ ...scratch, remove: () => rmSync(folder, { recursive: true, force: true }) })
      const output = join(folder, 'github-output')
      const env = stripRepositoryVariables(process.env)
      spawnSync('git', ['init', '--quiet'], { cwd: folder, env })
      writeFileSync(output, '')

      const run = spawnSync(
        'bash',
        ['--noprofile', '--norc', '-eo', 'pipefail', '-c', step?.run ?? 'exit 0'],
        {
          cwd: folder,
          encoding: 'utf8',
          env: {
            ...env,
            ...step?.env,
            TESTED_COMMIT: '0123456789abcdef0123456789abcdef01234567',
            GITHUB_OUTPUT: output,
          },
        },
      )

      expect({ failed: run.status !== 0, output: readFileSync(output, 'utf8') }).toStrictEqual({
        failed: true,
        output: '',
      })
      expect(run.stdout).toContain('::error::')
    })
  })

  describe('Scenario: Documents pushed while the CI ran', () => {
    /** Whether the written release workflow releases a tested commit the files given followed. */
    const releasesAfter = (
      later: Readonly<Record<string, string>>,
      checkedDocuments: ReadonlyArray<string> = [],
      files: Readonly<Record<string, string>> = {},
    ): boolean => {
      const scratch = createTestedPackage(TESTED_SCRIPTS, {
        'package.json': createPackageJsonFixture({
          scripts: TESTED_SCRIPTS,
          'release-it-config': { checkedDocuments },
        }),
        ...files,
      })
      setUp(scratch)
      const { job } = readWorkflow(scratch)
      const step = job.steps.find(({ name }) => name === 'Release only the commit CI tested')
      const folder = mkdtempSync(join(tmpdir(), 'release-it-config-tested-'))
      scratches.push({ ...scratch, remove: () => rmSync(folder, { recursive: true, force: true }) })
      const output = join(folder, '.git', 'github-output')
      const env = stripRepositoryVariables(process.env)

      const git = (...words: Array<string>): string =>
        spawnSync(
          'git',
          [
            '-c',
            'user.name=release-it-config',
            '-c',
            'user.email=release-it-config@example.com',
            '-c',
            'commit.gpgsign=false',
            ...words,
          ],
          { cwd: folder, encoding: 'utf8', env },
        ).stdout.trim()

      const commit = (files: Readonly<Record<string, string>>): void => {
        for (const [path, text] of Object.entries(files)) {
          mkdirSync(dirname(join(folder, path)), { recursive: true })
          writeFileSync(join(folder, path), text)
        }
        git('add', '--all')
        git('commit', '--quiet', '--message', 'a change')
      }

      git('init', '--quiet')
      commit({ 'src/parse.ts': 'one\n' })
      const tested = git('rev-parse', 'HEAD')
      commit(later)
      writeFileSync(output, '')
      spawnSync('bash', ['-e', '-c', step?.run ?? 'exit 1'], {
        cwd: folder,
        env: { ...env, ...step?.env, TESTED_COMMIT: tested, GITHUB_OUTPUT: output },
      })

      return readFileSync(output, 'utf8') === 'current=true\n'
    }

    it.each([
      { later: {}, releases: true },
      { later: { 'plan.md': 'a plan\n' }, releases: true },
      { later: { 'docs/pages/a.md': 'a page\n', 'AGENTS.md': 'a rule\n' }, releases: true },
      { later: { 'docs/rules/hooks.md': 'a rule\n' }, releases: false },
      { later: { 'plan.md': 'a plan\n', 'src/parse.ts': 'two\n' }, releases: false },
      { later: { 'handoff.md/notes.ts': 'code\n' }, releases: true },
      { later: { '.github/workflows/other.yml': 'on: push\n' }, releases: false },
    ])('releases the tested commit: $releases, after $later', ({ later, releases }) => {
      expect(releasesAfter(later)).toBe(releases)
    })

    /**
     * The files, of those given, the two workflows disagree on: each is committed alone on the tested
     * commit, then the release's step runs as GitHub runs it. A file the CI runs for must hold the
     * release back, and one it skips must not.
     */
    const listDisagreements = (
      paths: ReadonlyArray<string>,
      fields: Readonly<Record<string, unknown>> = {},
    ): Array<string> => {
      const scratch = createTestedPackage(TESTED_SCRIPTS, {
        'package.json': createPackageJsonFixture({ scripts: TESTED_SCRIPTS, ...fields }),
      })
      setUp(scratch)
      const { job } = readWorkflow(scratch)
      const step = job.steps.find(({ name }) => name === 'Release only the commit CI tested')
      const folder = mkdtempSync(join(tmpdir(), 'release-it-config-agree-'))
      scratches.push({ ...scratch, remove: () => rmSync(folder, { recursive: true, force: true }) })
      const output = join(folder, '.git', 'github-output')
      const env = stripRepositoryVariables(process.env)

      const git = (...words: Array<string>): string =>
        spawnSync(
          'git',
          [
            '-c',
            'user.name=release-it-config',
            '-c',
            'user.email=release-it-config@example.com',
            '-c',
            'commit.gpgsign=false',
            ...words,
          ],
          { cwd: folder, encoding: 'utf8', env },
        ).stdout.trim()

      git('init', '--quiet')
      writeFileSync(join(folder, 'tested.ts'), 'one\n')
      git('add', '--all')
      git('commit', '--quiet', '--message', 'tested')
      const tested = git('rev-parse', 'HEAD')

      return paths.filter((path) => {
        git('checkout', '--quiet', '--detach', tested)
        git('clean', '--quiet', '--force', '-d')
        mkdirSync(dirname(join(folder, path)), { recursive: true })
        writeFileSync(join(folder, path), 'changed\n')
        git('add', '--all')
        git('commit', '--quiet', '--message', 'a change')
        writeFileSync(output, '')
        spawnSync(
          'bash',
          ['--noprofile', '--norc', '-eo', 'pipefail', '-c', step?.run ?? 'exit 1'],
          {
            cwd: folder,
            env: { ...env, ...step?.env, TESTED_COMMIT: tested, GITHUB_OUTPUT: output },
          },
        )
        const releases = readFileSync(output, 'utf8') === 'current=true\n'

        return releases === runsForPush(scratch, [path])
      })
    }

    const HOSTILE_PATHS = [
      'docs/a.md',
      'docs/deep/a.md',
      'docs/.hidden/a.md',
      'docs/rules/a.md',
      'docs/rules',
      'docs/rules.md',
      'docs/rulesx/a.md',
      'docs/adr/0001.md',
      'docs/adr',
      'docs/contract-reference.md',
      'docs/contract-reference.md/x',
      'docs/contract-reference.md.bak',
      'docs/a b.md',
      'docs/*.md',
      'docs/[x]?+.md',
      'docs/-rf',
      'docs',
      'docsx/a.md',
      '.docs/a.md',
      'x/docs/a.md',
      'plan.md',
      'plan.md/notes.ts',
      'plan.md.bak',
      'x/plan.md',
      'handoff.md',
      'handoff.md/x',
      'AGENTS.md',
      'AGENTS.md/sub/y',
      'x/AGENTS.md',
      'README.md',
      'package.json',
      'pnpm-lock.yaml',
      'src/a.md',
      '.nvmrc',
      '.github/workflows/other.yml',
      '-rf',
      ':(exclude)src',
      '!docs',
    ]

    it('agrees with the CI on every file: it waits for the ones the CI runs for, and no other', () => {
      expect(listDisagreements(HOSTILE_PATHS)).toStrictEqual([])
    })

    it('agrees with the CI on every file of a project that names and publishes documents', () => {
      expect(
        listDisagreements(
          [
            ...HOSTILE_PATHS,
            'docs/guides',
            'docs/guides/deep/a.md',
            'docs/guidesx.md',
            'docs/v1.2/page.md',
            'docs/v1.2x',
            'docs/site/a.md',
          ],
          {
            'release-it-config': { checkedDocuments: ['docs/guides', 'handoff.md'] },
            files: ['dist', './docs/v1.2/', 'docs/site/*.md', 'AGENTS.md', '!docs/internal'],
          },
        ),
      ).toStrictEqual([])
    })

    /** Whether the release goes ahead after one git change to a tested commit that holds files. */
    const releasesAfterChange = (...change: Array<string>): boolean => {
      const scratch = createTestedPackage()
      setUp(scratch)
      const { job } = readWorkflow(scratch)
      const step = job.steps.find(({ name }) => name === 'Release only the commit CI tested')
      const folder = mkdtempSync(join(tmpdir(), 'release-it-config-moves-'))
      scratches.push({ ...scratch, remove: () => rmSync(folder, { recursive: true, force: true }) })
      const output = join(folder, '.git', 'github-output')
      const env = stripRepositoryVariables(process.env)

      const git = (...words: Array<string>): string =>
        spawnSync(
          'git',
          [
            '-c',
            'user.name=release-it-config',
            '-c',
            'user.email=release-it-config@example.com',
            '-c',
            'commit.gpgsign=false',
            ...words,
          ],
          { cwd: folder, encoding: 'utf8', env },
        ).stdout.trim()

      git('init', '--quiet')

      for (const path of ['src/a.ts', 'docs/a.md', 'docs/rules/r.md', 'plan.md']) {
        mkdirSync(dirname(join(folder, path)), { recursive: true })
        writeFileSync(join(folder, path), `${path}, long enough for git to follow a rename\n`)
      }
      git('add', '--all')
      git('commit', '--quiet', '--message', 'tested')
      const tested = git('rev-parse', 'HEAD')
      mkdirSync(join(folder, 'docs/rules'), { recursive: true })
      git(...change)
      git('commit', '--quiet', '--all', '--message', 'a change')
      writeFileSync(output, '')
      spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', step?.run ?? 'exit 1'], {
        cwd: folder,
        env: { ...env, ...step?.env, TESTED_COMMIT: tested, GITHUB_OUTPUT: output },
      })

      return readFileSync(output, 'utf8') === 'current=true\n'
    }

    // A file that leaves the source, or enters a checked folder, is no change of documents alone
    it.each([
      { change: ['rm', '--quiet', 'src/a.ts'], releases: false },
      { change: ['rm', '--quiet', 'docs/a.md'], releases: true },
      { change: ['rm', '--quiet', 'plan.md'], releases: true },
      { change: ['rm', '--quiet', 'docs/rules/r.md'], releases: false },
      { change: ['mv', 'src/a.ts', 'docs/b.md'], releases: false },
      { change: ['mv', 'docs/a.md', 'src/b.md'], releases: false },
      { change: ['mv', 'docs/a.md', 'docs/rules/b.md'], releases: false },
      { change: ['mv', 'docs/rules/r.md', 'docs/r.md'], releases: false },
      { change: ['mv', 'docs/a.md', 'docs/c.md'], releases: true },
      { change: ['mv', 'plan.md', 'handoff.md'], releases: true },
    ])('releases the tested commit: $releases, after git $change', ({ change, releases }) => {
      expect(releasesAfterChange(...change)).toBe(releases)
    })

    it('waits for the CI of what a checked folder holds, however deep', () => {
      expect(releasesAfter({ 'docs/guides/deep/a.md': 'a page\n' }, ['docs/guides'])).toBe(false)
    })
  })

  describe('Scenario: A project that keeps a CI workflow of its own', () => {
    it('releases the tested commit alone: its CI runs for documents too', () => {
      const scratch = createScratch({ 'package.json': createPackageJsonFixture() })
      setUp(scratch)

      expect(
        readWorkflow(scratch).job.steps.find(
          ({ name }) => name === 'Release only the commit CI tested',
        )?.env,
      ).toMatchObject({ DOCUMENTS: '', CHECKED_DOCUMENTS: '' })
    })
  })

  describe("Scenario: The setup's own CI workflow, named with --after", () => {
    it('is still mine: the release keeps the documents its paths leave out', () => {
      const scratch = createTestedPackage()
      setUp(scratch)
      const release = scratch.project.readText('.github/workflows/release.yml')

      expect(setUp(scratch, { after: 'NPM Package CI' })).toMatchObject({
        _tag: 'SetUp',
        written: [],
      })
      expect(scratch.project.readText('.github/workflows/release.yml')).toBe(release)
    })
  })

  describe('Scenario: A docs folder that holds a package', () => {
    it('runs the CI for docs/, a package of its own, and still not for plan.md', () => {
      const scratch = createTestedPackage(TESTED_SCRIPTS, {
        'docs/package.json': '{ "name": "docs", "private": true }\n',
      })

      setUp(scratch)

      expect({
        docs: runsForPush(scratch, ['docs/src/index.ts']),
        plan: runsForPush(scratch, ['plan.md']),
      }).toStrictEqual({ docs: true, plan: false })
    })

    it('runs the CI for docs/, which holds a package of the workspace', () => {
      const scratch = createTestedMonorepo()
      scratch.project.writeText(
        'pnpm-workspace.yaml',
        'packages:\n  - "packages/*"\n  - "apps/*"\n  - "docs/*"\n',
      )
      scratch.project.writeText(
        'docs/site/package.json',
        '{ "name": "@acme/site", "private": true }\n',
      )

      setUp(scratch)

      expect(runsForPush(scratch, ['docs/site/src/index.ts'])).toBe(true)
    })
  })

  describe('Scenario: A project with checks of its own', () => {
    it('runs them last in the static checks', () => {
      const scratch = createTestedPackage({
        ...TESTED_SCRIPTS,
        'check:own': 'eslint --print-config',
      })

      setUp(scratch)

      expect(getRuns(readCiWorkflow(scratch).jobs['static']).at(-1)).toBe('pnpm check:own')
    })

    it('takes a run started by hand, with its integration and mutation tests', () => {
      const scratch = createTestedPackage({ ...TESTED_SCRIPTS, 'test:mutation': 'stryker run' })

      setUp(scratch)

      const { on, jobs } = z
        .object({ on: z.record(z.string(), z.unknown()), jobs: z.record(z.string(), ciJobSchema) })
        .parse(parse(scratch.project.readText('.github/workflows/main.yml') ?? ''))
      const condition =
        "github.ref == 'refs/heads/main' || github.base_ref == 'main' || github.event_name == 'workflow_dispatch'"
      expect({
        events: Object.keys(on),
        integration: jobs['integration-tests']?.['if'],
        mutation: jobs['mutation-tests']?.['if'],
      }).toStrictEqual({
        events: ['push', 'pull_request', 'workflow_dispatch'],
        integration: condition,
        mutation: condition,
      })
    })

    it('writes the daily vulnerability fix beside its CI', () => {
      const scratch = createTestedPackage()

      const answer = setUp(scratch)

      const workflow = z
        .object({ jobs: z.record(z.string(), z.object({ steps: z.array(stepSchema) })) })
        .safeParse(parse(scratch.project.readText('.github/workflows/vulnerability-fix.yml') ?? ''))
      expect({
        written:
          answer._tag === 'SetUp' && answer.written.includes(VULNERABILITY_FIX_WORKFLOW_PATH),
        last: workflow.data?.jobs['vulnerability-fix']?.steps.at(-1)?.run,
      }).toStrictEqual({
        written: true,
        last: 'pnpm exec release-it-config vulnerability fix --text',
      })
    })

    it('writes nothing the second time, and pins what the project pins', () => {
      const scratch = createTestedPackage()
      setUp(scratch)
      const path = '.github/workflows/vulnerability-fix.yml'
      const pinned = (scratch.project.readText(path) ?? '').replace(
        /actions\/checkout@.*/,
        `actions/checkout@${'a'.repeat(40)} # v7.0.1`,
      )
      scratch.project.writeText(path, pinned)

      setUp(scratch)

      expect(scratch.project.readText(path)).toBe(pinned)
    })
  })

  describe('Scenario: A single package with no build script', () => {
    it('writes no compile job, tests that run on the source, and a release that neither builds nor downloads', () => {
      const { build: _build, ...scripts } = TESTED_SCRIPTS
      const scratch = createTestedPackage(scripts)

      setUp(scratch)

      const { jobs } = readCiWorkflow(scratch)
      const { job, stepNames } = readWorkflow(scratch)
      expect({
        jobs: Object.keys(jobs),
        integrationTests: jobs['integration-tests']?.steps.map((step) => step.name),
        testJobs: ['unit-tests', 'integration-tests'].map((name) => ({
          needs: jobs[name]?.needs,
          variables: jobs[name]?.env,
        })),
        unitTests: jobs['unit-tests']?.steps.map((step) => step.name),
        budgetNeeds: jobs['budget']?.needs,
        releasePermissions: job.permissions,
        releaseCompiles: stepNames.filter((name) =>
          ['Build Package', 'Download compiled output'].includes(String(name)),
        ),
      }).toStrictEqual({
        jobs: ['static', 'unit-tests', 'security', 'integration-tests', 'budget'],
        integrationTests: [
          'Checkout code',
          'Install pnpm',
          'Install Node.js',
          'Install dependencies',
          'Integration tests',
          'End-to-end tests',
        ],
        testJobs: [
          { needs: undefined, variables: undefined },
          { needs: undefined, variables: undefined },
        ],
        unitTests: [
          'Checkout code',
          'Install pnpm',
          'Install Node.js',
          'Install dependencies',
          'Unit tests',
        ],
        budgetNeeds: ['static', 'unit-tests', 'security', 'integration-tests'],
        releasePermissions: { contents: 'write' },
        releaseCompiles: [],
      })
    })
  })

  describe('Scenario: A test script missing', () => {
    it("refuses, naming test:unit and test-config's setup command, and writes nothing", () => {
      const { 'test:unit': _unit, ...scripts } = TESTED_SCRIPTS
      const scratch = createTestedPackage(scripts)

      expect(setUp(scratch)).toStrictEqual({
        _tag: 'Refused',
        error: new MissingTestScriptsError([{ name: 'test:unit', setUpBy: SETUP_COMMAND }]),
      })
      expect(scratch.project.readText('.github/workflows/main.yml')).toBeUndefined()
      expect(scratch.project.readText('.release-it.json')).toBeUndefined()
    })
  })

  describe('Scenario: A project fitness has not set up', () => {
    it('writes the CI workflow without the test:architecture step', () => {
      const { 'test:architecture': _architecture, ...scripts } = TESTED_SCRIPTS
      const scratch = createTestedPackage(scripts)

      expect(setUp(scratch)).toMatchObject({ _tag: 'SetUp' })
      expect(getRuns(readCiWorkflow(scratch).jobs['static'])).toStrictEqual([
        'pnpm ci',
        'pnpm format:check',
        'pnpm lint:check',
        'pnpm ts:check',
      ])
    })
  })

  describe('Scenario: A check of oxc-config missing', () => {
    it("refuses, naming format:check and oxc-config's setup command", () => {
      const { 'format:check': _format, ...scripts } = TESTED_SCRIPTS
      const scratch = createTestedPackage(scripts)

      expect(setUp(scratch)).toStrictEqual({
        _tag: 'Refused',
        error: new MissingTestScriptsError([
          { name: 'format:check', setUpBy: 'pnpm dlx @thyi/oxc-config project setup' },
        ]),
      })
    })
  })

  describe('Scenario: A project whose CI workflow the setup wrote', () => {
    it('writes main.yml again from my template, then nothing on a run after', () => {
      const scratch = createTestedPackage()
      setUp(scratch)
      const packageJson = z
        .looseObject({ scripts: z.record(z.string(), z.string()) })
        .parse(readJson(scratch, 'package.json'))
      scratch.project.writeText(
        'package.json',
        `${JSON.stringify({ ...packageJson, scripts: { ...packageJson.scripts, 'test:mutation': 'stryker run' } }, null, 2)}\n`,
      )

      const again = setUp(scratch)
      const last = setUp(scratch)

      expect({
        again: again._tag === 'SetUp' ? again.written : again,
        mutation: getRuns(readCiWorkflow(scratch).jobs['mutation-tests']),
        last: last._tag === 'SetUp' ? last.written : last,
      }).toStrictEqual({
        again: ['.github/workflows/main.yml'],
        mutation: ['pnpm ci', 'pnpm test:mutation'],
        last: [],
      })
    })

    it('knows the first line versions before 6 wrote, and writes the new one', () => {
      const scratch = createTestedPackage()
      setUp(scratch)
      const written = scratch.project.readText('.github/workflows/main.yml') ?? ''
      scratch.project.writeText(
        '.github/workflows/main.yml',
        written.replace('release-it-config project setup', 'release-it-config setup'),
      )

      setUp(scratch)

      expect(scratch.project.readText('.github/workflows/main.yml')).toBe(written)
    })
  })

  describe('Scenario: A vulnerability-fix.yml the setup wrote from an earlier template', () => {
    it("writes today's template in its place, at the action digests the project pins", () => {
      const scratch = createTestedPackage()
      setUp(scratch)
      const pinned = (scratch.project.readText(VULNERABILITY_FIX_WORKFLOW_PATH) ?? '').replace(
        /actions\/checkout@.*/,
        `actions/checkout@${'a'.repeat(40)} # v7.0.1`,
      )
      const earlier = pinned.replace('23 7 * * *', '0 3 * * *')
      expect(earlier).not.toBe(pinned)
      scratch.project.writeText(VULNERABILITY_FIX_WORKFLOW_PATH, earlier)

      const answer = setUp(scratch)

      expect({
        answer,
        workflow: scratch.project.readText(VULNERABILITY_FIX_WORKFLOW_PATH),
      }).toMatchObject({
        answer: {
          _tag: 'SetUp',
          written: expect.arrayContaining([VULNERABILITY_FIX_WORKFLOW_PATH]),
        },
        workflow: pinned,
      })
    })
  })

  describe('Scenario: The CI workflow the setup wrote pins newer action digests', () => {
    it("keeps the project's digest and comment in every job", () => {
      const scratch = createTestedPackage()
      setUp(scratch)
      const renovated = (scratch.project.readText('.github/workflows/main.yml') ?? '').replaceAll(
        /actions\/checkout@.*/g,
        'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1',
      )
      scratch.project.writeText('.github/workflows/main.yml', renovated)

      setUp(scratch)

      expect(scratch.project.readText('.github/workflows/main.yml')).toBe(renovated)
    })
  })

  describe('Scenario: A single package whose only workspace folder is the fitness functions', () => {
    it('writes the workflows of the same package without the copy', () => {
      const alone = createTestedPackage()
      const withCopy = createTestedPackage(TESTED_SCRIPTS, {
        'pnpm-workspace.yaml': 'packages:\n  - packages/fitness\n',
        'packages/fitness/package.json': '{ "name": "@repo/fitness", "private": true }\n',
        'packages/fitness/fitness.copy.json': '{}\n',
      })
      const readWorkflows = (scratch: ScratchProject) =>
        ['main', 'release'].map((name) => scratch.project.readText(`.github/workflows/${name}.yml`))

      setUp(alone)
      setUp(withCopy)

      expect(readWorkflows(withCopy)).toStrictEqual(readWorkflows(alone))
    })
  })

  describe('Scenario: A main.yml that is no CI workflow', () => {
    it('refuses, naming the file to rename, and writes nothing', () => {
      const nightly = 'name: Nightly\non:\n  schedule:\n    - cron: "0 3 * * *"\njobs: {}\n'
      const scratch = createTestedPackage(TESTED_SCRIPTS, { '.github/workflows/main.yml': nightly })

      expect(setUp(scratch)).toStrictEqual({
        _tag: 'Refused',
        error: new MainWorkflowTakenError('Nightly'),
      })
      expect(scratch.project.readText('.github/workflows/main.yml')).toBe(nightly)
      expect(scratch.project.readText('.release-it.json')).toBeUndefined()
    })
  })

  describe('Scenario: A package that builds outside dist', () => {
    it('refuses, naming the entry point, and writes nothing', () => {
      const scratch = createTestedPackage(TESTED_SCRIPTS, {
        'package.json': createPackageJsonFixture({
          scripts: TESTED_SCRIPTS,
          main: './lib/index.js',
        }),
        '.gitignore': 'lib/\ndist/\n',
      })
      scratch.setOrigin('git@github.com:acme/tool.git')

      expect(setUp(scratch)).toStrictEqual({
        _tag: 'Refused',
        error: new OutputOutsideDistError('lib/index.js'),
      })
      expect(scratch.project.readText('.github/workflows/main.yml')).toBeUndefined()
    })
  })

  describe('Scenario: A monorepo whose public package builds outside dist', () => {
    it("refuses, naming the package's entry point", () => {
      const scratch = createTestedMonorepo()
      scratch.project.writeText('.gitignore', 'lib/\ndist/\n')
      scratch.project.writeText(
        'packages/core/package.json',
        `${JSON.stringify({ name: '@acme/core', version: '1.2.0', main: 'lib/index.js' })}\n`,
      )
      scratch.setOrigin('git@github.com:acme/tool.git')

      expect(setUp(scratch)).toStrictEqual({
        _tag: 'Refused',
        error: new OutputOutsideDistError('packages/core/lib/index.js'),
      })
    })
  })

  describe('Scenario: A single package with no test-config', () => {
    it("refuses, naming test-config's setup command, and writes nothing", () => {
      const scratch = createTestedPackage()

      expect(setUp(scratch, { testConfig: undefined })).toStrictEqual({
        _tag: 'Refused',
        error: new TestConfigMissingError(),
      })
      expect(scratch.project.readText('.github/workflows/main.yml')).toBeUndefined()
    })

    it('names the command test-config itself gives to set a project up', () => {
      expect(new TestConfigMissingError().fix).toContain(SETUP_COMMAND)
    })
  })

  describe('Scenario: A monorepo with no CI workflow', () => {
    it('writes one running the same kinds of check, over every package', () => {
      const scratch = createTestedMonorepo()

      expect(setUp(scratch)).toMatchObject({ _tag: 'SetUp', chainedAfter: 'NPM Package CI' })

      const { jobs } = readCiWorkflow(scratch)
      expect({
        static: getRuns(jobs['static']),
        unitTests: getRuns(jobs['unit-tests']).filter((run) => run.includes('test:')),
        integrationTests: getRuns(jobs['integration-tests']).filter((run) => run.includes('test:')),
      }).toStrictEqual({
        static: [
          'pnpm ci',
          'pnpm format:check',
          'pnpm lint:check',
          'pnpm exec turbo run ts:check',
          'pnpm exec fitness project check',
        ],
        unitTests: [
          expect.stringMatching(/^pnpm exec turbo run test:unit\b/),
          expect.stringMatching(/^pnpm exec turbo run test:component\b/),
        ],
        integrationTests: [
          expect.stringMatching(/^pnpm exec turbo run test:integration\b/),
          expect.stringMatching(/^pnpm exec turbo run test:e2e\b/),
        ],
      })
    })
  })

  describe("Scenario: A monorepo's compiled output", () => {
    /** A step's script, run in the monorepo as a runner runs it, its temporary folder given. */
    const runStep = (
      steps: ReadonlyArray<z.infer<typeof stepSchema>>,
      name: string,
      { root, temporary }: { root: string; temporary: string },
    ) =>
      spawnSync('bash', ['-e', '-c', steps.find((step) => step.name === name)?.run ?? 'exit 9'], {
        cwd: root,
        env: { ...process.env, RUNNER_TEMP: temporary },
        encoding: 'utf8',
      }).status

    it("gives the tests and the release every package's dist, in its place, and no dependency's", () => {
      const scratch = createTestedMonorepo()
      setUp(scratch)
      const temporary = createScratchProjectFixture({})
      scratches.push(temporary)
      const folders = { root: scratch.root, temporary: temporary.root }
      scratch.project.writeText('packages/core/dist/index.js', 'core\n')
      scratch.project.writeText('apps/web/dist/server/main.js', 'web\n')
      scratch.project.writeText('packages/core/node_modules/zod/dist/index.js', 'zod\n')
      const { jobs } = readCiWorkflow(scratch)
      const compile = jobs['compile']?.steps ?? []

      const archived = runStep(compile, 'Archive compiled output', folders)

      const unpacked = [
        jobs['unit-tests']?.steps ?? [],
        jobs['integration-tests']?.steps ?? [],
        readWorkflow(scratch).job.steps,
      ].map((steps) => {
        for (const folder of ['packages', 'apps'])
          rmSync(join(scratch.root, folder), { recursive: true })
        const status = runStep(steps, 'Unpack compiled output', folders)

        return {
          status,
          core: scratch.project.readText('packages/core/dist/index.js'),
          web: scratch.project.readText('apps/web/dist/server/main.js'),
          dependency: scratch.project.readText('packages/core/node_modules/zod/dist/index.js'),
          downloadedTo: steps.find((step) => step.name === 'Download compiled output')?.with?.[
            'path'
          ],
        }
      })
      const inPlace = {
        status: 0,
        core: 'core\n',
        web: 'web\n',
        dependency: undefined,
        downloadedTo: '${{ runner.temp }}',
      }
      expect({
        archived,
        uploaded: compile.find((step) => step.name === 'Upload compiled output')?.with?.['path'],
        unpacked,
      }).toStrictEqual({
        archived: 0,
        uploaded: '${{ runner.temp }}/compiled-output.tar',
        unpacked: [inPlace, inPlace, inPlace],
      })
    })

    it('runs the tests on it, building nothing again', () => {
      const scratch = createTestedMonorepo()

      setUp(scratch)

      const { jobs } = readCiWorkflow(scratch)
      const testRuns = ['unit-tests', 'integration-tests'].flatMap((name) =>
        getRuns(jobs[name]).filter((run) => run.includes('test:')),
      )
      expect({
        testRuns,
        variables: ['unit-tests', 'integration-tests'].map((name) => jobs[name]?.env),
      }).toStrictEqual({
        testRuns: ['test:unit', 'test:component', 'test:integration', 'test:e2e'].map(
          (task) => `pnpm exec turbo run ${task} --only --env-mode=loose`,
        ),
        variables: [{ [COMPILED_OUTPUT.variable]: 1 }, { [COMPILED_OUTPUT.variable]: 1 }],
      })
    })
  })

  describe('Scenario: A monorepo whose packages mutate', () => {
    it("runs each mutating package's mutation tests in a job of its own", () => {
      const scratch = createTestedMonorepo({
        rootScripts: { 'test:mutation': 'turbo run test:mutation' },
        mutating: ['@acme/core', '@acme/web'],
      })

      setUp(scratch)

      const { jobs } = readCiWorkflow(scratch)
      const job = jobs['mutation-tests']
      const step = job?.steps.find(({ run }) => run?.includes('test:mutation'))
      expect({
        name: job?.['name'],
        strategy: job?.['strategy'],
        run: step?.run,
        variables: step?.env,
        budgetNeeds: jobs['budget']?.needs,
      }).toStrictEqual({
        name: 'Mutation tests (${{ matrix.package }})',
        strategy: { 'fail-fast': false, matrix: { package: ['@acme/core', '@acme/web'] } },
        run: 'pnpm --filter "$PACKAGE" test:mutation',
        variables: { PACKAGE: '${{ matrix.package }}' },
        budgetNeeds: [
          'static',
          'unit-tests',
          'security',
          'compile',
          'integration-tests',
          'mutation-tests',
        ],
      })
    })

    it('holds no mutation job when no package mutates', () => {
      const scratch = createTestedMonorepo()

      setUp(scratch)

      expect(Object.keys(readCiWorkflow(scratch).jobs)).not.toContain('mutation-tests')
    })
  })

  describe('Scenario: A monorepo with no build script', () => {
    it('writes no compile job, tests that run on the source, and a release that downloads nothing', () => {
      const scratch = createTestedMonorepo({ rootScripts: { build: undefined } })

      setUp(scratch)

      const { jobs } = readCiWorkflow(scratch)
      const { stepNames } = readWorkflow(scratch)
      const compiledSteps = [
        ...['unit-tests', 'integration-tests'].flatMap(
          (name) => jobs[name]?.steps.map((step) => step.name) ?? [],
        ),
        ...stepNames,
      ].filter((name) => String(name).endsWith('compiled output'))
      expect({
        jobs: Object.keys(jobs),
        variables: ['unit-tests', 'integration-tests'].map((name) => jobs[name]?.env),
        compiledSteps,
      }).toStrictEqual({
        jobs: ['static', 'unit-tests', 'security', 'integration-tests', 'budget'],
        variables: [undefined, undefined],
        compiledSteps: [],
      })
    })
  })

  describe('Scenario: A VS Code extension', () => {
    it('extends the vscode-marketplace layer, and gives the release VSCE_PAT and no npm step', () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture({
          engines: { vscode: '^1.110.0' },
          scripts: { build: 'tsc', package: 'vsce package' },
        }),
        '.github/workflows/main.yml': NPM_CI,
      })

      const answer = setUp(scratch)

      expect(answer).toMatchObject({ _tag: 'SetUp', target: 'vscode-marketplace' })
      expect(readJson(scratch, '.release-it.json')).toMatchObject({
        extends: './node_modules/@thyi/release-it-config/targets/vscode-marketplace/',
        hooks: {
          'before:init': [
            'test -f node_modules/@thyi/release-it-config/targets/vscode-marketplace/.release-it.json',
          ],
        },
      })
      const { job, stepNames } = readWorkflow(scratch)
      expect(job.permissions).toEqual({ contents: 'write' })
      expect(stepNames).not.toEqual(expect.arrayContaining([NPM_STEPS[0]]))

      for (const step of NPM_STEPS) expect(stepNames).not.toContain(step)
      expect(job.steps.find((step) => step.name === 'Release and Publish')?.env).toEqual({
        GITHUB_TOKEN: '${{ secrets.GITHUB_TOKEN }}',
        VSCE_PAT: '${{ secrets.VSCE_PAT }}',
      })
      expect(job.steps.find((step) => step.name === 'Install Node.js')?.with).not.toHaveProperty(
        'registry-url',
      )
    })
  })

  describe('Scenario: A private project', () => {
    it('releases to GitHub alone: contents: write, no npm step', () => {
      const scratch = createScratch({ 'package.json': createPackageJsonFixture({ private: true }) })

      const answer = setUp(scratch)

      expect(answer).toMatchObject({ _tag: 'SetUp', target: 'github-release' })
      const { job, stepNames } = readWorkflow(scratch)
      expect(job.permissions).toEqual({ contents: 'write' })

      for (const step of NPM_STEPS) expect(stepNames).not.toContain(step)
      expect(job.steps.find((step) => step.name === 'Release and Publish')?.env).toEqual({
        GITHUB_TOKEN: '${{ secrets.GITHUB_TOKEN }}',
      })
    })
  })

  describe('Scenario: A public package with no --target', () => {
    it('publishes nothing: npm is opt-in, so the release is the GitHub release alone', () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture({ publishConfig: { access: 'public' } }),
      })

      const answer = setUp(scratch)

      expect(answer).toMatchObject({ _tag: 'SetUp', target: 'github-release' })
      const { job, stepNames } = readWorkflow(scratch)
      expect(job.permissions).toEqual({ contents: 'write' })

      for (const step of NPM_STEPS) expect(stepNames).not.toContain(step)
    })
  })

  describe('Scenario: A project set up for npm before', () => {
    it('refuses, writing nothing, and names --target npm and --target github-release WHEN run again with no --target', () => {
      const scratch = createScratch({ 'package.json': createPackageJsonFixture() })
      setUp(scratch, { target: 'npm' })
      const before = readJson(scratch, 'package.json')

      expect(setUp(scratch)).toMatchObject({
        _tag: 'Refused',
        error: {
          _tag: 'TargetMissingError',
          fix: expect.stringMatching(/--target npm.*--target github-release/u),
        },
      })
      expect(readJson(scratch, 'package.json')).toStrictEqual(before)
    })
  })

  describe('Scenario: A project set up for npm before, set up again for the GitHub release', () => {
    it('removes the first-publish script an earlier version of the setup wrote', () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture({
          scripts: { 'release:first-publish': 'release-it-config publish' },
        }),
      })

      setUp(scratch, { target: 'github-release' })

      expect(readJson(scratch, 'package.json')).not.toHaveProperty([
        'scripts',
        'release:first-publish',
      ])
    })

    it('stops publishing to npm', () => {
      const scratch = createScratch({ 'package.json': createPackageJsonFixture() })
      setUp(scratch, { target: 'npm' })

      expect(setUp(scratch, { target: 'github-release' })).toMatchObject({
        _tag: 'SetUp',
        target: 'github-release',
        written: ['.github/workflows/release.yml', 'package.json'],
        npm: { _tag: 'Stopped' },
      })
      expect(readWorkflow(scratch).stepNames).not.toContain('Publish')
      expect(readJson(scratch, 'package.json')).toMatchObject({
        scripts: { release: 'release-it', 'release:dry': 'release-it --dry-run' },
      })
      expect(readJson(scratch, 'package.json')).not.toHaveProperty([
        'scripts',
        'release:first-publish',
      ])
    })
  })

  describe('Scenario: A project set up for the GitHub release, set up again for npm', () => {
    it('adds the npm steps, the first-publish script, and handles npm as for a new package', () => {
      const scratch = createScratch({ 'package.json': createPackageJsonFixture() })
      setUp(scratch)

      expect(setUp(scratch, { target: 'npm' })).toMatchObject({
        _tag: 'SetUp',
        target: 'npm',
        written: ['.github/workflows/release.yml', 'package.json'],
        npm: { _tag: 'NotInTerminal' },
      })
      const { job, stepNames } = readWorkflow(scratch)
      expect(job.permissions).toEqual({ contents: 'write', 'id-token': 'write' })
      expect(stepNames).toEqual(expect.arrayContaining(NPM_STEPS))
      expect(readJson(scratch, 'package.json')).toMatchObject({
        scripts: { 'release:first-publish': 'release-it-config package publish --text' },
      })
    })
  })

  describe('Scenario: An npm package with no files field', () => {
    it('lists the folders its entry points sit in, so npm publishes those alone', () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture({
          main: 'dist/index.js',
          types: './dist/index.d.ts',
          exports: { '.': { types: './dist/index.d.ts', default: './dist/index.js' } },
          bin: { tool: 'dist/cli.js' },
        }),
      })

      setUp(scratch, { target: 'npm' })

      expect(readJson(scratch, 'package.json')).toMatchObject({ files: ['dist'] })
    })

    it('lists a file at the root by its own name', () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture({ main: 'index.js', bin: 'bin/tool.js' }),
      })

      setUp(scratch, { target: 'npm' })

      expect(readJson(scratch, 'package.json')).toMatchObject({ files: ['bin', 'index.js'] })
    })

    it('writes none for the GitHub release, which publishes nothing', () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture({ main: 'dist/index.js' }),
      })

      setUp(scratch)

      expect(readJson(scratch, 'package.json')).not.toHaveProperty('files')
    })
  })

  describe('Scenario: An npm package with its own files field', () => {
    it('keeps files as the project wrote it', () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture({
          main: 'dist/index.js',
          files: ['dist', 'templates'],
        }),
      })

      setUp(scratch, { target: 'npm' })

      expect(readJson(scratch, 'package.json')).toMatchObject({ files: ['dist', 'templates'] })
    })
  })

  describe('Scenario: An npm package with no repository field', () => {
    it('names the GitHub repository its origin is, as npm trusted publishing checks it', () => {
      const scratch = createScratch({ 'package.json': createPackageJsonFixture() })
      scratch.setOrigin('git@github.com:acme/tool.git')

      setUp(scratch, { target: 'npm' })

      expect(readJson(scratch, 'package.json')).toMatchObject({
        repository: { type: 'git', url: 'git+https://github.com/acme/tool.git' },
        homepage: 'https://github.com/acme/tool#readme',
        bugs: { url: 'https://github.com/acme/tool/issues' },
      })
    })

    it('writes none for the GitHub release, which publishes nothing', () => {
      const scratch = createScratch({ 'package.json': createPackageJsonFixture() })
      scratch.setOrigin('git@github.com:acme/tool.git')

      setUp(scratch)

      expect(readJson(scratch, 'package.json')).not.toHaveProperty('repository')
    })

    it('writes none when the origin is not on GitHub', () => {
      const scratch = createScratch({ 'package.json': createPackageJsonFixture() })
      scratch.setOrigin('git@gitlab.com:acme/tool.git')

      setUp(scratch, { target: 'npm' })

      expect(readJson(scratch, 'package.json')).not.toHaveProperty('repository')
    })
  })

  describe('Scenario: An npm package with its own repository field', () => {
    it('keeps repository, homepage and bugs as the project wrote them', () => {
      const own = {
        repository: 'github:acme/elsewhere',
        homepage: 'https://acme.dev/tool',
        bugs: 'https://acme.dev/tool/issues',
      }
      const scratch = createScratch({ 'package.json': createPackageJsonFixture(own) })
      scratch.setOrigin('git@github.com:acme/tool.git')

      setUp(scratch, { target: 'npm' })

      expect(readJson(scratch, 'package.json')).toMatchObject(own)
    })
  })

  describe('Scenario: An npm package with no entry point', () => {
    it('writes no files field, leaving npm its own rules', () => {
      const scratch = createScratch({ 'package.json': createPackageJsonFixture() })

      setUp(scratch, { target: 'npm' })

      expect(readJson(scratch, 'package.json')).not.toHaveProperty('files')
    })
  })

  describe('Scenario: A new npm package at its release', () => {
    it('builds and publishes the release by hand, then adds the release workflow as its trusted publisher', () => {
      const scratch = createReleasedPackage({ scripts: { build: 'tsc' } })
      const npmRegistry = new NpmRegistryFake()

      const answer = setUp(scratch, { target: 'npm', interactive: true }, npmRegistry)

      expect(answer).toMatchObject({
        _tag: 'SetUp',
        npm: {
          _tag: 'Trusted',
          packages: ['@acme/tool'],
          repository: 'acme/tool',
          published: '1.2.0',
          removedPlaceholders: [],
          notListedYet: [],
        },
        written: ['.release-it.json', '.github/workflows/release.yml', 'package.json'],
      })
      expect(npmRegistry.calls).toEqual([
        'isPublished @acme/tool',
        'signIn',
        'build',
        'publish',
        'trust @acme/tool acme/tool release.yml',
        'listVersions @acme/tool',
      ])
    })
  })

  describe('Scenario: A new npm package with no release', () => {
    it('publishes nothing and says to run the setup again after the first release', () => {
      const scratch = createScratch({ 'package.json': createPackageJsonFixture() })
      scratch.setOrigin('https://github.com/acme/tool.git')
      const npmRegistry = new NpmRegistryFake()

      const answer = setUp(scratch, { target: 'npm', interactive: true }, npmRegistry)

      expect(answer).toMatchObject({ npm: { _tag: 'NoReleaseYet', packages: ['@acme/tool'] } })
      expect(npmRegistry.calls).toEqual(['isPublished @acme/tool'])
    })
  })

  describe('Scenario: A new npm package away from its release', () => {
    it('publishes nothing from a tree that changed since the tag', () => {
      const scratch = createReleasedPackage()
      scratch.project.writeText('README.md', 'changed\n')
      const npmRegistry = new NpmRegistryFake()

      const answer = setUp(scratch, { target: 'npm', interactive: true }, npmRegistry)

      expect(answer).toMatchObject({ npm: { _tag: 'NotAtRelease', tag: 'v1.2.0' } })
      expect(npmRegistry.calls).toEqual(['isPublished @acme/tool'])
    })
  })

  describe("Scenario: A new npm package at its release, set up from another repository's git hook", () => {
    it('reads the project’s own repository, never the one GIT_DIR and GIT_INDEX_FILE name', () => {
      const scratch = createReleasedPackage({ scripts: { build: 'tsc' } })
      const other = createScratch({ 'README.md': 'another repository\n' })
      other.tag('v0.0.1')
      const npmRegistry = new NpmRegistryFake()
      process.env.GIT_DIR = join(other.root, '.git')
      process.env.GIT_INDEX_FILE = join(other.root, '.git', 'index')

      try {
        const answer = setUp(scratch, { target: 'npm', interactive: true }, npmRegistry)

        expect(answer).toMatchObject({ npm: { _tag: 'Trusted', published: '1.2.0' } })
      } finally {
        delete process.env.GIT_DIR
        delete process.env.GIT_INDEX_FILE
      }
    })
  })

  describe('Scenario: An npm package npm already holds', () => {
    it('adds the trusted publisher alone', () => {
      const scratch = createReleasedPackage()
      const npmRegistry = new NpmRegistryFake()
      npmRegistry.isPublishedToReturn = true

      const answer = setUp(scratch, { target: 'npm', interactive: true }, npmRegistry)

      expect(answer).toMatchObject({ npm: { _tag: 'Trusted', published: undefined } })
      expect(npmRegistry.calls).toEqual([
        'isPublished @acme/tool',
        'holdsVersion @acme/tool@1.2.0',
        'signIn',
        'trust @acme/tool acme/tool release.yml',
        'listVersions @acme/tool',
      ])
    })
  })

  describe('Scenario: An npm package already published from its release workflow', () => {
    it('does nothing on npm when run again with --target npm', () => {
      const scratch = createReleasedPackage()
      setUp(scratch, { target: 'npm' })
      const npmRegistry = new NpmRegistryFake()
      npmRegistry.isPublishedToReturn = true

      const answer = setUp(scratch, { target: 'npm', interactive: true }, npmRegistry)

      expect(answer).toMatchObject({ npm: { _tag: 'AlreadyOptedIn' } })
      expect(npmRegistry.calls).toEqual(['isPublished @acme/tool', 'holdsVersion @acme/tool@1.2.0'])
    })
  })

  describe('Scenario: An npm package whose latest release never reached npm', () => {
    it('publishes that release, then adds the trusted publisher', () => {
      const scratch = createScratch({ 'package.json': createPackageJsonFixture() })
      scratch.setOrigin('https://github.com/acme/tool.git')
      setUp(scratch, { target: 'npm' })
      scratch.tag('v1.2.0')
      const npmRegistry = new NpmRegistryFake()
      npmRegistry.isPublishedToReturn = true
      npmRegistry.holdsVersionToReturn = false

      const answer = setUp(scratch, { target: 'npm', interactive: true }, npmRegistry)

      expect(answer).toMatchObject({ npm: { _tag: 'Trusted', published: '1.2.0' } })
    })
  })

  describe('Scenario: The npm target outside a terminal', () => {
    it('does nothing on npm, where the two-factor prompt could not reach the owner', () => {
      const scratch = createReleasedPackage()
      const npmRegistry = new NpmRegistryFake()

      const answer = setUp(scratch, { target: 'npm', interactive: false }, npmRegistry)

      expect(answer).toMatchObject({ npm: { _tag: 'NotInTerminal' } })
      expect(npmRegistry.calls).toEqual([])
    })
  })

  describe('Scenario: The first publish fails', () => {
    it('still writes the files, and adds no trusted publisher', () => {
      const scratch = createReleasedPackage()
      const npmRegistry = new NpmRegistryFake()
      npmRegistry.publishToReturn = false

      const answer = setUp(scratch, { target: 'npm', interactive: true }, npmRegistry)

      expect(answer).toMatchObject({
        npm: { _tag: 'Failed', step: 'publish' },
        written: ['.release-it.json', '.github/workflows/release.yml', 'package.json'],
      })
      expect(npmRegistry.calls).toEqual(['isPublished @acme/tool', 'signIn', 'publish'])
    })
  })

  describe('Scenario: The owner does not sign in to npm', () => {
    it('still writes the files, and neither publishes nor adds a trusted publisher', () => {
      const scratch = createReleasedPackage()
      const npmRegistry = new NpmRegistryFake()
      npmRegistry.signInToReturn = false

      const answer = setUp(scratch, { target: 'npm', interactive: true }, npmRegistry)

      expect(answer).toMatchObject({
        npm: { _tag: 'Failed', step: 'sign-in' },
        written: ['.release-it.json', '.github/workflows/release.yml', 'package.json'],
      })
      expect(npmRegistry.calls).toEqual(['isPublished @acme/tool', 'signIn'])
    })
  })

  describe('Scenario: An npm package with no GitHub repository', () => {
    it('does nothing on npm: no workflow can be its trusted publisher', () => {
      const scratch = createScratch({ 'package.json': createPackageJsonFixture() })
      scratch.tag('v1.2.0')
      const npmRegistry = new NpmRegistryFake()

      const answer = setUp(scratch, { target: 'npm', interactive: true }, npmRegistry)

      expect(answer).toMatchObject({ npm: { _tag: 'NoGitHubRepository' } })
      expect(npmRegistry.calls).toEqual(['isPublished @acme/tool'])
    })
  })

  describe('Scenario: The npm target and no package name', () => {
    it('refuses', () => {
      const scratch = createScratch({
        'package.json': `${JSON.stringify({ version: '1.2.0', packageManager: 'pnpm@12.11.2' })}\n`,
      })

      expect(setUp(scratch, { target: 'npm' })).toMatchObject({
        _tag: 'Refused',
        error: { _tag: 'NoPackageNameError' },
      })
    })
  })

  describe('Scenario: A project whose git hooks the setup wrote before', () => {
    it("leaves them, the commitlint configuration and prepare as they are: they are oxc-config project setup's", () => {
      const hooks = {
        '.githooks/pre-commit':
          "# Written by release-it-config setup; the project's own to change.\npnpm exec lint-staged\n",
        '.githooks/commit-msg':
          '# Written by release-it-config setup; the project\'s own to change.\npnpm exec commitlint --edit "$1"\n',
        'commitlint.config.mjs':
          "export default { extends: ['./node_modules/@thyi/release-it-config/commitlint.config.js'] }\n",
      }
      const scratch = createScratch({
        'package.json': createPackageJsonFixture({
          scripts: { prepare: 'git config core.hooksPath .githooks' },
          devDependencies: { '@commitlint/cli': '21.3.0' },
        }),
        ...hooks,
      })

      const answer = setUp(scratch)

      expect(answer).toMatchObject({ _tag: 'SetUp' })
      expect(answer).not.toHaveProperty('gitHooks')

      for (const [file, text] of Object.entries(hooks))
        expect(scratch.project.readText(file)).toBe(text)
      expect(readJson(scratch, 'package.json')).toMatchObject({
        scripts: { prepare: 'git config core.hooksPath .githooks' },
        devDependencies: { '@commitlint/cli': '21.3.0' },
      })
    })

    it('writes no hook, commitlint configuration or prepare in a project that has none', () => {
      const scratch = createScratch({ 'package.json': createPackageJsonFixture() })

      setUp(scratch)

      for (const file of ['.githooks/pre-commit', '.githooks/commit-msg', 'commitlint.config.mjs'])
        expect(scratch.project.readText(file)).toBeUndefined()
      expect(readJson(scratch, 'package.json')).not.toHaveProperty(['scripts', 'prepare'])
    })
  })

  describe("Scenario: The release's commit types", () => {
    it("are @thyi/oxc-config's commitlint preset's, in its order", () => {
      const configuration = z
        .object({
          plugins: z.object({
            '@release-it/conventional-changelog': z.object({
              preset: z.object({ types: z.array(z.object({ type: z.string() })) }),
            }),
          }),
        })
        .parse(JSON.parse(readFileSync(join(OWN_ROOT, '.release-it.json'), 'utf8')))
      const releaseTypes = configuration.plugins[
        '@release-it/conventional-changelog'
      ].preset.types.map((entry) => entry.type)

      expect(releaseTypes).toEqual(COMMIT_TYPES)
    })
  })

  describe("Scenario: The CI template's scripts", () => {
    it("are test-config's or oxc-config's, but build, check:own and pnpm ci", () => {
      const runs = Object.values(
        z
          .object({ jobs: z.record(z.string(), ciJobSchema) })
          .parse(parse(createCiWorkflowTemplateFixture())).jobs,
      ).flatMap(getRuns)
      const scripts = runs.flatMap((run) => /^pnpm ([\w:.-]+)$/.exec(run)?.[1] ?? [])
      const known = new Set<string>([
        ...TEST_SCRIPTS.map(({ name }) => name),
        ...CALLED_SCRIPTS.map(({ name }) => name),
      ])

      expect({
        unknown: scripts.filter((script) => !known.has(script)),
        found: scripts.length,
      }).toStrictEqual({ unknown: ['ci', 'check:own', 'ci', 'ci', 'build', 'ci', 'ci'], found: 16 })
    })
  })

  describe('Scenario: A CI workflow that installs with --frozen-lockfile', () => {
    it('installs with pnpm ci instead, the rest of the workflow as it was', () => {
      const ci = [
        'name: NPM Package CI',
        'on: [push, pull_request]',
        'jobs:',
        '  ci:',
        '    runs-on: ubuntu-latest',
        '    steps:',
        '      - name: Install dependencies',
        '        run: pnpm install --frozen-lockfile',
        '      - run: pnpm i --frozen-lockfile',
        '      - run: pnpm install --frozen-lockfile --prefer-offline',
        '',
      ].join('\n')
      const scratch = createScratch({
        'package.json': createPackageJsonFixture(),
        '.github/workflows/main.yml': ci,
      })

      const answer = setUp(scratch)

      expect(answer).toMatchObject({
        written: expect.arrayContaining(['.github/workflows/main.yml']),
      })
      expect(scratch.project.readText('.github/workflows/main.yml')).toBe(
        ci
          .replace('run: pnpm install --frozen-lockfile\n', 'run: pnpm ci\n')
          .replace('run: pnpm i --frozen-lockfile\n', 'run: pnpm ci\n'),
      )
    })
  })

  describe('Scenario: A project with no .nvmrc', () => {
    it("writes the setup's own Node version there", () => {
      const scratch = createScratch({ 'package.json': createPackageJsonFixture() }, false)

      expect(setUp(scratch)).toMatchObject({
        nodeVersion: 'v26.15.0',
        written: expect.arrayContaining(['.nvmrc']),
      })
      expect(scratch.project.readText('.nvmrc')).toBe('v26.15.0\n')
    })
  })

  describe('Scenario: A project with its own .nvmrc', () => {
    it('keeps it', () => {
      const scratch = createScratch({ 'package.json': createPackageJsonFixture() })

      expect(setUp(scratch)).toMatchObject({ nodeVersion: undefined })
      expect(scratch.project.readText('.nvmrc')).toBe('v26.14.0\n')
    })
  })

  describe('Scenario: A project on an older pnpm', () => {
    it("moves packageManager to the setup's own pnpm", () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture({ packageManager: 'pnpm@10.33.0' }),
      })

      expect(setUp(scratch)).toMatchObject({
        _tag: 'SetUp',
        packageManager: 'pnpm@12.11.2+sha512.abc',
      })
      expect(readJson(scratch, 'package.json')).toMatchObject({
        packageManager: 'pnpm@12.11.2+sha512.abc',
      })
    })
  })

  describe('Scenario: A package.json with no packageManager', () => {
    it("gives it the setup's own pnpm", () => {
      const scratch = createScratch({
        'package.json': `${JSON.stringify({ name: '@acme/tool', version: '1.2.0' })}\n`,
      })

      expect(setUp(scratch)).toMatchObject({ packageManager: 'pnpm@12.11.2+sha512.abc' })
      expect(readJson(scratch, 'package.json')).toMatchObject({
        packageManager: 'pnpm@12.11.2+sha512.abc',
      })
    })
  })

  describe('Scenario: A project on a newer pnpm', () => {
    it('keeps its own', () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture({ packageManager: 'pnpm@12.28.0' }),
      })

      expect(setUp(scratch)).toMatchObject({ _tag: 'SetUp', packageManager: undefined })
      expect(readJson(scratch, 'package.json')).toMatchObject({ packageManager: 'pnpm@12.28.0' })
    })
  })

  describe('Scenario: A project on another package manager', () => {
    it('refuses', () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture({ packageManager: 'yarn@4.5.0' }),
      })

      expect(setUp(scratch)).toMatchObject({
        _tag: 'Refused',
        error: { _tag: 'OtherPackageManagerError', problem: expect.stringContaining('yarn@4.5.0') },
      })
    })
  })

  describe('Scenario: A release from a public repository', () => {
    it('publishes the package with its provenance', () => {
      const scratch = createScratch({ 'package.json': createPackageJsonFixture() })

      setUp(scratch, { target: 'npm' })

      expect(runPublishStep(scratch, false)).toStrictEqual([
        'pnpm publish --access public --loglevel=debug --provenance',
      ])
    })

    it("publishes a monorepo's packages with theirs", () => {
      const scratch = createScratch(createMonorepoFilesFixture())

      setUp(scratch, { target: 'npm' })

      expect(runPublishStep(scratch, false)).toStrictEqual([
        'pnpm -r publish --access public --loglevel=debug --provenance',
      ])
    })
  })

  describe('Scenario: A release from a private repository', () => {
    it('publishes the package without provenance, and says why', () => {
      const scratch = createScratch({ 'package.json': createPackageJsonFixture() })

      setUp(scratch, { target: 'npm' })

      expect(runPublishStep(scratch, true)).toStrictEqual([
        'npm makes no provenance for a private repository: publishing without it',
        'pnpm publish --access public --loglevel=debug',
      ])
    })
  })

  describe("Scenario: npm refuses the release workflow's sign-in", () => {
    it("publishes at pnpm's debug level, the only one that prints npm's reason", () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture(),
        '.github/workflows/main.yml': NPM_CI,
      })

      setUp(scratch, { target: 'npm' })

      for (const isPrivate of [true, false])
        expect(runPublishStep(scratch, isPrivate).at(-1)).toMatch(
          /^pnpm publish --access public --loglevel=debug/,
        )
    })
  })

  describe('Scenario: A monorepo opted in to npm', () => {
    it("publishes every public workspace package at the root's one version", () => {
      const scratch = createScratch(createMonorepoFilesFixture())

      const answer = setUp(scratch, { target: 'npm' })

      expect(answer).toMatchObject({
        _tag: 'SetUp',
        target: 'npm',
        monorepoPackages: ['@acme/core', '@acme/hours'],
      })
      expect(readJson(scratch, '.release-it.json')).toMatchObject({
        hooks: { 'after:bump': ['pnpm -r exec npm pkg set version=${version}'] },
      })
      expect(runPublishStep(scratch, true).at(-1)).toBe(
        'pnpm -r publish --access public --loglevel=debug',
      )
      expect(readJson(scratch, 'package.json')).toMatchObject({
        scripts: { 'release:first-publish': 'release-it-config package publish --text' },
      })
    })
  })

  describe('Scenario: A monorepo set up for npm before', () => {
    it('keeps publishing its packages when run again with --target npm', () => {
      const scratch = createScratch(createMonorepoFilesFixture())
      setUp(scratch, { target: 'npm' })

      expect(setUp(scratch, { target: 'npm' })).toMatchObject({
        target: 'npm',
        monorepoPackages: ['@acme/core', '@acme/hours'],
        written: [],
      })
    })
  })

  describe('Scenario: A monorepo whose packages are all private', () => {
    it('makes one GitHub release for the whole repository', () => {
      const scratch = createScratch(createMonorepoFilesFixture(false))

      expect(setUp(scratch)).toMatchObject({ target: 'github-release', monorepoPackages: [] })
      expect(readJson(scratch, '.release-it.json')).not.toHaveProperty(['hooks', 'after:bump'])
    })
  })

  describe('Scenario: The npm target where nothing would publish', () => {
    it('refuses', () => {
      const scratch = createScratch(createMonorepoFilesFixture(false))

      expect(setUp(scratch, { target: 'npm' })).toMatchObject({
        _tag: 'Refused',
        error: { _tag: 'NothingToPublishError' },
      })
    })
  })

  describe('Scenario: A new monorepo at its release', () => {
    it("publishes the workspace once, then adds each package's trusted publisher", () => {
      const scratch = createScratch(createMonorepoFilesFixture())
      scratch.tag('v1.2.0')
      scratch.setOrigin('git@github.com:acme/tool.git')
      const npmRegistry = new NpmRegistryFake()

      const answer = setUp(scratch, { target: 'npm', interactive: true }, npmRegistry)

      expect(answer).toMatchObject({
        npm: { _tag: 'Trusted', packages: ['@acme/core', '@acme/hours'], published: '1.2.0' },
      })
      expect(npmRegistry.calls).toEqual([
        'isPublished @acme/core',
        'isPublished @acme/hours',
        'signIn',
        'publishWorkspace',
        'trust @acme/core acme/tool release.yml',
        'listVersions @acme/core',
        'trust @acme/hours acme/tool release.yml',
        'listVersions @acme/hours',
      ])
    })
  })

  describe('Scenario: The target named on the command line', () => {
    it('uses the target named, whatever package.json tells', () => {
      const scratch = createScratch({ 'package.json': createPackageJsonFixture() })

      const answer = setUp(scratch, { target: 'npm' })

      expect(answer).toMatchObject({ _tag: 'SetUp', target: 'npm' })
      const { job, stepNames } = readWorkflow(scratch)
      expect(job.permissions).toEqual({ contents: 'write', 'id-token': 'write' })
      expect(stepNames).toContain('Publish')
    })
  })

  describe("Scenario: A release after the project's own CI workflow", () => {
    it('builds the package, asks no actions: read, and runs no check of the project', () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture({
          scripts: { build: 'tsc' },
          devDependencies: { oxfmt: '0.64.0', oxlint: '1.79.0' },
        }),
      })

      setUp(scratch)

      const { job, stepNames } = readWorkflow(scratch)
      expect(job.permissions).toEqual({ contents: 'write' })
      expect(stepNames).toEqual([
        'Checkout',
        'Release only the commit CI tested',
        'Set Git User',
        'Install pnpm',
        'Install Node.js',
        'Install dependencies',
        'Build Package',
        'Verify dependency integrity',
        'Release and Publish',
      ])
    })
  })

  describe('Scenario: A project with no build script', () => {
    it('writes no Build Package step, downloads no compiled output, and asks no actions: read', () => {
      const scratch = createScratch({ 'package.json': createPackageJsonFixture() })

      setUp(scratch)

      const { job, stepNames } = readWorkflow(scratch)
      expect(stepNames).not.toContain('Build Package')
      expect(stepNames).not.toContain('Download compiled output')
      expect(job.permissions).toEqual({ contents: 'write' })
    })
  })

  describe('Scenario: The project pins newer action digests', () => {
    it("uses the project's digest and comment for an action it pins", () => {
      const digest = '3d3c42e5aac5ba805825da76410c181273ba90b1'
      const scratch = createScratch({
        'package.json': createPackageJsonFixture(),
        '.github/workflows/main.yml': createCiWorkflowFixture(
          'NPM Package CI',
          `      - uses: actions/checkout@${digest} # v7.0.1\n`,
        ),
      })

      setUp(scratch)

      const text = scratch.project.readText('.github/workflows/release.yml') ?? ''
      expect(text).toContain(`uses: actions/checkout@${digest} # v7.0.1`)
      expect(text).not.toContain('actions/checkout@de0fac2e4500dabe0009e67214ff5f5447ce83dd')
    })
  })

  describe("Scenario: A release configuration with the project's own check", () => {
    it("keeps the project's check after the guard hook, and drops the echo and git pull", () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture({ private: true }),
        '.release-it.json': `${JSON.stringify({
          hooks: {
            'before:init': [
              "echo 'Starting'",
              'git pull',
              'pnpm exec renovate-config-validator --strict default.json',
            ],
          },
        })}\n`,
      })

      const answer = setUp(scratch)

      expect(answer).toMatchObject({
        _tag: 'SetUp',
        keptChecks: ['pnpm exec renovate-config-validator --strict default.json'],
      })
      expect(readJson(scratch, '.release-it.json')).toMatchObject({
        hooks: {
          'before:init': [
            'test -f node_modules/@thyi/release-it-config/.release-it.json',
            'pnpm exec renovate-config-validator --strict default.json',
          ],
        },
      })
    })
  })

  describe('Scenario: A project that uses Prettier', () => {
    it('writes .prettierignore holding CHANGELOG.md', () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture({ devDependencies: { prettier: '3.6.2' } }),
      })

      const answer = setUp(scratch)

      expect(answer).toMatchObject({ written: expect.arrayContaining(['.prettierignore']) })
      expect(scratch.project.readText('.prettierignore')).toBe('CHANGELOG.md\n')
    })
  })

  describe('Scenario: A project that formats with oxfmt and depends on prettier', () => {
    it('writes no .prettierignore: oxfmt formats it and keeps CHANGELOG.md out', () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture({ dependencies: { prettier: '3.8.1' } }),
        'oxfmt.config.ts': [
          "import { oxfmtConfig } from '@thyi/oxc-config/oxfmt'",
          "import { defineConfig } from 'oxfmt'",
          '',
          'export default defineConfig({',
          '  ...oxfmtConfig,',
          "  ignorePatterns: ['dist'],",
          '})',
          '',
        ].join('\n'),
      })

      const answer = setUp(scratch)

      expect(answer).toMatchObject({ written: expect.arrayContaining(['oxfmt.config.ts']) })
      expect(scratch.project.readText('.prettierignore')).toBeUndefined()
    })
  })

  describe('Scenario: A project with an oxfmt configuration', () => {
    it('keeps its ignorePatterns and adds CHANGELOG.md', () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture(),
        '.oxfmtrc.json': `${JSON.stringify({ ignorePatterns: ['dist'] })}\n`,
      })

      setUp(scratch)

      expect(readJson(scratch, '.oxfmtrc.json')).toEqual({
        ignorePatterns: ['dist', 'CHANGELOG.md'],
      })
    })
  })

  describe('Scenario: A project set up by oxc-config', () => {
    /** oxfmt.config.ts as oxc-config project setup writes it, then formats it, around its ignorePatterns. */
    const createOxfmtConfiguration = (ignorePatterns: string): string =>
      [
        "import { oxfmtConfig } from '@thyi/oxc-config/oxfmt'",
        "import { defineConfig } from 'oxfmt'",
        '',
        'export default defineConfig({',
        '  ...oxfmtConfig,',
        `${ignorePatterns}})`,
        '',
      ].join('\n')

    /** The options of @thyi/oxc-config 4.4.5's oxfmt preset that decide how this file prints. */
    const PRESET_OPTIONS = { printWidth: 100, semi: false, singleQuote: true, trailingComma: 'all' }

    const setUpWith = (ignorePatterns: string): { text: string; check: number | null } => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture(),
        'oxfmt.config.ts': createOxfmtConfiguration(ignorePatterns),
        'preset.json': `${JSON.stringify(PRESET_OPTIONS)}\n`,
      })

      setUp(scratch)

      const check = spawnSync(
        OXFMT,
        ['--check', '--config', 'preset.json', 'oxfmt.config.ts', '.github/workflows/release.yml'],
        { cwd: scratch.root, encoding: 'utf8' },
      )

      return { text: scratch.project.readText('oxfmt.config.ts') ?? '', check: check.status }
    }

    it("keeps what oxfmt.config.ts held and adds CHANGELOG.md to its ignorePatterns, it and release.yml as the preset's oxfmt --check accepts them", () => {
      expect(setUpWith('')).toEqual({
        text: createOxfmtConfiguration("  ignorePatterns: ['CHANGELOG.md'],\n"),
        check: 0,
      })
      expect(setUpWith("  ignorePatterns: ['dist', 'pnpm-lock.yaml'],\n")).toEqual({
        text: createOxfmtConfiguration(
          "  ignorePatterns: ['dist', 'pnpm-lock.yaml', 'CHANGELOG.md'],\n",
        ),
        check: 0,
      })
      expect(
        setUpWith(
          "  ignorePatterns: ['.release-it.json', 'pnpm-lock.yaml', 'docs/rules/index.html', 'output'],\n",
        ),
      ).toEqual({
        text: createOxfmtConfiguration(
          [
            '  ignorePatterns: [',
            "    '.release-it.json',",
            "    'pnpm-lock.yaml',",
            "    'docs/rules/index.html',",
            "    'output',",
            "    'CHANGELOG.md',",
            '  ],',
            '',
          ].join('\n'),
        ),
        check: 0,
      })
      expect(
        setUpWith("  ignorePatterns: [\n    // Machine-written.\n    'pnpm-lock.yaml',\n  ],\n"),
      ).toEqual({
        text: createOxfmtConfiguration(
          "  ignorePatterns: [\n    // Machine-written.\n    'pnpm-lock.yaml',\n    'CHANGELOG.md',\n  ],\n",
        ),
        check: 0,
      })
      expect(setUpWith("  ignorePatterns: ['CHANGELOG.md'],\n").text).toBe(
        createOxfmtConfiguration("  ignorePatterns: ['CHANGELOG.md'],\n"),
      )
    })
  })

  describe("Scenario: The written files pass the project's format check", () => {
    it('writes .release-it.json and .oxfmtrc.json as oxfmt --check accepts them', () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture(),
        '.oxfmtrc.json': `${JSON.stringify({ ignorePatterns: ['dist'] }, null, 2)}\n`,
      })

      setUp(scratch)

      const check = spawnSync(OXFMT, ['--check', '.release-it.json', '.oxfmtrc.json'], {
        cwd: scratch.root,
        encoding: 'utf8',
      })
      expect({ status: check.status, stdout: check.stdout }).toMatchObject({ status: 0 })
    })
  })

  describe('Scenario: A project whose oxfmt prints at 80 columns', () => {
    it('writes .release-it.json as oxfmt --check accepts it at 80 columns', () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture(),
        '.oxfmtrc.json': `${JSON.stringify({ printWidth: 80, ignorePatterns: ['CHANGELOG.md'] }, null, 2)}\n`,
      })

      setUp(scratch)

      const check = spawnSync(OXFMT, ['--check', '.release-it.json'], {
        cwd: scratch.root,
        encoding: 'utf8',
      })
      expect({ status: check.status, stdout: check.stdout }).toMatchObject({ status: 0 })
    })
  })

  describe('Scenario: A project formatted by its own oxfmt', () => {
    it("writes every file as the project's oxfmt prints it, and nothing on a second run", () => {
      const scratch = createScratch(
        {
          'package.json': createPackageJsonFixture({ main: 'dist/index.js' }),
          'oxfmt.config.ts': [
            "import { oxfmtConfig } from '@thyi/oxc-config/oxfmt'",
            "import { defineConfig } from 'oxfmt'",
            '',
            'export default defineConfig({',
            '  ...oxfmtConfig,',
            '})',
            '',
          ].join('\n'),
        },
        false,
      )
      scratch.setOrigin('git@github.com:acme/tool.git')
      // oxfmt and the preset installed, as `oxc-config project setup` installs them: this repository's own.
      mkdirSync(join(scratch.root, 'node_modules/.bin'), { recursive: true })
      mkdirSync(join(scratch.root, 'node_modules/@thyi'), { recursive: true })
      symlinkSync(
        join(OWN_ROOT, 'node_modules/.bin/oxfmt'),
        join(scratch.root, 'node_modules/.bin/oxfmt'),
      )
      symlinkSync(join(OWN_ROOT, 'node_modules/oxfmt'), join(scratch.root, 'node_modules/oxfmt'))
      symlinkSync(
        join(OWN_ROOT, 'node_modules/@thyi/oxc-config'),
        join(scratch.root, 'node_modules/@thyi/oxc-config'),
      )

      setUp(scratch, { target: 'npm' })

      const check = spawnSync(OXFMT, ['--check', '.release-it.json', 'package.json'], {
        cwd: scratch.root,
        encoding: 'utf8',
      })
      expect({ status: check.status, stdout: check.stdout }).toMatchObject({ status: 0 })
      // oxfmt has no parser for .nvmrc: the setup's own text stays.
      expect(scratch.project.readText('.nvmrc')).toBe(`${VERSIONS.nodeVersion}\n`)
      expect(setUp(scratch, { target: 'npm' })).toMatchObject({ written: [] })
    })
  })

  describe('Scenario: A project already set up', () => {
    it('writes nothing the second time', () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture({ devDependencies: { prettier: '3.6.2' } }),
        '.github/workflows/main.yml': NPM_CI,
        '.oxfmtrc.json': `${JSON.stringify({ ignorePatterns: ['dist'] })}\n`,
      })
      setUp(scratch)

      expect(setUp(scratch)).toMatchObject({ _tag: 'SetUp', written: [] })
    })
  })

  describe("Scenario: A package.json at its latest tag's version", () => {
    it('sets the project up', () => {
      const scratch = createScratch({ 'package.json': createPackageJsonFixture() })
      scratch.tag('1.2.0')

      expect(setUp(scratch)).toMatchObject({ _tag: 'SetUp' })
    })
  })

  describe('Scenario: A package.json behind its latest tag', () => {
    it('refuses, writing nothing', () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture({ version: '0.0.0' }),
      })
      scratch.tag('v1.2.0')

      expect(setUp(scratch)).toMatchObject({
        _tag: 'Refused',
        error: { _tag: 'VersionBehindTagError' },
      })
      expect(scratch.project.readText('.release-it.json')).toBeUndefined()
    })
  })

  describe('Scenario: No package.json', () => {
    it('refuses', () => {
      const scratch = createScratch({})

      expect(setUp(scratch)).toMatchObject({
        _tag: 'Refused',
        error: { _tag: 'NoPackageJsonError' },
      })
    })
  })

  describe('Scenario: A release-it key in package.json', () => {
    it('refuses, writing nothing', () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture({ 'release-it': { git: {} } }),
      })

      expect(setUp(scratch)).toMatchObject({
        _tag: 'Refused',
        error: { _tag: 'OtherReleaseConfigurationError' },
      })
      expect(scratch.project.readText('.release-it.json')).toBeUndefined()
    })
  })

  describe('Scenario: Another release-it configuration file', () => {
    it('refuses, naming the file', () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture(),
        '.release-it.yaml': 'git:\n  requireBranch: main\n',
      })

      expect(setUp(scratch)).toMatchObject({
        _tag: 'Refused',
        error: {
          _tag: 'OtherReleaseConfigurationError',
          problem: expect.stringMatching(/^\.release-it\.yaml /),
        },
      })
    })
  })

  describe('Scenario: The Verdaccio target', () => {
    it("refuses: no runner reaches the owner's registry yet", () => {
      const scratch = createScratch({ 'package.json': createPackageJsonFixture() })

      expect(setUp(scratch, { target: 'verdaccio' })).toMatchObject({
        _tag: 'Refused',
        error: { _tag: 'VerdaccioTargetError' },
      })
    })
  })

  describe('Scenario: The npm target and another registry', () => {
    it('refuses, naming the registry', () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture({
          publishConfig: { registry: 'https://npm.example.com' },
        }),
      })

      expect(setUp(scratch, { target: 'npm' })).toMatchObject({
        _tag: 'Refused',
        error: {
          _tag: 'OtherRegistryError',
          problem: expect.stringContaining('https://npm.example.com'),
        },
      })
    })
  })

  describe('Scenario: A VS Code extension with no package script', () => {
    it('refuses', () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture({ engines: { vscode: '^1.110.0' } }),
      })

      expect(setUp(scratch)).toMatchObject({
        _tag: 'Refused',
        error: { _tag: 'MissingPackageScriptError' },
      })
    })
  })

  describe('Scenario: Several CI workflows and no --after', () => {
    it('refuses, naming them', () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture(),
        '.github/workflows/lint.yml': createCiWorkflowFixture('lint'),
        '.github/workflows/test.yml': createCiWorkflowFixture('test'),
      })

      expect(setUp(scratch)).toMatchObject({
        _tag: 'Refused',
        error: {
          _tag: 'SeveralCiWorkflowsError',
          problem: expect.stringContaining('(lint, test)'),
        },
      })
    })
  })

  describe('Scenario: Several CI workflows and an --after', () => {
    it('runs the release after the workflow named', () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture(),
        '.github/workflows/lint.yml': createCiWorkflowFixture('lint'),
        '.github/workflows/test.yml': createCiWorkflowFixture('test'),
      })

      expect(setUp(scratch, { after: 'test' })).toMatchObject({
        _tag: 'SetUp',
        chainedAfter: 'test',
      })
      expect(readWorkflow(scratch).on).toMatchObject({ workflow_run: { workflows: ['test'] } })
    })
  })

  describe('Scenario: An --after that names no workflow', () => {
    it("refuses, naming the project's workflows", () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture(),
        '.github/workflows/main.yml': NPM_CI,
      })

      expect(setUp(scratch, { after: 'deploy' })).toMatchObject({
        _tag: 'Refused',
        error: {
          _tag: 'UnknownCiWorkflowError',
          problem: expect.stringContaining('NPM Package CI'),
        },
      })
    })
  })

  describe('Scenario: The owner sets up a GitHub Packages package', () => {
    it("writes a release workflow publishing to GitHub Packages with the workflow's own token, the registry in publishConfig, and no first publish by hand", () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture({ version: '0.2.0', scripts: { build: 'tsc' } }),
      })
      scratch.tag('v0.2.0')
      scratch.setOrigin('git@github.com:acme/tool.git')
      scratch.project.writeText('.github/workflows/main.yml', NPM_CI)

      const answer = setUp(scratch, { target: 'github-packages' })
      const { job, stepNames } = readWorkflow(scratch)
      const installNode = job.steps.find((step) => step.name === 'Install Node.js')
      const publish = job.steps.find((step) => step.name === 'Publish')
      const packageJson = z
        .object({
          publishConfig: z.unknown().optional(),
          scripts: z.record(z.string(), z.string()),
          repository: z.unknown().optional(),
        })
        .parse(readJson(scratch, 'package.json'))

      expect({
        answer: {
          _tag: answer._tag,
          target: 'target' in answer ? answer.target : undefined,
          written: 'written' in answer ? answer.written : undefined,
        },
        permissions: job.permissions,
        registry: installNode?.with?.['registry-url'],
        publish: { run: publish?.run, token: publish?.env?.['NODE_AUTH_TOKEN'] },
        trustedPublishing: stepNames.filter((name) =>
          ['Upgrade to Latest NPM CLI', 'Verify NPM CLI for Trusted Publishing'].includes(
            String(name),
          ),
        ),
        publishConfig: packageJson.publishConfig,
        scripts: packageJson.scripts,
        repository: packageJson.repository !== undefined,
      }).toStrictEqual({
        answer: {
          _tag: 'SetUp',
          target: 'github-packages',
          written: ['.release-it.json', '.github/workflows/release.yml', 'package.json'],
        },
        permissions: { contents: 'write', packages: 'write' },
        registry: 'https://npm.pkg.github.com',
        publish: { run: 'pnpm publish', token: '${{ secrets.GITHUB_TOKEN }}' },
        trustedPublishing: [],
        publishConfig: { registry: 'https://npm.pkg.github.com' },
        scripts: { build: 'tsc', release: 'release-it', 'release:dry': 'release-it --dry-run' },
        repository: true,
      })
      expect(scratch.project.readText('.github/workflows/release.yml')).toContain(
        '        # zizmor: ignore[use-trusted-publishing]\n        run: pnpm publish\n',
      )
    })
  })

  describe("Scenario: A package not scoped to its repository's owner", () => {
    it("refuses, writing nothing, naming the name scoped to the repository's owner", () => {
      const scratch = createReleasedPackage({ name: '@thyi/tool' })
      scratch.project.writeText('.github/workflows/main.yml', NPM_CI)

      expect(setUp(scratch, { target: 'github-packages' })).toMatchObject({
        _tag: 'Refused',
        error: { _tag: 'PackageScopeError', fix: expect.stringContaining('@acme/tool') },
      })
      expect(scratch.project.readText('.release-it.json')).toBeUndefined()
    })
  })

  describe('Scenario: A GitHub Packages package with no GitHub repository', () => {
    it('refuses, writing nothing, when origin is not on GitHub', () => {
      const scratch = createScratch({ 'package.json': createPackageJsonFixture() })
      scratch.tag('v1.2.0')
      scratch.project.writeText('.github/workflows/main.yml', NPM_CI)

      expect(setUp(scratch, { target: 'github-packages' })).toMatchObject({
        _tag: 'Refused',
        error: { _tag: 'NoGithubRepositoryError' },
      })
      expect(scratch.project.readText('.release-it.json')).toBeUndefined()
    })
  })

  describe('Scenario: A project that publishes, set up again with no --target', () => {
    it('refuses, writing nothing, naming --target github-packages and --target github-release', () => {
      const scratch = createReleasedPackage()
      scratch.project.writeText('.github/workflows/main.yml', NPM_CI)
      setUp(scratch, { target: 'github-packages' })

      expect(setUp(scratch)).toMatchObject({
        _tag: 'Refused',
        error: {
          _tag: 'TargetMissingError',
          fix: expect.stringMatching(/--target github-packages.*--target github-release/u),
        },
      })
    })
  })

  describe('Scenario: A project set up for GitHub Packages, set up again for the GitHub release', () => {
    it("removes the publish step and publishConfig's registry, and leaves .release-it.json", () => {
      const scratch = createReleasedPackage()
      scratch.project.writeText('.github/workflows/main.yml', NPM_CI)
      setUp(scratch, { target: 'github-packages' })
      const configuration = scratch.project.readText('.release-it.json')

      const answer = setUp(scratch, { target: 'github-release' })

      expect({
        answer: { _tag: answer._tag, npm: 'npm' in answer ? answer.npm : undefined },
        publish: readWorkflow(scratch).stepNames.includes('Publish'),
        publishConfig: z
          .object({ publishConfig: z.unknown().optional() })
          .parse(readJson(scratch, 'package.json')).publishConfig,
        configuration: scratch.project.readText('.release-it.json') === configuration,
      }).toStrictEqual({
        answer: { _tag: 'SetUp', npm: undefined },
        publish: false,
        publishConfig: undefined,
        configuration: true,
      })
    })
  })

  describe('Scenario: A monorepo opted in to GitHub Packages', () => {
    it("publishes every public workspace package to GitHub Packages at the root's one version", () => {
      const scratch = createScratch(createMonorepoFilesFixture())
      scratch.setOrigin('git@github.com:acme/tools.git')

      const answer = setUp(scratch, { target: 'github-packages' })
      const registryOf = (path: string) =>
        z
          .object({ publishConfig: z.object({ registry: z.string() }).optional() })
          .parse(readJson(scratch, path)).publishConfig?.registry

      expect({
        answer: {
          _tag: answer._tag,
          monorepoPackages: 'monorepoPackages' in answer ? answer.monorepoPackages : undefined,
        },
        afterBump: z
          .object({ hooks: z.object({ 'after:bump': z.unknown() }) })
          .parse(readJson(scratch, '.release-it.json')).hooks['after:bump'],
        publish: readWorkflow(scratch).job.steps.find((step) => step.name === 'Publish')?.run,
        registries: [
          'packages/core/package.json',
          'packages/hours/package.json',
          'apps/web/package.json',
        ].map(registryOf),
      }).toStrictEqual({
        answer: { _tag: 'SetUp', monorepoPackages: ['@acme/core', '@acme/hours'] },
        afterBump: ['pnpm -r exec npm pkg set version=${version}'],
        publish: 'pnpm -r publish',
        registries: ['https://npm.pkg.github.com', 'https://npm.pkg.github.com', undefined],
      })
    })
  })

  describe('Scenario: The GitHub Packages target where nothing would publish', () => {
    it('refuses, writing nothing, naming the target', () => {
      const scratch = createScratch(createMonorepoFilesFixture(false))
      scratch.setOrigin('git@github.com:acme/tools.git')

      expect(setUp(scratch, { target: 'github-packages' })).toMatchObject({
        _tag: 'Refused',
        error: {
          _tag: 'NothingToPublishError',
          problem: expect.stringMatching(/^the github-packages target publishes nothing here/u),
        },
      })
      expect(scratch.project.readText('.release-it.json')).toBeUndefined()
    })
  })

  describe('Scenario: A private package opted in to a registry', () => {
    it.each(['npm', 'github-packages'] as const)(
      'removes private from package.json, and says so, WHEN the target is %s',
      (target) => {
        const scratch = createReleasedPackage({ private: true, license: 'MIT' })

        expect(setUp(scratch, { target })).toMatchObject({
          _tag: 'SetUp',
          privateField: { _tag: 'Removed' },
        })
        expect(readJson(scratch, 'package.json')).not.toHaveProperty('private')
        expect(readJson(scratch, 'package.json')).toMatchObject({ license: 'MIT' })
      },
    )
  })

  describe('Scenario: A package made private with --private', () => {
    it('writes private true, and says so, then writes nothing WHEN run again', () => {
      const scratch = createReleasedPackage()

      expect(setUp(scratch, { target: 'github-release', makesPrivate: true })).toMatchObject({
        _tag: 'SetUp',
        privateField: { _tag: 'Set' },
      })
      expect(readJson(scratch, 'package.json')).toMatchObject({ private: true })
      expect(setUp(scratch, { target: 'github-release', makesPrivate: true })).toMatchObject({
        written: [],
        privateField: undefined,
      })
    })
  })

  describe('Scenario: A public package that stops publishing', () => {
    it.each(['npm', 'github-packages'] as const)(
      'keeps it public and says it is still public WHEN it published to %s',
      (target) => {
        const scratch = createReleasedPackage()
        setUp(scratch, { target })

        expect(setUp(scratch, { target: 'github-release' })).toMatchObject({
          _tag: 'SetUp',
          privateField: { _tag: 'StillPublic' },
        })
        expect(readJson(scratch, 'package.json')).not.toHaveProperty('private')
      },
    )
  })

  describe('Scenario: A target that publishes, with --private', () => {
    it.each(['npm', 'github-packages'] as const)(
      'refuses, writing nothing, WHEN the target is %s',
      (target) => {
        const scratch = createReleasedPackage()

        expect(setUp(scratch, { target, makesPrivate: true })).toMatchObject({
          _tag: 'Refused',
          error: { _tag: 'PrivateRefusedError', problem: expect.stringContaining(target) },
        })
        expect(scratch.project.readText('.release-it.json')).toBeUndefined()
      },
    )
  })

  describe('Scenario: A monorepo, with --private', () => {
    it('refuses, writing nothing, naming where private is written', () => {
      const scratch = createScratch(createMonorepoFilesFixture())

      expect(setUp(scratch, { target: 'github-release', makesPrivate: true })).toMatchObject({
        _tag: 'Refused',
        error: {
          _tag: 'PrivateRefusedError',
          fix: expect.stringContaining("the package's own package.json"),
        },
      })
      expect(scratch.project.readText('.release-it.json')).toBeUndefined()
    })
  })

  describe('Scenario: A package kept as private or as public as it was', () => {
    it.each([
      { target: 'github-release', fields: { private: true } },
      { target: undefined, fields: { private: true } },
      { target: 'github-release', fields: {} },
      { target: undefined, fields: {} },
    ] as const)(
      'keeps $fields as it was, and says nothing, WHEN the target is $target',
      ({ target, fields }) => {
        const scratch = createReleasedPackage(fields)

        expect(setUp(scratch, { target })).toMatchObject({ _tag: 'SetUp', privateField: undefined })
        expect(
          z.object({ private: z.unknown().optional() }).parse(readJson(scratch, 'package.json'))
            .private,
        ).toBe('private' in fields ? true : undefined)
      },
    )
  })

  describe("Scenario: A monorepo's packages, private or public", () => {
    it('keeps every private as it was, and says nothing, WHEN set up for npm, then for the GitHub release', () => {
      const scratch = createScratch(createMonorepoFilesFixture())
      const readPrivates = () =>
        [
          'package.json',
          'packages/core/package.json',
          'packages/hours/package.json',
          'apps/web/package.json',
        ].map((path) => z.object({ private: z.boolean() }).parse(readJson(scratch, path)).private)

      const answers = (['npm', 'github-release'] as const).map((target) => ({
        privateField: z
          .object({ privateField: z.unknown().optional() })
          .parse(setUp(scratch, { target })).privateField,
        privates: readPrivates(),
      }))

      expect(answers).toStrictEqual([
        { privateField: undefined, privates: [true, false, false, true] },
        { privateField: undefined, privates: [true, false, false, true] },
      ])
    })
  })
})
