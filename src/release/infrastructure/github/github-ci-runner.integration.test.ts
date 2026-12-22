/**
 * The CI runner on a real git repository and its bare origin, with a `gh` that answers what GitHub
 * would and keeps the words it was given.
 */
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { stripRepositoryVariables } from '#/release/infrastructure/git/strip-repository-variables'
import { GitHubCiRunner } from '#/release/infrastructure/github/github-ci-runner'

const FILE = 'pnpm-workspace.yaml'

afterEach(() => {
  vi.unstubAllEnvs()
})

const git = (root: string, ...words: Array<string>): string =>
  execFileSync('git', words, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    env: stripRepositoryVariables(process.env),
  }).trim()

/** A clone of a bare origin whose main holds one commit, and a `gh` whose run list is the one given. */
const createClone = (runs: ReadonlyArray<object>) => {
  const folder = mkdtempDisposableSync(join(tmpdir(), 'release-it-config-ci-'))
  const origin = join(folder.path, 'origin.git')
  const clone = join(folder.path, 'clone')
  git(folder.path, 'init', '--quiet', '--bare', '--initial-branch=main', origin)
  git(folder.path, 'clone', '--quiet', origin, clone)

  for (const [key, value] of [
    ['user.name', 'scratch'],
    ['user.email', 'scratch@example.invalid'],
    ['commit.gpgsign', 'false'],
  ] as const)
    git(clone, 'config', key, value)
  git(clone, 'switch', '--quiet', '--create', 'main')
  writeFileSync(join(clone, FILE), 'first\n')
  git(clone, 'add', '--all')
  git(clone, 'commit', '--quiet', '--message=feat: first')
  git(clone, 'push', '--quiet', '--set-upstream', 'origin', 'main')
  const words = join(folder.path, 'words.txt')
  writeFileSync(join(folder.path, 'runs.json'), JSON.stringify(runs))
  writeFileSync(
    join(folder.path, 'gh'),
    `#!/bin/sh\necho "$@" >> '${words}'\n[ "$1" = run ] && cat '${join(folder.path, 'runs.json')}'\nexit 0\n`,
  )
  chmodSync(join(folder.path, 'gh'), 0o755)
  vi.stubEnv('PATH', [folder.path, process.env['PATH']].join(delimiter))

  return {
    clone,
    origin,
    readWords: () => (existsSync(words) ? readFileSync(words, 'utf8').trim().split('\n') : []),
    [Symbol.dispose]: () => folder.remove(),
  }
}

const PASSED = [{ status: 'completed', conclusion: 'success' }]

const FAILED = [{ status: 'completed', conclusion: 'failure' }]

describe('release-it-config/release/fix-vulnerabilities', () => {
  describe('Scenario: The fixes pass the CI', () => {
    it('starts the CI on a branch holding the commit, then moves main to that same commit', () => {
      using fixture = createClone(PASSED)
      const { clone, origin, readWords } = fixture
      const runner = new GitHubCiRunner(clone, 1)
      writeFileSync(join(clone, FILE), 'fixed\n')

      const commit = runner.check([FILE], 'chore(deps): fix') ?? 'none'
      const mainBefore = git(origin, 'log', '--format=%s', 'main')
      const landed = runner.land(commit)

      expect({
        mainBefore,
        landed,
        main: git(origin, 'rev-parse', 'main'),
        text: git(origin, 'show', `main:${FILE}`),
        words: readWords(),
      }).toStrictEqual({
        mainBefore: 'feat: first',
        landed: true,
        main: commit,
        text: 'fixed',
        words: [
          'workflow run main.yml --ref vulnerability-fix',
          `run list --workflow main.yml --commit ${commit} --json status,conclusion`,
        ],
      })
    })
  })

  describe('Scenario: One fix breaks the CI', () => {
    it('answers no commit for a run that failed, and makes the next one on main', () => {
      using fixture = createClone(FAILED)
      const { clone, origin } = fixture
      const runner = new GitHubCiRunner(clone, 1)
      writeFileSync(join(clone, FILE), 'broken\n')
      const failed = runner.check([FILE], 'chore(deps): broken')
      writeFileSync(join(clone, FILE), 'other\n')

      runner.check([FILE], 'chore(deps): other')

      expect({
        failed,
        branch: git(origin, 'log', '--format=%s', 'vulnerability-fix').split('\n'),
      }).toStrictEqual({ failed: undefined, branch: ['chore(deps): other', 'feat: first'] })
    })
  })

  describe('Scenario: main moved while the CI ran', () => {
    it('pushes nothing over the commit that reached main meanwhile', () => {
      using fixture = createClone(PASSED)
      const { clone, origin } = fixture
      const runner = new GitHubCiRunner(clone, 1)
      writeFileSync(join(clone, FILE), 'fixed\n')
      const commit = runner.check([FILE], 'chore(deps): fix') ?? 'none'
      const other = `${clone}-other`
      git(clone, 'clone', '--quiet', origin, other)
      git(
        other,
        '-c',
        'user.name=other',
        '-c',
        'user.email=other@example.invalid',
        '-c',
        'commit.gpgsign=false',
        'commit',
        '--quiet',
        '--allow-empty',
        '--message=feat: meanwhile',
      )
      git(other, 'push', '--quiet', 'origin', 'main')

      const landed = runner.land(commit)

      expect({ landed, last: git(origin, 'log', '-1', '--format=%s', 'main') }).toStrictEqual({
        landed: false,
        last: 'feat: meanwhile',
      })
    })
  })
})
