/**
 * The project's CI on GitHub, from a workflow: a commit goes to a branch of its own, whose CI run is
 * started by hand, since a push made with the workflow's own token starts none, and `workflow_dispatch`
 * is what that token may start (docs.github.com, "GITHUB_TOKEN", read 2026-12-22). `main` then moves to
 * the commit the CI passed, by a push that is never forced.
 */
import { spawnSync } from 'node:child_process'
import { basename } from 'node:path'

import { z } from 'zod'

import { CI_WORKFLOW_PATH } from '#/release/contracts/project-layout'
import type { CiRunnerPort } from '#/release/domain/ci-runner.port'
import { stripRepositoryVariables } from '#/release/infrastructure/git/strip-repository-variables'

const BRANCH = 'vulnerability-fix'

const CI_WORKFLOW = basename(CI_WORKFLOW_PATH)

/** Half an hour of asking, past every CI budget: a run still going then has not passed. */
const QUESTIONS = 120

const FIFTEEN_SECONDS = 15_000

const runsSchema = z.array(z.object({ status: z.string(), conclusion: z.string() }))

const wait = (milliseconds: number): void => {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds)
}

export class GitHubCiRunner implements CiRunnerPort {
  readonly root: string
  readonly interval: number

  constructor(root: string, interval = FIFTEEN_SECONDS) {
    this.root = root
    this.interval = interval
  }

  check(paths: Array<string>, message: string): string | undefined {
    // Each commit sits on main's own, never on the one before it, which the CI failed
    this.run('git', ['reset', '--quiet', '--soft', 'origin/main'])
    this.run('git', ['add', '--', ...paths])
    this.run('git', ['commit', '--quiet', `--message=${message}`])
    const commit = this.run('git', ['rev-parse', 'HEAD'])
    this.run('git', ['push', '--quiet', '--force', 'origin', `HEAD:refs/heads/${BRANCH}`])
    this.run('gh', ['workflow', 'run', CI_WORKFLOW, '--ref', BRANCH])

    return this.hasPassed(commit) ? commit : undefined
  }

  land(commit: string): boolean {
    const { status, stderr } = this.spawn('git', ['push', 'origin', `${commit}:refs/heads/main`])

    if (status === 0) return true

    if (stderr.includes('[rejected]')) return false
    throw new Error(`git push to main failed: ${stderr.trim()}`)
  }

  /** Whether the commit's CI run passed, asked until it is over. */
  hasPassed(commit: string): boolean {
    for (let question = 0; question < QUESTIONS; question += 1) {
      const words = ['--workflow', CI_WORKFLOW, '--commit', commit, '--json', 'status,conclusion']
      const [run] = runsSchema.parse(JSON.parse(this.run('gh', ['run', 'list', ...words])))

      if (run?.status === 'completed') return run.conclusion === 'success'
      wait(this.interval)
    }

    return false
  }

  /** What a command prints, trimmed; one that fails is an error, and the run is red. */
  run(command: string, words: Array<string>): string {
    const { status, stdout, stderr } = this.spawn(command, words)

    if (status === 0) return stdout.trim()
    throw new Error(`${command} ${words.join(' ')} failed: ${stderr.trim()}`)
  }

  spawn(command: string, words: Array<string>) {
    return spawnSync(command, words, {
      cwd: this.root,
      encoding: 'utf8',
      env: stripRepositoryVariables(process.env),
    })
  }
}
