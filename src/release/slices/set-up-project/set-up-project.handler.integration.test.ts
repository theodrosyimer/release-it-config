/**
 * The setup's scenarios (src/release/prd.json), each in a scratch project on the real disk and
 * with real git: its Given written as files, its When run through the handler.
 */
import { spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { join, resolve } from 'node:path'

import lint from '@commitlint/lint'
import load from '@commitlint/load'
import { afterEach, describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { z } from 'zod'

import { GitCliRepository } from '#/release/infrastructure/git/git-cli-repository'
import { NpmRegistryFake } from '#/release/infrastructure/npm/npm-registry.fake'
import { PnpmWorkspace } from '#/release/infrastructure/pnpm/pnpm-workspace'
import {
  type ScratchProject,
  createCiWorkflowFixture,
  createMonorepoFilesFixture,
  createPackageJsonFixture,
  createReleaseWorkflowTemplatesFixture,
  createScratchProjectFixture,
} from '#/release/infrastructure/project/scratch-project.fixture'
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
  commitlintCli: '21.3.0',
}

/** This repository: the package a project installs, and the commitlint the hooks run. */
const OWN_ROOT = resolve(import.meta.dirname, '../../../..')

const NPM_CI = createCiWorkflowFixture('NPM Package CI')

/** What the git hooks write in a project that has none. */
const HOOK_FILES = ['.githooks/pre-commit', '.githooks/commit-msg', 'commitlint.config.mjs']

const stepSchema = z.looseObject({
  name: z.string().optional(),
  uses: z.string().optional(),
  run: z.string().optional(),
  env: z.record(z.string(), z.string()).optional(),
  with: z.record(z.string(), z.unknown()).optional(),
})

const releaseWorkflowSchema = z.looseObject({
  on: z.record(z.string(), z.unknown()),
  jobs: z.object({
    'release-and-publish': z.looseObject({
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
  ).execute({
    templates: createReleaseWorkflowTemplatesFixture(),
    versions: VERSIONS,
    ...input,
  })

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

/** The shared configuration installed, as `pnpm install` would: this repository, linked. */
const linkSharedConfiguration = (scratch: ScratchProject): void => {
  mkdirSync(join(scratch.root, 'node_modules/@thyi'), { recursive: true })
  symlinkSync(OWN_ROOT, join(scratch.root, 'node_modules/@thyi/release-it-config'))
}

/**
 * A stand-in for `pnpm` in a folder of its own: `pnpm exec <tool>` runs the scratch project's
 * installed tool, as pnpm does, else this repository's (commitlint, which a scratch project never
 * installs), and every call is logged to `calls.log` beside it.
 */
const createStandInPnpm = (scratch: ScratchProject): { bin: string; log: string } => {
  const bin = join(scratch.root, '.stand-in-bin')
  mkdirSync(bin, { recursive: true })
  const log = join(bin, 'calls.log')
  const standIn = [
    '#!/bin/sh',
    `echo "$*" >> "${log}"`,
    `if [ "$1" = exec ] && [ -x "${scratch.root}/node_modules/.bin/$2" ]; then`,
    '  tool=$2; shift 2',
    `  exec "${scratch.root}/node_modules/.bin/$tool" "$@"`,
    'fi',
    `if [ "$1" = exec ] && [ -x "${OWN_ROOT}/node_modules/.bin/$2" ]; then`,
    '  tool=$2; shift 2',
    `  exec "${OWN_ROOT}/node_modules/.bin/$tool" "$@"`,
    'fi',
    '',
  ].join('\n')
  writeFileSync(join(bin, 'pnpm'), standIn, { mode: 0o755 })

  return { bin, log }
}

const readTextIfAny = (path: string): string | undefined =>
  existsSync(path) ? readFileSync(path, 'utf8') : undefined

const runHook = (scratch: ScratchProject, hook: string, words: Array<string>) => {
  const { bin, log } = createStandInPnpm(scratch)
  const { status } = spawnSync('sh', [hook, ...words], {
    cwd: scratch.root,
    encoding: 'utf8',
    env: { ...process.env, PATH: `${bin}:${process.env['PATH'] ?? ''}` },
  })
  const calls = (readTextIfAny(log) ?? '').split('\n').filter((line) => line.length > 0)
  rmSync(bin, { recursive: true, force: true })

  return { status, calls }
}

/** The commit-msg hook as git runs it, on a message written where git writes it. */
const runCommitMsgHook = (scratch: ScratchProject, message: string): number | null => {
  writeFileSync(join(scratch.root, '.git/COMMIT_EDITMSG'), `${message}\n`)

  return runHook(scratch, '.githooks/commit-msg', ['.git/COMMIT_EDITMSG']).status
}

const runPreCommitHook = (scratch: ScratchProject) => runHook(scratch, '.githooks/pre-commit', [])

type HookLintOptions = NonNullable<Parameters<typeof lint>[2]>

/**
 * A message's verdict as the commit-msg hook's commitlint gives it, 0 or 1, in this process:
 * the project's configuration loaded once, then each message linted with its rules, parser
 * options, plugins and ignores, as @commitlint/cli 21.3.0's `lib/cli.js` passes them. A process
 * per message took 0.58 s, and seven of them once ran past Vitest's 5 s limit beside the other
 * test files (2026-12-12).
 */
const createHookLinter = async (
  scratch: ScratchProject,
): Promise<(message: string) => Promise<number>> => {
  const configuration = await load({}, { cwd: scratch.root })
  const parserOpts = configuration.parserPreset?.parserOpts
  const options: HookLintOptions = {
    plugins: configuration.plugins,
    // commitlint types a preset's parser options `unknown`; its own command line passes them to
    // lint when they are an object.
    ...(typeof parserOpts === 'object' && parserOpts !== null && { parserOpts }),
    ...(configuration.ignores !== undefined && { ignores: configuration.ignores }),
    ...(configuration.defaultIgnores === false && { defaultIgnores: false }),
  }

  return async (message) => ((await lint(message, configuration.rules, options)).valid ? 0 : 1)
}

const NPM_STEPS = [
  'Upgrade to Latest NPM CLI',
  'Verify NPM CLI for Trusted Publishing',
  'Publish',
  'Verify Provenance',
]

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
        written: [
          '.release-it.json',
          '.github/workflows/release.yml',
          'package.json',
          ...HOOK_FILES,
        ],
        keptChecks: [],
        gitHooks: { _tag: 'Written', written: HOOK_FILES, removed: [] },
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
      expect(job.if).toBe("github.event.workflow_run.conclusion == 'success'")
      expect(job.permissions).toEqual({ contents: 'write', 'id-token': 'write' })
      expect(stepNames).toEqual(expect.arrayContaining(['Build Package', ...NPM_STEPS]))
      expect(readJson(scratch, 'package.json')).toEqual({
        name: '@acme/tool',
        version: '1.2.0',
        packageManager: 'pnpm@12.11.2',
        scripts: {
          build: 'tsc',
          prepare: 'git config core.hooksPath .githooks',
          release: 'release-it',
          'release:dry': 'release-it --dry-run',
          'release:first-publish': 'release-it-config publish',
        },
        devDependencies: {
          '@commitlint/cli': '21.3.0',
          '@release-it/conventional-changelog': '12.0.2',
          '@thyi/release-it-config': '0.1.0',
          'release-it': '21.1.3',
        },
      })
      expect(
        Object.keys(z.record(z.string(), z.unknown()).parse(readJson(scratch, 'package.json'))),
      ).toEqual(['name', 'version', 'packageManager', 'scripts', 'devDependencies'])
    })

    it("writes the owner's template unchanged but for the CI workflow's name and its strings' single quotes", () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture({ scripts: { build: 'tsc' } }),
        '.github/workflows/validate.yml': createCiWorkflowFixture('validate'),
      })

      setUp(scratch, { target: 'npm' })

      expect(scratch.project.readText('.github/workflows/release.yml')).toBe(
        createReleaseWorkflowTemplatesFixture()
          .standard.replace('["NPM Package CI"]', "['validate']")
          .replace(
            'registry-url: "https://registry.npmjs.org"',
            "registry-url: 'https://registry.npmjs.org'",
          ),
      )
    })
  })

  describe('Scenario: A project with no CI workflow', () => {
    it('refuses, saying a CI workflow is required to add release-it', () => {
      const scratch = createScratchProjectFixture({
        'package.json': createPackageJsonFixture({ scripts: { build: 'tsc' } }),
      })
      scratches.push(scratch)

      expect(setUp(scratch)).toMatchObject({
        _tag: 'Refused',
        error: {
          _tag: 'NoCiWorkflowError',
          message: expect.stringMatching(
            /^a CI workflow is required to add release-it to a project/,
          ),
        },
      })
      expect(scratch.project.readText('.release-it.json')).toBeUndefined()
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
      const scratch = createScratch({
        'package.json': createPackageJsonFixture({ private: true }),
      })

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
    it('keeps publishing to npm when run again with no --target', () => {
      const scratch = createScratch({ 'package.json': createPackageJsonFixture() })
      setUp(scratch, { target: 'npm' })

      expect(setUp(scratch)).toMatchObject({ _tag: 'SetUp', target: 'npm', written: [] })
    })
  })

  describe('Scenario: A project set up for npm before, set up again for the GitHub release', () => {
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
        scripts: { 'release:first-publish': 'release-it-config publish' },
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
        },
        written: [
          '.release-it.json',
          '.github/workflows/release.yml',
          'package.json',
          ...HOOK_FILES,
        ],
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
        'signIn',
        'trust @acme/tool acme/tool release.yml',
        'listVersions @acme/tool',
      ])
    })
  })

  describe('Scenario: An npm package already published from its release workflow', () => {
    it('does nothing on npm when run again', () => {
      const scratch = createReleasedPackage()
      setUp(scratch, { target: 'npm' })
      const npmRegistry = new NpmRegistryFake()
      npmRegistry.isPublishedToReturn = true

      const answer = setUp(scratch, { interactive: true }, npmRegistry)

      expect(answer).toMatchObject({ npm: { _tag: 'AlreadyOptedIn' } })
      expect(npmRegistry.calls).toEqual(['isPublished @acme/tool'])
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
        written: [
          '.release-it.json',
          '.github/workflows/release.yml',
          'package.json',
          ...HOOK_FILES,
        ],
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
        written: [
          '.release-it.json',
          '.github/workflows/release.yml',
          'package.json',
          ...HOOK_FILES,
        ],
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

  describe('Scenario: A project with no git hooks', () => {
    it("writes git's pre-commit and commit-msg hooks, the commitlint configuration, prepare and commitlint", () => {
      const scratch = createScratch({ 'package.json': createPackageJsonFixture() })

      const answer = setUp(scratch)

      expect(answer).toMatchObject({
        gitHooks: {
          _tag: 'Written',
          written: ['.githooks/pre-commit', '.githooks/commit-msg', 'commitlint.config.mjs'],
        },
      })
      expect(scratch.project.readText('.githooks/pre-commit')).toContain(
        'if [ -x node_modules/.bin/lint-staged ]; then pnpm exec lint-staged; fi\n',
      )
      expect(scratch.project.readText('.githooks/commit-msg')).toContain(
        'pnpm exec commitlint --edit "$1"\n',
      )
      expect(scratch.project.readText('commitlint.config.mjs')).toBe(
        "export default { extends: ['./node_modules/@thyi/release-it-config/commitlint.config.js'] }\n",
      )
      expect(
        ['.githooks/pre-commit', '.githooks/commit-msg'].map(
          (path) => statSync(join(scratch.root, path)).mode & 0o111,
        ),
      ).not.toContain(0)
      expect(readJson(scratch, 'package.json')).toMatchObject({
        scripts: { prepare: 'git config core.hooksPath .githooks' },
        devDependencies: { '@commitlint/cli': VERSIONS.commitlintCli },
      })
      expect(readJson(scratch, 'package.json')).not.toHaveProperty(['devDependencies', 'husky'])
    })
  })

  describe('Scenario: The commit messages the hooks accept', () => {
    it('lets a conventional commit through and refuses the others, as the shared configuration says', async () => {
      const scratch = createScratch({ 'package.json': createPackageJsonFixture() })
      scratch.tag('v1.2.0')
      setUp(scratch)
      linkSharedConfiguration(scratch)

      // The hook is commitlint on the message: one commit each way shows it.
      const hookVerdicts = ['feat: add a release target', 'update stuff'].map((message) =>
        runCommitMsgHook(scratch, message),
      )
      const lintMessage = await createHookLinter(scratch)
      const verdicts = await Promise.all(
        [
          'feat: add a release target',
          'chore(release): release v1.0.10',
          'update stuff',
          'Fix: something',
          'feat: Add a release target',
          'feat: this header is longer than fifty characters in all',
          'docs: x\nbody without a blank line',
        ].map(lintMessage),
      )

      expect({ hookVerdicts, verdicts }).toEqual({
        hookVerdicts: [0, 1],
        verdicts: [0, 0, 1, 1, 1, 1, 1],
      })
    })
  })

  describe('Scenario: The pre-commit hook with and without lint-staged', () => {
    it('runs lint-staged when the project installs it, whatever holds its configuration, and nothing otherwise', () => {
      const scratch = createScratch({ 'package.json': createPackageJsonFixture() })
      setUp(scratch)
      const without = runPreCommitHook(scratch)
      // Installed as `pnpm install` installs it; its configuration in package.json, as edec's.
      mkdirSync(join(scratch.root, 'node_modules/.bin'), { recursive: true })
      writeFileSync(join(scratch.root, 'node_modules/.bin/lint-staged'), '#!/bin/sh\n', {
        mode: 0o755,
      })

      expect([without, runPreCommitHook(scratch)]).toEqual([
        { status: 0, calls: [] },
        { status: 0, calls: ['exec lint-staged'] },
      ])
    })
  })

  describe('Scenario: A project with a prepare script and no git hooks', () => {
    it('points git at the hooks folder after what its prepare already does', () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture({ scripts: { prepare: 'tsc' } }),
      })

      setUp(scratch)

      expect(readJson(scratch, 'package.json')).toMatchObject({
        scripts: { prepare: 'tsc && git config core.hooksPath .githooks' },
      })
    })
  })

  describe('Scenario: A project on husky', () => {
    it("moves its hooks into git's hooks folder as written, removes husky and points git there", () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture({
          scripts: { prepare: 'husky' },
          devDependencies: { husky: '9.1.7' },
        }),
        '.husky/pre-commit': 'pnpm verify\n',
        '.husky/_/h': '#!/usr/bin/env sh\n',
      })
      scratch.setHooksPath('.husky/_')

      const answer = setUp(scratch)

      expect(answer).toMatchObject({
        gitHooks: {
          _tag: 'Written',
          written: ['.githooks/pre-commit', '.githooks/commit-msg', 'commitlint.config.mjs'],
          removed: ['.husky'],
        },
      })
      expect(scratch.project.readText('.githooks/pre-commit')).toBe('pnpm verify\n')
      expect(existsSync(join(scratch.root, '.husky'))).toBe(false)
      expect(readJson(scratch, 'package.json')).toMatchObject({
        scripts: { prepare: 'git config core.hooksPath .githooks' },
      })
      expect(readJson(scratch, 'package.json')).not.toHaveProperty(['devDependencies', 'husky'])
    })
  })

  describe("Scenario: A project with its own hooks in git's hooks folder", () => {
    it('keeps its pre-commit hook and adds what it lacks', () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture(),
        '.githooks/pre-commit': 'pnpm check\n',
      })
      scratch.setHooksPath('.githooks')

      expect(setUp(scratch)).toMatchObject({
        gitHooks: {
          _tag: 'Written',
          written: ['.githooks/commit-msg', 'commitlint.config.mjs'],
          removed: [],
        },
      })
      expect(scratch.project.readText('.githooks/pre-commit')).toBe('pnpm check\n')
    })
  })

  describe('Scenario: A project with its own commitlint configuration', () => {
    it('keeps it, and writes the hooks', () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture(),
        '.commitlintrc.json': '{ "extends": ["@commitlint/config-conventional"] }\n',
      })

      const answer = setUp(scratch)

      expect(answer).toMatchObject({
        gitHooks: { _tag: 'Written', written: ['.githooks/pre-commit', '.githooks/commit-msg'] },
      })
      expect(scratch.project.readText('commitlint.config.mjs')).toBeUndefined()
    })
  })

  describe('Scenario: A project with another hook manager', () => {
    it('keeps it, and writes no hook', () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture(),
        'lefthook.yml': 'pre-commit:\n  commands: {}\n',
      })

      const answer = setUp(scratch)

      expect(answer).toMatchObject({ gitHooks: { _tag: 'Kept', place: 'lefthook.yml' } })
      expect(scratch.project.readText('.githooks/pre-commit')).toBeUndefined()
      expect(scratch.project.readText('commitlint.config.mjs')).toBeUndefined()
      expect(readJson(scratch, 'package.json')).not.toHaveProperty('scripts.prepare')
    })
  })

  describe('Scenario: A project whose git points at its own hooks', () => {
    it('keeps them, and writes none', () => {
      const scratch = createScratch({ 'package.json': createPackageJsonFixture() })
      scratch.setOrigin('https://github.com/acme/tool.git')
      scratch.setHooksPath('tools/hooks')

      expect(setUp(scratch)).toMatchObject({
        gitHooks: { _tag: 'Kept', place: "git's core.hooksPath (tools/hooks)" },
      })
      expect(scratch.project.readText('.githooks/pre-commit')).toBeUndefined()
    })
  })

  describe('Scenario: The owner opts out of git hooks', () => {
    it('writes none, records the choice, keeps it on a later run, and lets --git-hooks opt in again', () => {
      const scratch = createScratch({ 'package.json': createPackageJsonFixture() })

      const optedOut = setUp(scratch, { gitHooks: false })
      const later = setUp(scratch)
      const packageJsonAfterLater = readJson(scratch, 'package.json')
      const optedIn = setUp(scratch, { gitHooks: true })

      expect([optedOut, later, optedIn]).toMatchObject([
        { gitHooks: { _tag: 'OptedOut' } },
        { gitHooks: { _tag: 'OptedOut' } },
        { gitHooks: { _tag: 'Written' } },
      ])
      expect(packageJsonAfterLater).toMatchObject({ 'release-it-config': { gitHooks: false } })
      expect(packageJsonAfterLater).not.toHaveProperty(['devDependencies', '@commitlint/cli'])
      expect(packageJsonAfterLater).not.toHaveProperty('scripts.prepare')
      expect(readJson(scratch, 'package.json')).not.toHaveProperty('release-it-config')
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
        error: { _tag: 'OtherPackageManagerError', message: expect.stringContaining('yarn@4.5.0') },
      })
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
      const { job } = readWorkflow(scratch)
      expect(job.steps.find((step) => step.name === 'Publish')?.run).toBe(
        'pnpm -r publish --access public',
      )
      expect(job.steps.find((step) => step.name === 'Verify Provenance')?.run).toMatch(
        /^pnpm -r exec node -e /,
      )
      expect(readJson(scratch, 'package.json')).toMatchObject({
        scripts: { 'release:first-publish': 'release-it-config publish' },
      })
    })
  })

  describe('Scenario: A monorepo set up for npm before', () => {
    it('keeps publishing its packages when run again with no --target', () => {
      const scratch = createScratch(createMonorepoFilesFixture())
      setUp(scratch, { target: 'npm' })

      expect(setUp(scratch)).toMatchObject({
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
        npm: {
          _tag: 'Trusted',
          packages: ['@acme/core', '@acme/hours'],
          published: '1.2.0',
        },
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

  describe('Scenario: A project that uses oxfmt', () => {
    it('writes the Oxc template with its oxfmt check and without its oxlint step', () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture({ devDependencies: { oxfmt: '0.64.0' } }),
      })

      setUp(scratch)

      const { stepNames } = readWorkflow(scratch)
      expect(stepNames).toContain('Check formatting (oxfmt)')
      expect(stepNames).not.toContain('Lint and typecheck (oxlint, replaces `tsc --noEmit`)')
    })
  })

  describe('Scenario: A package that asks for Oxc as a peer', () => {
    it('writes the Oxc template with its oxfmt check and its oxlint step', () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture({
          peerDependencies: { oxfmt: '^0.64.0', oxlint: '^1.79.0' },
        }),
      })

      setUp(scratch)

      const { stepNames } = readWorkflow(scratch)
      expect(stepNames).toContain('Check formatting (oxfmt)')
      expect(stepNames).toContain('Lint and typecheck (oxlint, replaces `tsc --noEmit`)')
    })
  })

  describe('Scenario: A project with no build script', () => {
    it('writes no Build Package step', () => {
      const scratch = createScratch({ 'package.json': createPackageJsonFixture() })

      setUp(scratch)

      expect(readWorkflow(scratch).stepNames).not.toContain('Build Package')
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
    /** oxfmt.config.ts as oxc-config setup writes it, then formats it, around its ignorePatterns. */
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
    const PRESET_OPTIONS = {
      printWidth: 100,
      semi: false,
      singleQuote: true,
      trailingComma: 'all',
    }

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
        {
          cwd: scratch.root,
          encoding: 'utf8',
        },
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
          message: expect.stringMatching(/^\.release-it\.yaml /),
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
          message: expect.stringContaining('https://npm.example.com'),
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
          message: expect.stringContaining('(lint, test)'),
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
          message: expect.stringContaining('NPM Package CI'),
        },
      })
    })
  })
})
