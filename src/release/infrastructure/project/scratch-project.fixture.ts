/**
 * A project in a scratch folder, its files given by path: what a scenario's Given holds. Each test
 * makes its own and removes it.
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { stripRepositoryVariables } from '#/release/infrastructure/git/strip-repository-variables'
import { NodeProject } from '#/release/infrastructure/project/node-project'

export type ScratchProject = {
  root: string
  project: NodeProject
  /** Commits every file of the folder's git repository, made when it has none. */
  commit: (message: string) => void
  /** Makes the folder a git repository with one commit, tagged with the tag given. */
  tag: (tag: string) => void
  /** Checks a tag out, on no branch. */
  checkOut: (tag: string) => void
  /** Gives the folder's git repository, made when it has none, the `origin` given. */
  setOrigin: (url: string) => void
  remove: () => void
}

const git = (root: string, words: Array<string>): void => {
  execFileSync('git', words, {
    cwd: root,
    stdio: 'ignore',
    env: stripRepositoryVariables(process.env),
  })
}

export const createScratchProjectFixture = (files: Record<string, string>): ScratchProject => {
  const root = mkdtempSync(join(tmpdir(), 'release-it-config-'))
  const project = new NodeProject(root)

  for (const [path, text] of Object.entries(files)) project.writeText(path, text)

  const commit = (message: string): void => {
    git(root, ['init', '--quiet', '--initial-branch=main'])
    git(root, ['add', '--all'])
    git(root, [
      '-c',
      'user.name=scratch',
      '-c',
      'user.email=scratch@example.invalid',
      '-c',
      'commit.gpgsign=false',
      'commit',
      '--quiet',
      `--message=${message}`,
    ])
  }

  return {
    root,
    project,
    commit,
    tag: (tag) => {
      commit('feat: first')
      git(root, ['-c', 'tag.gpgsign=false', 'tag', tag])
    },
    checkOut: (tag) => git(root, ['switch', '--quiet', '--detach', tag]),
    setOrigin: (url) => {
      git(root, ['init', '--quiet', '--initial-branch=main'])
      git(root, ['remote', 'add', 'origin', url])
    },
    remove: () => rmSync(root, { recursive: true, force: true }),
  }
}

/** A project's `package.json`, holding its name, version and the fields given. */
export const createPackageJsonFixture = (fields: Record<string, unknown> = {}): string =>
  `${JSON.stringify({ name: '@acme/tool', version: '1.2.0', packageManager: 'pnpm@12.11.2', ...fields }, null, 2)}\n`

/**
 * A pnpm monorepo's files: a private root at 1.2.0, two public packages (`@acme/core`,
 * `@acme/hours`) and a private app (`@acme/web`); `publicPackages: false` makes every package
 * private.
 */
export const createMonorepoFilesFixture = (publicPackages = true): Record<string, string> => ({
  'pnpm-workspace.yaml': 'packages:\n  - "packages/*"\n  - "apps/*"\n',
  'package.json': createPackageJsonFixture({ name: 'acme', private: true }),
  'packages/core/package.json': `${JSON.stringify({ name: '@acme/core', version: '1.2.0', private: !publicPackages })}\n`,
  'packages/hours/package.json': `${JSON.stringify({ name: '@acme/hours', version: '1.2.0', private: !publicPackages })}\n`,
  'apps/web/package.json': `${JSON.stringify({ name: '@acme/web', version: '1.2.0', private: true })}\n`,
})

/**
 * A private monorepo as oxc-config's, fitness's and test-config's setups leave one: their scripts, no
 * build, no workflow and no release, its root's scripts completed by the ones given.
 */
export const createCheckedMonorepoFilesFixture = (
  rootScripts: Record<string, string> = {},
): Record<string, string> => {
  const createManifest = (name: string): string =>
    `${JSON.stringify({ name, private: true, scripts: { 'ts:check': 'tsc', 'test:unit': 'vitest run' } })}\n`

  return {
    '.nvmrc': 'v26.14.0\n',
    'fitness.config.json': '{}\n',
    'pnpm-workspace.yaml': 'packages:\n  - "packages/*"\n',
    'package.json': createPackageJsonFixture({
      name: 'acme',
      private: true,
      scripts: {
        'format:check': 'oxfmt --check',
        'lint:check': 'oxlint && turbo run lint:check',
        'test:integration': 'turbo run test:integration',
        'test:e2e': 'turbo run test:e2e',
        ...rootScripts,
      },
      devDependencies: { turbo: '2.11.14' },
    }),
    'packages/core/package.json': createManifest('@acme/core'),
    'packages/hours/package.json': createManifest('@acme/hours'),
  }
}

/** A CI workflow that runs on push and on pull requests, with the name and the steps given. */
export const createCiWorkflowFixture = (
  name: string,
  steps = '      - uses: actions/checkout@v4\n',
): string =>
  `name: ${name}\non:\n  push:\n    branches: ["**"]\n  pull_request:\n    branches: ["**"]\njobs:\n  ci:\n    runs-on: ubuntu-latest\n    steps:\n${steps}`

const REPOSITORY_ROOT = resolve(import.meta.dirname, '../../../..')

/** The owner's release workflow template, as the package ships it. */
export const createReleaseWorkflowTemplateFixture = (): string =>
  readFileSync(join(REPOSITORY_ROOT, 'templates/npm-registry/pnpm11+/release.yml'), 'utf8')

/** My daily vulnerability fix's template, as the package ships it. */
export const createVulnerabilityFixTemplateFixture = (): string =>
  readFileSync(
    join(REPOSITORY_ROOT, 'templates/npm-registry/pnpm11+/vulnerability-fix.yml'),
    'utf8',
  )

/** My CI template, as the package ships it. */
export const createCiWorkflowTemplateFixture = (): string =>
  readFileSync(join(REPOSITORY_ROOT, 'templates/npm-registry/pnpm11+-oxc/main.yml'), 'utf8')
