/**
 * The command line as a project runs it, in a scratch project: the exit code it answers with, as
 * `COMMAND_LINE.exitCodes` promises, what it prints and where, and the versions it writes, which
 * are this package's own.
 */
import { spawnSync } from 'node:child_process'
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join, resolve } from 'node:path'

import { COMPILED_OUTPUT } from '@thyi/test-config'
import { afterEach, describe, expect, it } from 'vitest'
import { z } from 'zod'

import { COMMAND_LINE } from '#/release/contracts/command-line'
import { RELEASE_TARGET_NAMES } from '#/release/contracts/release-targets'
import { stripRepositoryVariables } from '#/release/infrastructure/git/strip-repository-variables'
import {
  type ScratchProject,
  createCheckedMonorepoFilesFixture,
  createCiWorkflowFixture,
  createPackageJsonFixture,
  createScratchProjectFixture,
  createVulnerabilityFixTemplateFixture,
} from '#/release/infrastructure/project/scratch-project.fixture'
import { CI_WORKFLOW_MARKER } from '#/release/shared/ci-workflow'

const ON_COMPILED_OUTPUT = process.env[COMPILED_OUTPUT.variable] !== undefined

/** What Node runs: the command line's source, or, on the compiled output, the file the build wrote. */
const CLI = ON_COMPILED_OUTPUT
  ? [resolve(import.meta.dirname, '../dist/cli.js')]
  : ['--conditions=@repo/source', resolve(import.meta.dirname, 'cli.ts')]

const SLICE = 'release-it-config/release/set-up-project'

/** This package's root, where `pnpm build` and `pnpm pack` run. */
const OWN_ROOT = resolve(import.meta.dirname, '..')

/** The Node version the command writes into a project without `.nvmrc`: this package's own. */
const OWN_NODE_VERSION = readFileSync(resolve(import.meta.dirname, '../.nvmrc'), 'utf8').trim()

const OWN_PACKAGE = z
  .object({
    version: z.string(),
    packageManager: z.string(),
    devDependencies: z.object({
      'release-it': z.string(),
      '@release-it/conventional-changelog': z.string(),
    }),
  })
  .parse(JSON.parse(readFileSync(resolve(import.meta.dirname, '../package.json'), 'utf8')))

const scratches: Array<ScratchProject> = []

afterEach(() => {
  for (const scratch of scratches.splice(0)) scratch.remove()
})

const createScratch = (files: Record<string, string>): ScratchProject => {
  const scratch = createScratchProjectFixture(files)
  scratches.push(scratch)

  return scratch
}

const run = (scratch: ScratchProject, words: Array<string>) => {
  const { status, stdout, stderr } = spawnSync(process.execPath, [...CLI, ...words], {
    cwd: scratch.root,
    encoding: 'utf8',
  })

  return { status, stdout, stderr }
}

const toOutput = (lines: Array<string>): string => lines.map((line) => `${line}\n`).join('')

const byHand = (target: keyof typeof COMMAND_LINE.byHandForTarget): Array<string> => [
  'What to do by hand:',
  `- ${COMMAND_LINE.byHand.install}`,
  `- ${COMMAND_LINE.byHandForTarget[target]}`,
  `- ${COMMAND_LINE.byHand.commit}`,
]

const SETUP_USAGE = `release-it-config project setup [--target <${RELEASE_TARGET_NAMES.join('|')}>] [--after <workflow>] [--private] [--ci-only] [--allow-destructive <path>]... [--text]`

const PUBLISH_USAGE = 'release-it-config package publish [--text]'

const EVERY_USAGE = `${SETUP_USAGE}, or release-it-config skill stamp <version> [--text], or release-it-config vulnerability fix [--text], or ${PUBLISH_USAGE}`

describe('the command line', () => {
  it('exits with 0 when it sets the project up for the target named, printing what it wrote, then the steps by hand', () => {
    const scratch = createScratch({
      'package.json': createPackageJsonFixture(),
      '.github/workflows/main.yml': createCiWorkflowFixture('NPM Package CI'),
    })

    expect(run(scratch, ['project', 'setup', '--target', 'npm', '--text'])).toEqual({
      status: 0,
      stdout: toOutput([
        'release target: npm',
        'the release runs after the CI workflow "NPM Package CI" passes on main',
        'wrote .release-it.json',
        'wrote .github/workflows/release.yml',
        'wrote package.json',
        'wrote .nvmrc',
        `${COMMAND_LINE.nodeVersionWritten}: ${OWN_NODE_VERSION}`,
        `npm: ${COMMAND_LINE.npmOutcomes.NotInTerminal}`,
        ...byHand('npm'),
      ]),
      stderr: '',
    })
  })

  it("writes this package's own version and the release-it it releases itself with", () => {
    const scratch = createScratch({
      'package.json': createPackageJsonFixture(),
      '.github/workflows/main.yml': createCiWorkflowFixture('NPM Package CI'),
    })

    run(scratch, ['project', 'setup'])

    expect(JSON.parse(scratch.project.readText('package.json') ?? 'null')).toMatchObject({
      devDependencies: {
        '@release-it/conventional-changelog':
          OWN_PACKAGE.devDependencies['@release-it/conventional-changelog'],
        '@thyi/release-it-config': OWN_PACKAGE.version,
        'release-it': OWN_PACKAGE.devDependencies['release-it'],
      },
    })
  })

  it("exits with 0 in a project already set up, saying it wrote nothing, and keeps the project's check", () => {
    const scratch = createScratch({
      'package.json': createPackageJsonFixture({ private: true }),
      '.release-it.json': `${JSON.stringify({ hooks: { 'before:init': ['pnpm validate'] } })}\n`,
      '.github/workflows/main.yml': createCiWorkflowFixture('NPM Package CI'),
    })
    run(scratch, ['project', 'setup'])

    expect(run(scratch, ['project', 'setup', '--text'])).toEqual({
      status: 0,
      stdout: toOutput([
        'release target: github-release',
        'the release runs after the CI workflow "NPM Package CI" passes on main',
        'wrote nothing: the project is already set up',
        "kept the project's check before a release: pnpm validate",
        ...byHand('github-release'),
      ]),
      stderr: '',
    })
  })

  it('answers in one line of JSON what it wrote, what was done on npm, and the steps by hand', () => {
    const scratch = createScratch({
      'package.json': createPackageJsonFixture(),
      '.github/workflows/main.yml': createCiWorkflowFixture('NPM Package CI'),
    })

    const { status, stdout, stderr } = run(scratch, ['project', 'setup', '--target', 'npm'])

    expect({ status, stderr, answer: JSON.parse(stdout) }).toEqual({
      status: 0,
      stderr: '',
      answer: {
        target: 'npm',
        chainedAfter: 'NPM Package CI',
        written: ['.release-it.json', '.github/workflows/release.yml', 'package.json', '.nvmrc'],
        keptChecks: [],
        monorepoPackages: [],
        nodeVersion: OWN_NODE_VERSION,
        npm: { outcome: 'NotInTerminal', message: COMMAND_LINE.npmOutcomes.NotInTerminal },
        byHand: [
          COMMAND_LINE.byHand.install,
          COMMAND_LINE.byHandForTarget.npm,
          COMMAND_LINE.byHand.commit,
        ],
      },
    })
  })

  it('says package.json is still public WHEN a package stops publishing, its fix the same setup with --private, which makes it private', () => {
    const scratch = createScratch({
      'package.json': createPackageJsonFixture({ private: true }),
      '.github/workflows/lint.yml': createCiWorkflowFixture('Lint'),
      '.github/workflows/main.yml': createCiWorkflowFixture('NPM Package CI'),
    })
    const after = ['--after', 'NPM Package CI']
    const fix =
      'ask the user whether to make it private; on their yes, run release-it-config project setup --target github-release --after "NPM Package CI" --private'
    const readPrivate = (words: Array<string>): unknown =>
      z
        .looseObject({ private: z.unknown() })
        .parse(JSON.parse(run(scratch, ['project', 'setup', ...words, ...after]).stdout)).private

    expect([
      readPrivate(['--target', 'npm']),
      readPrivate(['--target', 'github-release']),
      readPrivate(['--target', 'github-release', '--private']),
    ]).toEqual([
      { outcome: 'Removed', message: COMMAND_LINE.privateOutcomes.Removed },
      { outcome: 'StillPublic', message: COMMAND_LINE.privateOutcomes.StillPublic, fix },
      { outcome: 'Set', message: COMMAND_LINE.privateOutcomes.Set },
    ])
  })

  it('prints the private line, with its fix, WHEN a package that stops publishing is set up with --text', () => {
    const scratch = createScratch({
      'package.json': createPackageJsonFixture(),
      '.github/workflows/main.yml': createCiWorkflowFixture('NPM Package CI'),
    })
    run(scratch, ['project', 'setup', '--target', 'npm'])

    expect(
      run(scratch, ['project', 'setup', '--target', 'github-release', '--text']).stdout.split('\n'),
    ).toContain(
      `private: ${COMMAND_LINE.privateOutcomes.StillPublic}. Fix: ask the user whether to make it private; on their yes, run release-it-config project setup --target github-release --private.`,
    )
  })

  it('exits with 1 when the setup is refused, answering the fault with its fix', () => {
    const scratch = createScratch({})
    const problem = 'the folder has no package.json, which release-it releases from'
    const fix = 'run the setup at the root of a Node project'

    expect([
      run(scratch, ['project', 'setup']),
      run(scratch, ['project', 'setup', '--text']),
    ]).toEqual([
      {
        status: 1,
        stdout: `${JSON.stringify({ error: { code: 'no-package-json', problem, fix } })}\n`,
        stderr: '',
      },
      { status: 1, stdout: `no-package-json: ${problem}. Fix: ${fix}.\n`, stderr: '' },
    ])
  })

  it('names every target the setup accepts in its usage', () => {
    const { stdout } = run(createScratch({}), [])

    expect(stdout).toContain(`--target <${RELEASE_TARGET_NAMES.join('|')}>`)
  })

  it.each([
    ['no command', [], 'no command was given', EVERY_USAGE],
    ['an unknown command', ['deploy'], 'deploy is no command', EVERY_USAGE],
    [
      'an unknown option',
      ['project', 'setup', '--force'],
      'project setup does not take --force',
      SETUP_USAGE,
    ],
    [
      'an extra word of project setup',
      ['project', 'setup', 'extra'],
      'project setup does not take extra',
      SETUP_USAGE,
    ],
    [
      'an unknown target',
      ['project', 'setup', '--target', 'pypi'],
      `pypi is no value of --target, which takes ${RELEASE_TARGET_NAMES.slice(0, -1).join(', ')} or ${RELEASE_TARGET_NAMES.at(-1)}`,
      SETUP_USAGE,
    ],
    [
      'a target with no value',
      ['project', 'setup', '--target'],
      '--target has no value',
      SETUP_USAGE,
    ],
    [
      'an option package publish does not take',
      ['package', 'publish', '--target', 'npm'],
      'package publish does not take --target',
      PUBLISH_USAGE,
    ],
    [
      'an extra word of package publish',
      ['package', 'publish', 'extra'],
      'package publish does not take extra',
      PUBLISH_USAGE,
    ],
  ])(
    'exits with 2 on %s, answering what is wrong and the usage it needs',
    (_case, words, problem, usage) => {
      const scratch = createScratch({ 'package.json': createPackageJsonFixture() })

      expect(run(scratch, words)).toEqual({
        status: 2,
        stdout: `${JSON.stringify({ error: { code: 'usage', problem, fix: `run ${usage}` } })}\n`,
        stderr: '',
      })
    },
  )

  it('package publish asks nothing of npm outside a terminal, and refuses where there is no package.json', () => {
    const scratch = createScratch({ 'package.json': createPackageJsonFixture() })
    const empty = createScratch({})

    expect([
      run(scratch, ['package', 'publish', '--text']),
      run(empty, ['package', 'publish', '--text']),
    ]).toEqual([
      { status: 0, stdout: `npm: ${COMMAND_LINE.npmOutcomes.NotInTerminal}\n`, stderr: '' },
      {
        status: 1,
        stdout:
          'no-package-json: the folder has no package.json. Fix: run the command at the root of the package to publish.\n',
        stderr: '',
      },
    ])
  })

  it('skill stamp prints each skill it stamped, says when there is none, and exits with 1 on a refusal', () => {
    const skill = createScratch({ 'skills/tool/SKILL.md': '---\nname: tool\n---\n' })
    const refused = createScratch({ 'skills/tool/SKILL.md': '# Tool\n' })

    expect([
      run(skill, ['skill', 'stamp', '1.3.0', '--text']),
      run(createScratch({}), ['skill', 'stamp', '1.3.0', '--text']),
      run(refused, ['skill', 'stamp', '1.3.0', '--text']),
    ]).toEqual([
      { status: 0, stdout: 'stamped skills/tool/SKILL.md with 1.3.0\n', stderr: '' },
      { status: 0, stdout: 'stamped nothing: every skill is at 1.3.0\n', stderr: '' },
      {
        status: 1,
        stdout: expect.stringMatching(
          /^front-matter-missing: skills\/tool\/SKILL\.md has no front matter/,
        ),
        stderr: '',
      },
    ])
  })

  it.each([
    ['NonePassed', 'failure', 1, 'failed: qs\n'],
    ['Landed', 'success', 0, 'fixed: qs\n'],
  ] as const)(
    'vulnerability fix prints %s when the CI run ends in %s, and exits with %i',
    (outcome, conclusion, status, line) => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture(),
        'pnpm-lock.yaml': "lockfileVersion: '9.0'\n",
        'pnpm-workspace.yaml': 'minimumReleaseAge: 4320\n',
        // What `pnpm audit` and `gh` answer, one vulnerable package and one CI run over
        'bin/pnpm': `#!/bin/sh
case "$*" in
  *--fix*) printf 'overrides:\\n  qs@<6.16.1: ^6.16.1\\n' >> pnpm-workspace.yaml ;;
  *) echo '{ "advisories": {} }' ;;
esac
`,
        'bin/gh': `#!/bin/sh
[ "$1" = run ] && echo '[{ "status": "completed", "conclusion": "${conclusion}" }]'
exit 0
`,
      })
      chmodSync(join(scratch.root, 'bin/pnpm'), 0o755)
      chmodSync(join(scratch.root, 'bin/gh'), 0o755)
      scratch.tag('v1.2.0')
      const origin = createScratch({})
      const environment = {
        ...stripRepositoryVariables(process.env),
        PATH: [join(scratch.root, 'bin'), process.env['PATH']].join(delimiter),
        GIT_AUTHOR_NAME: 'scratch',
        GIT_AUTHOR_EMAIL: 'scratch@example.invalid',
        GIT_COMMITTER_NAME: 'scratch',
        GIT_COMMITTER_EMAIL: 'scratch@example.invalid',
      }
      const options = { cwd: scratch.root, encoding: 'utf8', env: environment } as const
      spawnSync('git', ['init', '--quiet', '--bare', origin.root], options)
      scratch.setOrigin(origin.root)
      // In the repository, never in the environment: the command drops git's variables, and its
      // commit would then wait for the owner's signing key
      spawnSync('git', ['config', 'commit.gpgsign', 'false'], options)
      spawnSync('git', ['push', '--quiet', 'origin', 'main'], options)

      const fix = spawnSync(process.execPath, [...CLI, 'vulnerability', 'fix', '--text'], options)

      expect({ status: fix.status, stdout: fix.stdout }, fix.stderr).toEqual({
        status,
        stdout: `${COMMAND_LINE.vulnerabilityOutcomes[outcome]}\n${line}`,
      })
    },
  )

  it('takes --target and --after', () => {
    const scratch = createScratch({
      'package.json': createPackageJsonFixture(),
      '.github/workflows/lint.yml': createCiWorkflowFixture('lint'),
      '.github/workflows/test.yml': createCiWorkflowFixture('test'),
    })

    expect(
      run(scratch, ['project', 'setup', '--target', 'npm', '--after', 'test', '--text']),
    ).toMatchObject({
      status: 0,
      stdout: expect.stringMatching(
        /^release target: npm\nthe release runs after the CI workflow "test" passes on main\n/,
      ),
    })
  })
})

/** A monorepo released nowhere, with the test-config this repository installs, removed with its block. */
const createCheckedMonorepo = (files: Record<string, string> = {}): ScratchProject & Disposable =>
  createCheckedProject({ ...createCheckedMonorepoFilesFixture(), ...files })

/** A project of the files given, with the test-config this repository installs. */
function createCheckedProject(files: Record<string, string>): ScratchProject & Disposable {
  const scratch = createScratchProjectFixture(files)
  const installed = join(scratch.root, 'node_modules/@thyi')
  mkdirSync(installed, { recursive: true })
  symlinkSync(
    realpathSync(join(OWN_ROOT, 'node_modules/@thyi/test-config')),
    join(installed, 'test-config'),
  )

  return { ...scratch, [Symbol.dispose]: scratch.remove }
}

/** The files of a project a setup may write, change or remove, each with its text. */
const readSetUpFiles = ({ project }: ScratchProject): Record<string, string | undefined> =>
  Object.fromEntries(
    [
      'package.json',
      '.nvmrc',
      '.release-it.json',
      ...project.listFiles('.github/workflows').map((name) => `.github/workflows/${name}`),
    ].map((path) => [path, project.readText(path)]),
  )

const CHECK_WORKFLOW = '.github/workflows/check.yml'

const FIX_WORKFLOW = '.github/workflows/vulnerability-fix.yml'

const MAIN_WORKFLOW = '.github/workflows/main.yml'

const RELEASE_WORKFLOW = '.github/workflows/release.yml'

const LINT_WORKFLOW = '.github/workflows/lint.yml'

const TEST_WORKFLOW = '.github/workflows/test.yml'

/** Two CI workflows of the project's own. */
const createTwoCiWorkflows = (): Record<string, string> => ({
  [LINT_WORKFLOW]: createCiWorkflowFixture('lint'),
  [TEST_WORKFLOW]: createCiWorkflowFixture('test'),
})

/** A workflow the project wrote, which runs on a schedule alone. */
const OWN_FIX_WORKFLOW =
  'name: Audit\non:\n  schedule:\n    - cron: "0 3 * * *"\njobs:\n  audit:\n    runs-on: ubuntu-latest\n    steps:\n      - run: pnpm audit --fix\n'

/** What `--ci-only` answers beside an option about a release. */
const createConflictAnswer = (option: string) => ({
  error: {
    code: 'usage',
    problem: `--ci-only sets up a CI with no release, and ${option} is about a release: one run takes one of them`,
    fix: `run release-it-config project setup --ci-only, or leave --ci-only out to release the project`,
  },
})

/** package.json's text with this package among its development dependencies, and nothing else changed. */
const installThisPackage = (packageJson: string | undefined): string =>
  (packageJson ?? '').replace(
    '"devDependencies": {\n',
    `"devDependencies": {\n    "@thyi/release-it-config": "${OWN_PACKAGE.version}",\n`,
  )

/** What a run that is refused answers, and the project after it, its files as they were. */
const createRefusal = (
  error: { code: string } & Record<string, unknown>,
  files: Record<string, string | undefined>,
) => ({ status: 1, answer: { error: { fix: expect.any(String), ...error } }, files })

/** Runs `project setup --ci-only` with the words given: its status, its answer and the project after it. */
const setUpCiAlone = (scratch: ScratchProject, words: ReadonlyArray<string> = []) => {
  const { status, stdout } = run(scratch, ['project', 'setup', '--ci-only', ...words])

  const answer: unknown = JSON.parse(stdout)

  return { status, answer, files: readSetUpFiles(scratch) }
}

/** The root's package.json of the checked monorepo, one text of it replaced. */
const createCheckedPackageJson = (text: string, by: string): { 'package.json': string } => ({
  'package.json': (createCheckedMonorepoFilesFixture()['package.json'] ?? '').replace(text, by),
})

/** What a project's CI alone is: the workflows of the same project set up to be released, but its release's. */
const createCiAloneFiles = (
  released: ScratchProject,
  files: Record<string, string>,
): Record<string, string | undefined> => ({
  'package.json': installThisPackage(files['package.json']),
  '.nvmrc': files['.nvmrc'],
  '.release-it.json': undefined,
  '.github/workflows/main.yml': released.project.readText('.github/workflows/main.yml'),
  '.github/workflows/vulnerability-fix.yml': released.project.readText(
    '.github/workflows/vulnerability-fix.yml',
  ),
})

/** A package released nowhere, set up by oxc-config, fitness and test-config, its scripts and fields completed. */
const createCheckedPackageFiles = (
  scripts: Record<string, string>,
  fields: Record<string, unknown> = {},
): Record<string, string> => ({
  '.nvmrc': 'v26.14.0\n',
  'package.json': createPackageJsonFixture({
    scripts: {
      'format:check': 'oxfmt --check',
      'lint:check': 'oxlint',
      'ts:check': 'tsc --noEmit',
      'test:architecture': 'fitness project check',
      'test:integration': 'vitest run --config vitest.config.integration.ts',
      'test:e2e': 'vitest run --config vitest.config.e2e.ts',
      ...scripts,
    },
    ...fields,
  }),
})

/** The refusal that names the paths given, its fix the command that allows each one. */
const createReleaseRefusal = (
  paths: ReadonlyArray<string>,
  files: Record<string, string | undefined>,
) =>
  createRefusal(
    {
      code: 'destructive-action',
      paths,
      problem: expect.any(String),
      fix: [
        'release-it-config project setup --ci-only',
        ...paths.map((path) => `--allow-destructive ${path}`),
      ].join(' '),
    },
    files,
  )

const OWN_CHECK = '.release-it.json#/hooks/before:init/1'

const OWN_SCRIPT = 'package.json#/scripts/release'

/** Adds a check of the project's own to .release-it.json, after the setup's guard hook. */
const addOwnCheck = ({ project }: ScratchProject): void => {
  const text = project.readText('.release-it.json') ?? ''
  const guard = /"before:init": \[(".+?")/.exec(text)?.[1] ?? ''
  project.writeText('.release-it.json', text.replace(guard, `${guard}, "pnpm validate"`))
}

/** Sets a project up to be released, then adds a check and a release script of its own. */
const addToRelease = (scratch: ScratchProject): void => {
  run(scratch, ['project', 'setup'])
  addOwnCheck(scratch)
  scratch.project.writeText(
    'package.json',
    (scratch.project.readText('package.json') ?? '').replace(
      '"release": "release-it"',
      '"release": "pnpm check && release-it"',
    ),
  )
}

/** A workflow of the project's own, started by a tag, with one step that runs the commands given. */
const createTagWorkflow = (name: string, run: string): string =>
  `name: ${name}\non:\n  push:\n    tags: ["*"]\njobs:\n  ${name}:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - run: ${run}\n`

const OTHER_RELEASE_WORKFLOWS = [
  '.github/workflows/release.yaml',
  '.github/workflows/ship.yml',
  '.github/workflows/tag.yml',
]

/** Sets a project up to be released, renames its release workflow, and gives it two of its own. */
const releaseAtOtherPaths = (scratch: ScratchProject): void => {
  run(scratch, ['project', 'setup'])
  const release = scratch.project.readText(RELEASE_WORKFLOW) ?? ''
  expect(release).toContain('pnpm release --ci')
  scratch.project.remove(RELEASE_WORKFLOW)
  scratch.project.writeText('.github/workflows/release.yaml', release)
  scratch.project.writeText(
    '.github/workflows/ship.yml',
    createTagWorkflow('ship', 'pnpm publish --access public'),
  )
  scratch.project.writeText(
    '.github/workflows/tag.yml',
    createTagWorkflow('tag', 'gh release create "$GITHUB_REF_NAME" --generate-notes'),
  )
}

const PAGE_WORKFLOW = '.github/workflows/page.yml'

/** A workflow that runs after a release, and speaks of one everywhere but in a command it runs. */
const MENTIONING_WORKFLOW = `name: Page
# release.yml runs pnpm publish, then this one starts
on:
  workflow_run:
    workflows: ["Release and Publish"]
    types: [completed]
jobs:
  page:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Publish the page
        run: |
          # The package itself: pnpm publish, in release.yml
          pnpm page:build
      - run: pnpm release:dry
`

describe('release-it-config/release/set-up-ci-alone', () => {
  describe("Scenario: A monorepo's CI alone", () => {
    it("writes the monorepo's CI and its daily vulnerability fix, and nothing of a release", () => {
      const files = createCheckedMonorepoFilesFixture()
      using released = createCheckedProject(files)
      using scratch = createCheckedProject(files)
      run(released, ['project', 'setup'])

      run(scratch, ['project', 'setup', '--ci-only'])

      expect(readSetUpFiles(released)).toHaveProperty(['.github/workflows/release.yml'])
      expect(readSetUpFiles(scratch)).toStrictEqual(createCiAloneFiles(released, files))
    })
  })

  describe("Scenario: A monorepo's CI alone", () => {
    it('keeps a release script of its own, which is no release the setup knows', () => {
      const files = createCheckedMonorepoFilesFixture({ release: 'changeset publish' })
      using scratch = createCheckedProject(files)

      expect(setUpCiAlone(scratch)).toMatchObject({
        status: 0,
        files: { 'package.json': installThisPackage(files['package.json']) },
      })
    })
  })

  describe("Scenario: A single package's CI alone", () => {
    it("writes the package's CI and its daily vulnerability fix, and nothing of a release", () => {
      const files = {
        '.nvmrc': 'v26.14.0\n',
        'package.json': createPackageJsonFixture({
          scripts: {
            'format:check': 'oxfmt --check',
            'lint:check': 'oxlint',
            build: 'tsc',
            'ts:check': 'tsc --noEmit',
            'test:unit': 'vitest run --config vitest.config.unit.ts',
            'test:architecture': 'fitness project check',
            'test:integration': 'vitest run --config vitest.config.integration.ts',
            'test:e2e': 'vitest run --config vitest.config.e2e.ts',
          },
          devDependencies: { vitest: '5.1.2' },
        }),
      }
      using released = createCheckedProject(files)
      using scratch = createCheckedProject(files)
      run(released, ['project', 'setup'])

      run(scratch, ['project', 'setup', '--ci-only'])

      expect(readSetUpFiles(released)).toHaveProperty(['.github/workflows/release.yml'])
      expect(readSetUpFiles(scratch)).toStrictEqual(createCiAloneFiles(released, files))
    })
  })

  describe('Scenario: A project set up for its CI alone, set up again with no option', () => {
    it('refuses, writing nothing, naming --ci-only and --target <target>', () => {
      using scratch = createCheckedMonorepo()
      run(scratch, ['project', 'setup', '--ci-only'])
      const before = readSetUpFiles(scratch)

      const { status, stdout } = run(scratch, ['project', 'setup'])

      expect({ status, answer: JSON.parse(stdout), files: readSetUpFiles(scratch) }).toStrictEqual({
        status: 1,
        answer: {
          error: {
            code: 'ci-alone',
            problem: expect.any(String),
            fix: expect.stringMatching(/--ci-only.*--target <target>/u),
          },
        },
        files: before,
      })
    })
  })

  describe('Scenario: A project that is released, set up for its CI alone', () => {
    it('refuses with destructive-action, saying release.yml releases the project, and writes nothing', () => {
      using scratch = createCheckedMonorepo()
      run(scratch, ['project', 'setup'])
      const before = readSetUpFiles(scratch)

      const { status, stdout } = run(scratch, ['project', 'setup', '--ci-only'])

      expect({ status, answer: JSON.parse(stdout), files: readSetUpFiles(scratch) }).toStrictEqual({
        status: 1,
        answer: {
          error: {
            code: 'destructive-action',
            paths: [RELEASE_WORKFLOW],
            problem: `this workflow releases the project, which --ci-only stops: ${RELEASE_WORKFLOW}`,
            fix: `release-it-config project setup --ci-only --allow-destructive ${RELEASE_WORKFLOW}`,
          },
        },
        files: before,
      })
    })
  })

  describe('Scenario: A project with a CI workflow of its own, set up for its CI alone', () => {
    it('refuses with destructive-action, naming the workflow and the command that replaces it, and writes nothing', () => {
      using scratch = createCheckedMonorepo({ [CHECK_WORKFLOW]: createCiWorkflowFixture('check') })
      const before = readSetUpFiles(scratch)

      const { status, stdout } = run(scratch, ['project', 'setup', '--ci-only'])

      expect({ status, answer: JSON.parse(stdout), files: readSetUpFiles(scratch) }).toStrictEqual({
        status: 1,
        answer: {
          error: {
            code: 'destructive-action',
            paths: [CHECK_WORKFLOW],
            problem: `the project wrote its own CI workflow, which mine would replace: ${CHECK_WORKFLOW}`,
            fix: `release-it-config project setup --ci-only --allow-destructive ${CHECK_WORKFLOW}`,
          },
        },
        files: before,
      })
    })
  })

  describe("Scenario: The owner lets the setup replace the project's own CI workflow", () => {
    it('removes the workflow named and writes mine, the answer naming both', () => {
      using scratch = createCheckedMonorepo({ [CHECK_WORKFLOW]: createCiWorkflowFixture('check') })

      const { status, stdout } = run(scratch, [
        'project',
        'setup',
        '--ci-only',
        '--allow-destructive',
        CHECK_WORKFLOW,
      ])

      expect({
        status,
        answer: JSON.parse(stdout),
        workflows: scratch.project.listFiles('.github/workflows'),
        ci: scratch.project.readText('.github/workflows/main.yml')?.split('\n')[0],
      }).toStrictEqual({
        status: 0,
        answer: {
          written: [
            '.github/workflows/main.yml',
            '.github/workflows/vulnerability-fix.yml',
            'package.json',
          ],
          removed: [CHECK_WORKFLOW],
          byHand: [COMMAND_LINE.byHandForCiAlone.install, COMMAND_LINE.byHandForCiAlone.commit],
        },
        workflows: ['main.yml', 'vulnerability-fix.yml'],
        ci: CI_WORKFLOW_MARKER,
      })
    })
  })

  describe('Scenario: --ci-only with --target', () => {
    it('is a usage error naming the two options, and writes nothing', () => {
      using scratch = createCheckedMonorepo()
      const before = readSetUpFiles(scratch)

      const { status, stdout } = run(scratch, ['project', 'setup', '--ci-only', '--target', 'npm'])

      expect({ status, answer: JSON.parse(stdout), files: readSetUpFiles(scratch) }).toStrictEqual({
        status: 2,
        answer: createConflictAnswer('--target'),
        files: before,
      })
    })
  })

  describe('Scenario: --ci-only with --private', () => {
    it('is a usage error naming the two options, and writes nothing', () => {
      using scratch = createCheckedMonorepo()
      const before = readSetUpFiles(scratch)

      const { status, stdout } = run(scratch, ['project', 'setup', '--ci-only', '--private'])

      expect({ status, answer: JSON.parse(stdout), files: readSetUpFiles(scratch) }).toStrictEqual({
        status: 2,
        answer: createConflictAnswer('--private'),
        files: before,
      })
    })
  })

  describe('Scenario: --ci-only with --after', () => {
    it('is a usage error naming the two options, and writes nothing', () => {
      using scratch = createCheckedMonorepo()
      const before = readSetUpFiles(scratch)

      const { status, stdout } = run(scratch, ['project', 'setup', '--ci-only', '--after', 'CI'])

      expect({ status, answer: JSON.parse(stdout), files: readSetUpFiles(scratch) }).toStrictEqual({
        status: 2,
        answer: createConflictAnswer('--after'),
        files: before,
      })
    })
  })

  describe('Scenario: A project already set up for its CI alone', () => {
    it('writes nothing, and exits with 0', () => {
      using scratch = createCheckedMonorepo()
      run(scratch, ['project', 'setup', '--ci-only'])
      const before = readSetUpFiles(scratch)

      const { status, stdout } = run(scratch, ['project', 'setup', '--ci-only'])

      expect({ status, answer: JSON.parse(stdout), files: readSetUpFiles(scratch) }).toStrictEqual({
        status: 0,
        answer: { written: [], removed: [] },
        files: before,
      })
    })
  })

  describe('Scenario: --allow-destructive with no --ci-only', () => {
    it('is a usage error saying that --allow-destructive goes with --ci-only, and writes nothing', () => {
      using scratch = createCheckedMonorepo({ [CHECK_WORKFLOW]: createCiWorkflowFixture('check') })
      const before = readSetUpFiles(scratch)

      const { status, stdout } = run(scratch, [
        'project',
        'setup',
        '--allow-destructive',
        CHECK_WORKFLOW,
      ])

      expect({ status, answer: JSON.parse(stdout), files: readSetUpFiles(scratch) }).toStrictEqual({
        status: 2,
        answer: {
          error: {
            code: 'usage',
            problem: expect.stringContaining('--allow-destructive goes with --ci-only'),
            fix: expect.any(String),
          },
        },
        files: before,
      })
    })
  })

  describe("Scenario: A vulnerability-fix.yml of the project's own, for its CI alone", () => {
    it('refuses with destructive-action, naming the workflow, and writes nothing', () => {
      using scratch = createCheckedMonorepo({ [FIX_WORKFLOW]: OWN_FIX_WORKFLOW })
      const before = readSetUpFiles(scratch)

      const { status, stdout } = run(scratch, ['project', 'setup', '--ci-only'])

      expect({ status, answer: JSON.parse(stdout), files: readSetUpFiles(scratch) }).toStrictEqual({
        status: 1,
        answer: {
          error: {
            code: 'destructive-action',
            paths: [FIX_WORKFLOW],
            problem: expect.any(String),
            fix: `release-it-config project setup --ci-only --allow-destructive ${FIX_WORKFLOW}`,
          },
        },
        files: before,
      })
    })
  })

  describe("Scenario: The owner lets the setup replace the project's own vulnerability-fix.yml", () => {
    it('writes mine in its place, the answer naming it once, as written, and exits with 0', () => {
      using scratch = createCheckedMonorepo({ [FIX_WORKFLOW]: OWN_FIX_WORKFLOW })

      const { status, stdout } = run(scratch, [
        'project',
        'setup',
        '--ci-only',
        '--allow-destructive',
        FIX_WORKFLOW,
      ])

      expect({
        status,
        answer: JSON.parse(stdout),
        workflow: scratch.project.readText(FIX_WORKFLOW),
      }).toMatchObject({
        status: 0,
        answer: { written: expect.arrayContaining([FIX_WORKFLOW]), removed: [] },
        workflow: createVulnerabilityFixTemplateFixture(),
      })
    })
  })

  describe('Scenario: A vulnerability-fix.yml the setup wrote from an earlier template, for its CI alone', () => {
    it("writes today's template in its place, asking nothing, and exits with 0", () => {
      using scratch = createCheckedMonorepo()
      run(scratch, ['project', 'setup', '--ci-only'])
      const template = createVulnerabilityFixTemplateFixture()
      const earlier = template.replace('23 7 * * *', '0 3 * * *')
      expect(earlier).not.toBe(template)
      scratch.project.writeText(FIX_WORKFLOW, earlier)

      const { status, answer, files } = setUpCiAlone(scratch)

      expect({ status, answer, workflow: files[FIX_WORKFLOW] }).toMatchObject({
        status: 0,
        answer: { written: [FIX_WORKFLOW], removed: [] },
        workflow: template,
      })
    })
  })

  describe('Scenario: A checked document that is no plain path, for its CI alone', () => {
    it('refuses with checked-document-invalid, naming the entry, and writes nothing', () => {
      using scratch = createCheckedMonorepo(
        createCheckedPackageJson(
          '"private": true,',
          '"private": true, "release-it-config": { "checkedDocuments": ["docs/*.md"] },',
        ),
      )
      const before = readSetUpFiles(scratch)

      expect(setUpCiAlone(scratch)).toStrictEqual(
        createRefusal(
          { code: 'checked-document-invalid', problem: expect.stringContaining('docs/*.md') },
          before,
        ),
      )
    })
  })

  describe('Scenario: A project on another package manager, for its CI alone', () => {
    it('refuses with other-package-manager, naming it, and writes nothing', () => {
      using scratch = createCheckedMonorepo(createCheckedPackageJson('pnpm@12.11.2', 'yarn@4.5.0'))
      const before = readSetUpFiles(scratch)

      expect(setUpCiAlone(scratch)).toStrictEqual(
        createRefusal(
          { code: 'other-package-manager', problem: expect.stringContaining('yarn@4.5.0') },
          before,
        ),
      )
    })
  })

  describe('Scenario: A CI workflow whose path holds a space, set up for its CI alone', () => {
    it('refuses, its fix holding the path in single quotes, and writes nothing', () => {
      const path = '.github/workflows/my check.yml'
      using scratch = createCheckedMonorepo({ [path]: createCiWorkflowFixture('check') })
      const before = readSetUpFiles(scratch)

      expect(setUpCiAlone(scratch)).toStrictEqual(
        createRefusal(
          {
            code: 'destructive-action',
            paths: [path],
            problem: expect.any(String),
            fix: `release-it-config project setup --ci-only --allow-destructive '${path}'`,
          },
          before,
        ),
      )
    })
  })

  describe("Scenario: What is left to do by hand after a project's CI alone", () => {
    it('names pnpm install, for the lock file the CI installs from, then the commit', () => {
      using scratch = createCheckedMonorepo()

      expect(setUpCiAlone(scratch).answer).toMatchObject({
        byHand: [
          expect.stringMatching(/pnpm install.*lock file/),
          expect.stringMatching(/^Commit the changes/),
        ],
      })
    })
  })

  describe('Scenario: A project already set up for its CI alone, answered for a person', () => {
    it('says it wrote nothing, since the project is already set up, and exits with 0', () => {
      using scratch = createCheckedMonorepo()
      run(scratch, ['project', 'setup', '--ci-only'])

      expect(run(scratch, ['project', 'setup', '--ci-only', '--text'])).toStrictEqual({
        status: 0,
        stdout: 'wrote nothing: the project is already set up\n',
        stderr: '',
      })
    })
  })

  describe('Scenario: No package.json, for its CI alone', () => {
    it('refuses with no-package-json, and writes nothing', () => {
      const scratch = createScratch({})

      const { status, stdout } = run(scratch, ['project', 'setup', '--ci-only'])

      expect({
        status,
        answer: JSON.parse(stdout),
        names: scratch.project.listNames('.'),
      }).toStrictEqual({
        status: 1,
        answer: {
          error: {
            code: 'no-package-json',
            problem: 'the folder has no package.json',
            fix: 'run the setup at the root of a Node project',
          },
        },
        names: [],
      })
    })
  })

  describe('Scenario: A project test-config has not set up, for its CI alone', () => {
    it('refuses with test-config-missing, naming its setup command, and writes nothing', () => {
      const scratch = createScratch(createCheckedMonorepoFilesFixture())
      const before = readSetUpFiles(scratch)

      expect(setUpCiAlone(scratch)).toStrictEqual(
        createRefusal(
          {
            code: 'test-config-missing',
            problem: expect.any(String),
            fix: expect.stringContaining('@thyi/test-config project setup'),
          },
          before,
        ),
      )
    })
  })

  describe('Scenario: A test script missing, for its CI alone', () => {
    it('refuses with script-missing, naming the script and the setup that writes it, and writes nothing', () => {
      using scratch = createCheckedProject(createCheckedPackageFiles({}))
      const before = readSetUpFiles(scratch)

      expect(setUpCiAlone(scratch)).toStrictEqual(
        createRefusal(
          {
            code: 'script-missing',
            problem: expect.stringMatching(/: test:unit$/),
            fix: expect.stringContaining('@thyi/test-config project setup'),
          },
          before,
        ),
      )
    })
  })

  describe('Scenario: A package that builds outside dist, for its CI alone', () => {
    it('refuses with output-outside-dist, naming the entry point, and writes nothing', () => {
      using scratch = createCheckedProject({
        ...createCheckedPackageFiles(
          { build: 'tsc', 'test:unit': 'vitest run' },
          { main: 'lib/index.js' },
        ),
        '.gitignore': 'lib/\n',
      })
      scratch.setOrigin('git@github.com:acme/tool.git')
      const before = readSetUpFiles(scratch)

      expect(setUpCiAlone(scratch)).toStrictEqual(
        createRefusal(
          { code: 'output-outside-dist', problem: expect.stringContaining('lib/index.js') },
          before,
        ),
      )
    })
  })

  describe('Scenario: A main.yml that is no CI workflow, for its CI alone', () => {
    it('refuses with main-workflow-taken, naming main.yml, and writes nothing', () => {
      using scratch = createCheckedMonorepo({ [MAIN_WORKFLOW]: OWN_FIX_WORKFLOW })
      const before = readSetUpFiles(scratch)

      expect(setUpCiAlone(scratch)).toStrictEqual(
        createRefusal(
          { code: 'main-workflow-taken', problem: expect.stringContaining('main.yml') },
          before,
        ),
      )
    })
  })

  describe("Scenario: The owner lets the setup replace the project's own CI workflow, at main.yml", () => {
    it('writes mine in its place, and exits with 0', () => {
      using scratch = createCheckedMonorepo({ [MAIN_WORKFLOW]: createCiWorkflowFixture('CI') })
      using expected = createCheckedMonorepo()
      run(expected, ['project', 'setup', '--ci-only'])

      const { status, files } = setUpCiAlone(scratch, ['--allow-destructive', MAIN_WORKFLOW])

      expect({ status, files }).toStrictEqual({ status: 0, files: readSetUpFiles(expected) })
    })
  })

  describe("Scenario: Several CI workflows of the project's own, one of them allowed", () => {
    it('refuses, naming both and --allow-destructive once for each, and writes nothing', () => {
      using scratch = createCheckedMonorepo(createTwoCiWorkflows())
      const before = readSetUpFiles(scratch)

      expect(setUpCiAlone(scratch, ['--allow-destructive', LINT_WORKFLOW])).toStrictEqual(
        createRefusal(
          {
            code: 'destructive-action',
            paths: [LINT_WORKFLOW, TEST_WORKFLOW],
            problem: expect.any(String),
            fix: `release-it-config project setup --ci-only --allow-destructive ${LINT_WORKFLOW} --allow-destructive ${TEST_WORKFLOW}`,
          },
          before,
        ),
      )
    })
  })

  describe("Scenario: Several CI workflows of the project's own, each of them allowed", () => {
    it('removes both and writes mine, the answer naming the three, and exits with 0', () => {
      using scratch = createCheckedMonorepo(createTwoCiWorkflows())

      const { status, answer } = setUpCiAlone(scratch, [
        '--allow-destructive',
        LINT_WORKFLOW,
        '--allow-destructive',
        TEST_WORKFLOW,
      ])

      expect({
        status,
        answer,
        workflows: scratch.project.listFiles('.github/workflows'),
      }).toMatchObject({
        status: 0,
        answer: {
          written: expect.arrayContaining([MAIN_WORKFLOW]),
          removed: [LINT_WORKFLOW, TEST_WORKFLOW],
        },
        workflows: ['main.yml', 'vulnerability-fix.yml'],
      })
    })
  })

  describe('Scenario: --allow-destructive with no path', () => {
    it('is a usage error, --allow-destructive having no value, and writes nothing', () => {
      using scratch = createCheckedMonorepo()
      const before = readSetUpFiles(scratch)

      expect(setUpCiAlone(scratch, ['--allow-destructive'])).toStrictEqual({
        ...createRefusal(
          { code: 'usage', problem: '--allow-destructive has no value', fix: `run ${SETUP_USAGE}` },
          before,
        ),
        status: 2,
      })
    })
  })

  describe('Scenario: A project set up for its CI alone, then released', () => {
    it('is set up for the GitHub release, which runs after the main.yml it already has', () => {
      using scratch = createCheckedMonorepo()
      run(scratch, ['project', 'setup', '--ci-only'])
      const ciWorkflow = scratch.project.readText(MAIN_WORKFLOW)

      const { status, stdout } = run(scratch, ['project', 'setup', '--target', 'github-release'])

      expect({
        status,
        answer: JSON.parse(stdout),
        ciWorkflow: scratch.project.readText(MAIN_WORKFLOW),
        release: scratch.project.readText('.github/workflows/release.yml'),
      }).toMatchObject({
        status: 0,
        answer: {
          target: 'github-release',
          chainedAfter: 'NPM Package CI',
          written: ['.release-it.json', '.github/workflows/release.yml', 'package.json'],
        },
        ciWorkflow,
        release: expect.stringContaining('NPM Package CI'),
      })
    })
  })

  describe("Scenario: The owner lets the setup stop a project's release", () => {
    it('removes what the setup wrote of the release, naming each file, and keeps its CI', () => {
      using scratch = createCheckedMonorepo()
      using neverReleased = createCheckedMonorepo()
      run(neverReleased, ['project', 'setup', '--ci-only'])
      run(scratch, ['project', 'setup'])

      expect(setUpCiAlone(scratch, ['--allow-destructive', RELEASE_WORKFLOW])).toStrictEqual({
        status: 0,
        answer: {
          written: ['package.json'],
          removed: [RELEASE_WORKFLOW, '.release-it.json'],
          byHand: [COMMAND_LINE.byHandForCiAlone.install, COMMAND_LINE.byHandForCiAlone.commit],
        },
        files: readSetUpFiles(neverReleased),
      })
    })
  })

  describe('Scenario: A project released by workflows at other paths, set up for its CI alone', () => {
    it('refuses, naming each workflow that releases it, whatever its name, and writes nothing', () => {
      using scratch = createCheckedMonorepo()
      releaseAtOtherPaths(scratch)
      const before = readSetUpFiles(scratch)

      expect(setUpCiAlone(scratch)).toStrictEqual(
        createRefusal(
          {
            code: 'destructive-action',
            paths: OTHER_RELEASE_WORKFLOWS,
            problem: `this workflow releases the project, which --ci-only stops: ${OTHER_RELEASE_WORKFLOWS.join(', ')}`,
            fix: 'release-it-config project setup --ci-only --allow-destructive .github/workflows/release.yaml --allow-destructive .github/workflows/ship.yml --allow-destructive .github/workflows/tag.yml',
          },
          before,
        ),
      )
    })
  })

  describe('Scenario: A workflow that only mentions a release, for its CI alone', () => {
    it('writes the CI alone, asking nothing, and keeps the workflow as it was', () => {
      using scratch = createCheckedMonorepo({ [PAGE_WORKFLOW]: MENTIONING_WORKFLOW })
      using without = createCheckedMonorepo()
      run(without, ['project', 'setup', '--ci-only'])

      const { status, answer, files } = setUpCiAlone(scratch)

      expect({ status, answer, files }).toStrictEqual({
        status: 0,
        answer: {
          written: [MAIN_WORKFLOW, FIX_WORKFLOW, 'package.json'],
          removed: [],
          byHand: [COMMAND_LINE.byHandForCiAlone.install, COMMAND_LINE.byHandForCiAlone.commit],
        },
        files: { ...readSetUpFiles(without), [PAGE_WORKFLOW]: MENTIONING_WORKFLOW },
      })
    })
  })

  describe('Scenario: The owner lets the setup stop a release made by workflows at other paths', () => {
    it('leaves none of the workflows, nor anything the setup wrote of the release', () => {
      using scratch = createCheckedMonorepo()
      using neverReleased = createCheckedMonorepo()
      run(neverReleased, ['project', 'setup', '--ci-only'])
      releaseAtOtherPaths(scratch)

      const { status, answer, files } = setUpCiAlone(
        scratch,
        OTHER_RELEASE_WORKFLOWS.flatMap((path) => ['--allow-destructive', path]),
      )

      expect({ status, answer, files }).toStrictEqual({
        status: 0,
        answer: {
          written: ['package.json'],
          removed: [...OTHER_RELEASE_WORKFLOWS, '.release-it.json'],
          byHand: [COMMAND_LINE.byHandForCiAlone.install, COMMAND_LINE.byHandForCiAlone.commit],
        },
        files: readSetUpFiles(neverReleased),
      })
    })
  })

  describe('Scenario: A project whose release.yml was removed, set up for its CI alone', () => {
    it('removes the rest of what the setup wrote of the release, asking nothing', () => {
      using scratch = createCheckedMonorepo()
      using neverReleased = createCheckedMonorepo()
      run(neverReleased, ['project', 'setup', '--ci-only'])
      run(scratch, ['project', 'setup'])
      scratch.project.remove(RELEASE_WORKFLOW)

      const { status, files } = setUpCiAlone(scratch)

      expect({ status, files }).toStrictEqual({ status: 0, files: readSetUpFiles(neverReleased) })
    })
  })

  describe('Scenario: A released project that added to its release, set up for its CI alone', () => {
    it('refuses, naming its own check and its own script beside release.yml, and writes nothing', () => {
      using scratch = createCheckedMonorepo()
      addToRelease(scratch)
      const before = readSetUpFiles(scratch)

      expect(setUpCiAlone(scratch, ['--allow-destructive', RELEASE_WORKFLOW])).toStrictEqual(
        createRefusal(
          {
            code: 'destructive-action',
            paths: [RELEASE_WORKFLOW, OWN_CHECK, OWN_SCRIPT],
            problem: expect.any(String),
            fix: `release-it-config project setup --ci-only --allow-destructive ${RELEASE_WORKFLOW} --allow-destructive ${OWN_CHECK} --allow-destructive ${OWN_SCRIPT}`,
          },
          before,
        ),
      )
    })
  })

  describe('Scenario: A released project that added to its release, set up for its CI alone', () => {
    it('names each setting and each hook the setup did not write, as its JSON Pointer', () => {
      using scratch = createCheckedMonorepo()
      run(scratch, ['project', 'setup'])
      const guard = 'test -f node_modules/@thyi/release-it-config/.release-it.json'
      scratch.project.writeText(
        '.release-it.json',
        `${JSON.stringify({
          extends: './node_modules/@thyi/release-it-config',
          git: { tagName: 'v${version}' },
          hooks: {
            'before:init': [guard, `${guard} && pnpm validate`],
            'after:bump': ['pnpm -r exec npm pkg set version=${version}', 'pnpm build'],
            'after:@release-it/conventional-changelog:bump': 'pnpm format',
          },
        })}\n`,
      )
      const before = readSetUpFiles(scratch)

      expect(setUpCiAlone(scratch)).toStrictEqual(
        createReleaseRefusal(
          [
            RELEASE_WORKFLOW,
            '.release-it.json#/git',
            '.release-it.json#/hooks/before:init/1',
            '.release-it.json#/hooks/after:bump/1',
            '.release-it.json#/hooks/after:@release-it~1conventional-changelog:bump',
          ],
          before,
        ),
      )
    })
  })

  describe('Scenario: The owner lets the setup stop a release the project added to', () => {
    it('removes each configuration of its own that is allowed', () => {
      using scratch = createCheckedMonorepo()
      using neverReleased = createCheckedMonorepo()
      run(neverReleased, ['project', 'setup', '--ci-only'])
      run(scratch, ['project', 'setup'])
      scratch.project.writeText('.release-it.json', '{ "npm": false }\n')
      scratch.project.writeText('.release-it.yaml', 'npm: false\n')
      scratch.project.writeText(
        'package.json',
        (scratch.project.readText('package.json') ?? '').replace(
          '"scripts"',
          '"release-it": { "npm": false },\n  "scripts"',
        ),
      )
      const own = [
        RELEASE_WORKFLOW,
        '.release-it.json',
        '.release-it.yaml',
        'package.json#/release-it',
      ]

      const { status, answer, files } = setUpCiAlone(
        scratch,
        own.flatMap((path) => ['--allow-destructive', path]),
      )

      expect({
        status,
        answer,
        files,
        other: scratch.project.readText('.release-it.yaml'),
      }).toMatchObject({
        status: 0,
        answer: { removed: [RELEASE_WORKFLOW, '.release-it.json', '.release-it.yaml'] },
        files: readSetUpFiles(neverReleased),
        other: undefined,
      })
    })
  })

  describe('Scenario: The owner lets the setup stop a release the project added to', () => {
    it('leaves nothing of the release, its own check and its own release script included', () => {
      using scratch = createCheckedMonorepo()
      using neverReleased = createCheckedMonorepo()
      run(neverReleased, ['project', 'setup', '--ci-only'])
      addToRelease(scratch)

      const { status, answer, files } = setUpCiAlone(
        scratch,
        [RELEASE_WORKFLOW, OWN_CHECK, OWN_SCRIPT].flatMap((path) => ['--allow-destructive', path]),
      )

      expect({ status, answer, files }).toMatchObject({
        status: 0,
        answer: { written: ['package.json'], removed: [RELEASE_WORKFLOW, '.release-it.json'] },
        files: readSetUpFiles(neverReleased),
      })
    })
  })

  describe('Scenario: A project released by a configuration of its own, set up for its CI alone', () => {
    it('refuses, naming release.yml and the whole .release-it.json, and writes nothing', () => {
      using scratch = createCheckedMonorepo({
        [RELEASE_WORKFLOW]: 'name: Release\non: workflow_dispatch\njobs: {}\n',
        '.release-it.json': '{ "git": { "tagName": "v${version}" }, "npm": false }\n',
      })
      const before = readSetUpFiles(scratch)

      expect(setUpCiAlone(scratch)).toStrictEqual(
        createReleaseRefusal([RELEASE_WORKFLOW, '.release-it.json'], before),
      )
    })
  })

  describe('Scenario: A released project with another release-it configuration file, set up for its CI alone', () => {
    it('refuses, naming release.yml and the file, and writes nothing', () => {
      using scratch = createCheckedMonorepo()
      run(scratch, ['project', 'setup'])
      scratch.project.writeText('.release-it.yaml', 'npm: false\n')
      const before = readSetUpFiles(scratch)

      expect(setUpCiAlone(scratch)).toStrictEqual(
        createReleaseRefusal([RELEASE_WORKFLOW, '.release-it.yaml'], before),
      )
      expect(scratch.project.readText('.release-it.yaml')).toBe('npm: false\n')
    })
  })

  describe('Scenario: A released project with a release-it key in package.json, set up for its CI alone', () => {
    it('refuses, naming release.yml and the key, and writes nothing', () => {
      using scratch = createCheckedMonorepo()
      run(scratch, ['project', 'setup'])
      scratch.project.writeText(
        'package.json',
        (scratch.project.readText('package.json') ?? '').replace(
          '"scripts"',
          '"release-it": { "npm": false },\n  "scripts"',
        ),
      )
      const before = readSetUpFiles(scratch)

      expect(setUpCiAlone(scratch)).toStrictEqual(
        createReleaseRefusal([RELEASE_WORKFLOW, 'package.json#/release-it'], before),
      )
    })
  })

  describe('Scenario: A released project with a CI workflow of its own, set up for its CI alone', () => {
    it('refuses, naming its CI workflow and release.yml, and writes nothing', () => {
      using scratch = createCheckedMonorepo({ [CHECK_WORKFLOW]: createCiWorkflowFixture('check') })
      run(scratch, ['project', 'setup'])
      const before = readSetUpFiles(scratch)

      expect(setUpCiAlone(scratch)).toStrictEqual(
        createReleaseRefusal([CHECK_WORKFLOW, RELEASE_WORKFLOW], before),
      )
    })
  })

  describe('Scenario: The owner lets the setup stop a release and replace the CI workflow it ran after', () => {
    it('removes the CI workflow and the release, and writes mine beside the daily fix', () => {
      using scratch = createCheckedMonorepo({ [CHECK_WORKFLOW]: createCiWorkflowFixture('check') })
      using neverReleased = createCheckedMonorepo()
      run(neverReleased, ['project', 'setup', '--ci-only'])
      run(scratch, ['project', 'setup'])

      const { status, answer, files } = setUpCiAlone(
        scratch,
        [CHECK_WORKFLOW, RELEASE_WORKFLOW].flatMap((path) => ['--allow-destructive', path]),
      )

      expect({ status, answer, files }).toMatchObject({
        status: 0,
        answer: {
          written: [MAIN_WORKFLOW, FIX_WORKFLOW, 'package.json'],
          removed: [CHECK_WORKFLOW, RELEASE_WORKFLOW, '.release-it.json'],
        },
        files: readSetUpFiles(neverReleased),
      })
    })
  })

  describe('Scenario: An npm package that stops being released', () => {
    it('loses release:first-publish, and says what npm keeps', () => {
      using scratch = createCheckedProject(
        createCheckedPackageFiles({ 'test:unit': 'vitest run' }, { private: true }),
      )
      run(scratch, ['project', 'setup', '--target', 'npm'])
      expect(scratch.project.readText('package.json')).toContain('"release:first-publish"')

      const { status, answer, files } = setUpCiAlone(scratch, [
        '--allow-destructive',
        RELEASE_WORKFLOW,
      ])

      expect({ status, answer }).toMatchObject({
        status: 0,
        answer: {
          npm: { outcome: 'ReleaseEnded', message: COMMAND_LINE.npmOutcomes.ReleaseEnded },
        },
      })
      expect(COMMAND_LINE.npmOutcomes.ReleaseEnded).toMatch(
        /npm keeps the versions already published and their trusted publisher, which the setup never changes/,
      )
      expect(files['package.json']).not.toContain('"release')
    })
  })

  describe('Scenario: An npm package that stops being released', () => {
    it('asks nothing for the first-publish script an earlier version of the setup wrote', () => {
      using scratch = createCheckedProject(createCheckedPackageFiles({ 'test:unit': 'vitest run' }))
      run(scratch, ['project', 'setup', '--target', 'npm'])
      scratch.project.writeText(
        'package.json',
        (scratch.project.readText('package.json') ?? '').replace(
          'release-it-config package publish --text',
          'release-it-config publish',
        ),
      )

      expect(setUpCiAlone(scratch, ['--allow-destructive', RELEASE_WORKFLOW])).toMatchObject({
        status: 0,
        files: { 'package.json': expect.not.stringContaining('first-publish') },
      })
    })
  })

  describe('Scenario: A public package that stops being released', () => {
    it('stays public, and says so, its fix to ask the user first', () => {
      using scratch = createCheckedProject(createCheckedPackageFiles({ 'test:unit': 'vitest run' }))
      run(scratch, ['project', 'setup', '--target', 'npm'])

      const { status, answer, files } = setUpCiAlone(scratch, [
        '--allow-destructive',
        RELEASE_WORKFLOW,
      ])

      expect({ status, answer }).toMatchObject({
        status: 0,
        answer: {
          private: {
            outcome: 'StillPublic',
            message: COMMAND_LINE.privateOutcomes.StillPublic,
            fix: 'ask the user whether to make it private; on their yes, write "private": true in package.json',
          },
        },
      })
      expect(files['package.json']).not.toContain('"private"')
    })
  })

  describe('Scenario: A GitHub Packages monorepo that stops being released', () => {
    it('loses the registry the setup wrote in the root and in each public package, and nothing else of publishConfig', () => {
      const files = createCheckedMonorepoFilesFixture()
      using scratch = createCheckedProject({
        ...files,
        'packages/core/package.json': (files['packages/core/package.json'] ?? '').replace(
          '"private":true',
          '"publishConfig":{"access":"restricted"}',
        ),
      })
      scratch.setOrigin('git@github.com:acme/tool.git')
      run(scratch, ['project', 'setup', '--target', 'github-packages'])
      const readPublishConfigs = (): Array<unknown> =>
        ['package.json', 'packages/core/package.json', 'packages/hours/package.json'].map(
          (path) =>
            z
              .looseObject({ publishConfig: z.unknown() })
              .partial()
              .parse(JSON.parse(scratch.project.readText(path) ?? '{}')).publishConfig,
        )
      const registry = 'https://npm.pkg.github.com'
      expect(readPublishConfigs()).toStrictEqual([
        { registry },
        { access: 'restricted', registry },
        undefined,
      ])

      const { status, answer } = setUpCiAlone(scratch, ['--allow-destructive', RELEASE_WORKFLOW])

      expect({ status, answer }).toMatchObject({
        status: 0,
        answer: { written: expect.arrayContaining(['package.json', 'packages/core/package.json']) },
      })
      expect(readPublishConfigs()).toStrictEqual([undefined, { access: 'restricted' }, undefined])
    })
  })

  describe('Scenario: A VS Code extension that stops being released', () => {
    it('names the repository secret VSCE_PAT, to delete', () => {
      using scratch = createCheckedProject(
        createCheckedPackageFiles(
          { 'test:unit': 'vitest run', package: 'vsce package' },
          { engines: { vscode: '^1.90.0' } },
        ),
      )
      run(scratch, ['project', 'setup'])

      expect(setUpCiAlone(scratch, ['--allow-destructive', RELEASE_WORKFLOW])).toMatchObject({
        status: 0,
        answer: { byHand: expect.arrayContaining([expect.stringMatching(/^Delete.*VSCE_PAT/)]) },
      })
    })
  })

  describe('Scenario: What a project that stops being released keeps', () => {
    it('keeps its changelog, its formatter entry, its tags and what package.json says of the package', () => {
      using scratch = createCheckedProject({
        ...createCheckedPackageFiles({ 'test:unit': 'vitest run' }, { main: 'dist/index.js' }),
        'CHANGELOG.md': '# Changelog\n\n## 1.2.0\n',
        '.oxfmtrc.json': '{ "ignorePatterns": ["dist"] }\n',
      })
      scratch.setOrigin('git@github.com:acme/tool.git')
      scratch.tag('v1.2.0')
      run(scratch, ['project', 'setup', '--target', 'npm'])
      const readKept = () => ({
        changelog: scratch.project.readText('CHANGELOG.md'),
        formatter: scratch.project.readText('.oxfmtrc.json'),
        tags: spawnSync('git', ['tag'], {
          cwd: scratch.root,
          encoding: 'utf8',
          env: stripRepositoryVariables(process.env),
        }).stdout,
        fields: z
          .object({
            files: z.array(z.string()),
            repository: z.unknown(),
            homepage: z.string(),
            bugs: z.unknown(),
          })
          .parse(JSON.parse(scratch.project.readText('package.json') ?? '{}')),
      })
      const before = readKept()
      expect(before).toMatchObject({
        formatter: expect.stringContaining('CHANGELOG.md'),
        tags: 'v1.2.0\n',
      })

      const { status } = setUpCiAlone(scratch, ['--allow-destructive', RELEASE_WORKFLOW])

      expect({ status, kept: readKept() }).toStrictEqual({ status: 0, kept: before })
    })
  })

  describe("Scenario: The end of a project's release, run again", () => {
    it('writes nothing, removes nothing, and exits with 0', () => {
      using scratch = createCheckedMonorepo()
      run(scratch, ['project', 'setup'])
      setUpCiAlone(scratch, ['--allow-destructive', RELEASE_WORKFLOW])
      const before = readSetUpFiles(scratch)

      expect(setUpCiAlone(scratch, ['--allow-destructive', RELEASE_WORKFLOW])).toStrictEqual({
        status: 0,
        answer: { written: [], removed: [] },
        files: before,
      })
    })
  })

  describe('Scenario: A project whose release.yml was removed, that added to its release, set up for its CI alone', () => {
    it('refuses, naming its own check, and writes nothing', () => {
      using scratch = createCheckedMonorepo()
      run(scratch, ['project', 'setup'])
      scratch.project.remove(RELEASE_WORKFLOW)
      addOwnCheck(scratch)
      const before = readSetUpFiles(scratch)

      expect(setUpCiAlone(scratch)).toStrictEqual(createReleaseRefusal([OWN_CHECK], before))
    })
  })
})

const packedManifestSchema = z.object({
  dependencies: z.record(z.string(), z.string()),
  exports: z.unknown(),
  imports: z.unknown(),
})

/** Every file a manifest's `exports` or `imports` names, whatever its conditions. */
const listTargets = (value: unknown): Array<string> =>
  typeof value === 'string' ? [value] : Object.values(value ?? {}).flatMap(listTargets)

/**
 * This package as npm publishes it: built, packed by `pnpm pack` (which writes the manifest
 * `pnpm publish` sends), unpacked into a scratch folder, its dependencies linked from this
 * package's own installation. Returns the packed command line, its manifest and the folder to
 * remove.
 */
const packOwnPackage = (): {
  cli: string
  folder: string
  manifest: z.infer<typeof packedManifestSchema>
} => {
  const folder = mkdtempSync(join(tmpdir(), 'release-it-config-packed-'))
  // On the compiled output, what is packed is the build the other tests run on, as in a release
  const steps = [
    ...(ON_COMPILED_OUTPUT
      ? []
      : [
          spawnSync(process.execPath, ['node_modules/ts7/bin/tsc', '-p', 'tsconfig.build.json'], {
            cwd: OWN_ROOT,
            encoding: 'utf8',
          }),
        ]),
    spawnSync('pnpm', ['pack', '--pack-destination', folder], { cwd: OWN_ROOT, encoding: 'utf8' }),
  ]

  for (const step of steps) if (step.status !== 0) throw new Error(step.stderr || step.stdout)
  const tarball = readdirSync(folder).find((name) => name.endsWith('.tgz'))

  if (tarball === undefined) throw new Error(`pnpm pack wrote no tarball into ${folder}`)
  spawnSync('tar', ['-xzf', join(folder, tarball), '-C', folder])
  const packed = join(folder, 'package')
  const manifest = packedManifestSchema.parse(
    JSON.parse(readFileSync(join(packed, 'package.json'), 'utf8')),
  )

  for (const name of Object.keys(manifest.dependencies)) {
    const link = join(packed, 'node_modules', name)
    mkdirSync(dirname(link), { recursive: true })
    symlinkSync(realpathSync(join(OWN_ROOT, 'node_modules', name)), link)
  }

  return { cli: join(packed, 'dist', 'cli.js'), folder, manifest }
}

describe('release-it-config/release/stamp-skills', () => {
  describe('Scenario: A release that extends the shared configuration', () => {
    it("commits the skill at the release's version, with package.json", () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture({ packageManager: undefined }),
        '.gitignore': 'node_modules/\n',
        '.release-it.json': JSON.stringify({
          extends: './node_modules/@thyi/release-it-config',
          git: { push: false },
          github: { release: false },
        }),
        'skills/tool/SKILL.md': "---\nname: tool\nmetadata:\n  version: '1.2.0'\n---\n",
        // The command as an install links it, run from its source
        'node_modules/.bin/release-it-config': `#!/bin/sh\nexec '${process.execPath}' ${CLI.map((word) => `'${word}'`).join(' ')} "$@"\n`,
      })
      chmodSync(join(scratch.root, 'node_modules/.bin/release-it-config'), 0o755)

      for (const [name, target] of [
        ['@thyi/release-it-config', OWN_ROOT],
        [
          '@release-it/conventional-changelog',
          join(OWN_ROOT, 'node_modules/@release-it/conventional-changelog'),
        ],
      ] as const) {
        const link = join(scratch.root, 'node_modules', name)
        mkdirSync(dirname(link), { recursive: true })
        symlinkSync(target, link)
      }
      scratch.tag('1.2.0')
      const environment = {
        ...stripRepositoryVariables(process.env),
        PATH: [join(scratch.root, 'node_modules/.bin'), process.env['PATH']].join(delimiter),
        GIT_AUTHOR_NAME: 'scratch',
        GIT_AUTHOR_EMAIL: 'scratch@example.invalid',
        GIT_COMMITTER_NAME: 'scratch',
        GIT_COMMITTER_EMAIL: 'scratch@example.invalid',
        GIT_CONFIG_COUNT: '2',
        GIT_CONFIG_KEY_0: 'commit.gpgsign',
        GIT_CONFIG_VALUE_0: 'false',
        GIT_CONFIG_KEY_1: 'tag.gpgsign',
        GIT_CONFIG_VALUE_1: 'false',
      }

      const release = spawnSync(
        process.execPath,
        [join(OWN_ROOT, 'node_modules/release-it/bin/release-it.js'), '1.3.0', '--ci'],
        { cwd: scratch.root, encoding: 'utf8', env: environment },
      )
      const show = (path: string): string =>
        spawnSync('git', ['show', `1.3.0:${path}`], {
          cwd: scratch.root,
          encoding: 'utf8',
          env: environment,
        }).stdout

      expect(
        {
          status: release.status,
          version: z
            .object({ version: z.string() })
            .parse(JSON.parse(show('package.json') || '{"version":"no release"}')).version,
          skill: show('skills/tool/SKILL.md'),
        },
        `${release.stdout}${release.stderr}`,
      ).toEqual({
        status: 0,
        version: '1.3.0',
        skill: "---\nname: tool\nmetadata:\n  version: '1.3.0'\n---\n",
      })
    }, 60_000)
  })
})

describe('the published manifest', () => {
  it('names only files the package ships, so it loads in a project that selects @repo/source', () => {
    const { folder, manifest } = packOwnPackage()

    try {
      expect(
        [manifest.exports, manifest.imports]
          .flatMap(listTargets)
          .filter((path) => !path.startsWith('./dist/')),
      ).toEqual([])
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  }, 120_000)
})

describe(SLICE, () => {
  describe("Scenario: A vulnerability-fix.yml of the project's own", () => {
    it('refuses with vulnerability-fix-taken, naming the file to rename, and writes nothing', () => {
      using scratch = createCheckedProject({
        ...createCheckedPackageFiles({ 'test:unit': 'vitest run' }),
        [FIX_WORKFLOW]: OWN_FIX_WORKFLOW,
      })
      const before = readSetUpFiles(scratch)

      const { status, stdout } = run(scratch, ['project', 'setup'])

      expect({ status, answer: JSON.parse(stdout), files: readSetUpFiles(scratch) }).toStrictEqual(
        createRefusal(
          {
            code: 'vulnerability-fix-taken',
            problem: expect.stringContaining(FIX_WORKFLOW),
            fix: 'rename the file, then run the setup again',
          },
          before,
        ),
      )
    })
  })

  describe('Scenario: The setup as npm publishes it', () => {
    it("sets packageManager to the pnpm of the setup's source package.json, run from the packed package", () => {
      const scratch = createScratch({
        'package.json': createPackageJsonFixture({ packageManager: undefined }),
        '.github/workflows/main.yml': createCiWorkflowFixture('NPM Package CI'),
      })
      const { cli, folder } = packOwnPackage()

      try {
        const { status, stderr } = spawnSync(process.execPath, [cli, 'project', 'setup'], {
          cwd: scratch.root,
          encoding: 'utf8',
        })

        expect({
          status,
          stderr,
          packageManager: z
            .object({ packageManager: z.string().optional() })
            .parse(JSON.parse(scratch.project.readText('package.json') ?? '{}')).packageManager,
        }).toEqual({ status: 0, stderr: '', packageManager: OWN_PACKAGE.packageManager })
      } finally {
        rmSync(folder, { recursive: true, force: true })
      }
    }, 120_000)
  })
})
