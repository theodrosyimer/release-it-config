/**
 * What `release-it-config project setup --ci-only` refuses, beside what every setup refuses: each
 * writes nothing, and is a fault the command line answers.
 */
import { RELEASE_WORKFLOW_PATH } from '#/release/contracts/project-layout'

/** A call no run can do: `usage`, as for any other call the command line cannot read. */
export class ReleaseOptionError {
  readonly _tag = 'ReleaseOptionError'
  readonly code = 'usage'
  readonly problem: string
  readonly fix =
    'run release-it-config project setup --ci-only, or leave --ci-only out to release the project'

  constructor(option: string) {
    this.problem = `--ci-only sets up a CI with no release, and ${option} is about a release: one run takes one of them`
  }
}

export class NoPackageJsonError {
  readonly _tag = 'NoPackageJsonError'
  readonly code = 'no-package-json'
  readonly problem = 'the folder has no package.json'
  readonly fix = 'run the setup at the root of a Node project'
}

export class ProjectReleasedError {
  readonly _tag = 'ProjectReleasedError'
  readonly code = 'project-released'
  readonly problem = `${RELEASE_WORKFLOW_PATH} releases the project, and --ci-only is for one that is not released`
  readonly fix = `run the setup again without --ci-only to keep its release, or remove ${RELEASE_WORKFLOW_PATH} to stop it`
}

/** What the run would replace or remove, that the setup did not write: its place, and why. */
export type Loss = { path: string; reason: string }

const describeLosses = (losses: ReadonlyArray<Loss>): string =>
  [...new Set(losses.map(({ reason }) => reason))]
    .map((reason) => {
      const paths = losses.filter((loss) => loss.reason === reason).map(({ path }) => path)

      return `${reason}: ${paths.join(', ')}`
    })
    .join('; ')

/** A word as a shell reads it back whole, so the fix runs as written: quoted only when it must be. */
const quoteForShell = (word: string): string =>
  /^[\w@.:/#-]+$/.test(word) ? word : `'${word.replaceAll("'", String.raw`'\''`)}'`

export class DestructiveActionError {
  readonly _tag = 'DestructiveActionError'
  readonly code = 'destructive-action'
  readonly paths: ReadonlyArray<string>
  readonly problem: string
  readonly fix: string

  constructor(losses: ReadonlyArray<Loss>) {
    this.paths = losses.map(({ path }) => path)
    this.problem = describeLosses(losses)
    this.fix = [
      'release-it-config project setup --ci-only',
      ...this.paths.map((path) => `--allow-destructive ${quoteForShell(path)}`),
    ].join(' ')
  }
}

export type SetUpCiAloneError =
  | ReleaseOptionError
  | NoPackageJsonError
  | ProjectReleasedError
  | DestructiveActionError
