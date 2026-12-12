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
import type { ReleaseWorkflowTemplates } from '#/release/slices/set-up-project/release-workflow'

export type ScratchProject = {
  root: string
  project: NodeProject
  /** Makes the folder a git repository with one commit, tagged with the tag given. */
  tag: (tag: string) => void
  /** Gives the folder's git repository, made when it has none, the `origin` given. */
  setOrigin: (url: string) => void
  /** Points the folder's git repository, made when it has none, at the hooks folder given. */
  setHooksPath: (path: string) => void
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

  return {
    root,
    project,
    tag: (tag) => {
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
        '--message=feat: first',
      ])
      git(root, ['-c', 'tag.gpgsign=false', 'tag', tag])
    },
    setOrigin: (url) => {
      git(root, ['init', '--quiet', '--initial-branch=main'])
      git(root, ['remote', 'add', 'origin', url])
    },
    setHooksPath: (path) => {
      git(root, ['init', '--quiet', '--initial-branch=main'])
      git(root, ['config', 'core.hooksPath', path])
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

/** A CI workflow that runs on push and on pull requests, with the name and the steps given. */
export const createCiWorkflowFixture = (
  name: string,
  steps = '      - uses: actions/checkout@v4\n',
): string =>
  `name: ${name}\non:\n  push:\n    branches: ["**"]\n  pull_request:\n    branches: ["**"]\njobs:\n  ci:\n    runs-on: ubuntu-latest\n    steps:\n${steps}`

const REPOSITORY_ROOT = resolve(import.meta.dirname, '../../../..')

/** The owner's release workflow templates, as the package ships them. */
export const createReleaseWorkflowTemplatesFixture = (): ReleaseWorkflowTemplates => ({
  standard: readFileSync(
    join(REPOSITORY_ROOT, 'templates/npm-registry/pnpm11+/release.yml'),
    'utf8',
  ),
  oxc: readFileSync(
    join(REPOSITORY_ROOT, 'templates/npm-registry/pnpm11+-oxc/release.yml'),
    'utf8',
  ),
})
