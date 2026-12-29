/**
 * A project in a scratch folder, its files given by path: what a scenario's Given holds. Each test
 * makes its own and removes it.
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { stripRepositoryVariables } from '#/release/infrastructure/git/strip-repository-variables'
import { NodeProject } from '#/release/infrastructure/project/node-project'

export type ScratchProject = {
  root: string
  project: NodeProject
  /** Commits every file of the folder's git repository, made when it has none. */
  commit: (message: string) => void
  /** Makes the folder a git repository with one commit, tagged with the tag given. */
  tag: (tag: string) => void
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
