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

export class ProjectReleasedError {
  readonly _tag = 'ProjectReleasedError'
  readonly code = 'project-released'
  readonly problem = `${RELEASE_WORKFLOW_PATH} releases the project, and --ci-only is for one that is not released`
  readonly fix = `run the setup again without --ci-only to keep its release, or remove ${RELEASE_WORKFLOW_PATH} to stop it`
}

export class DestructiveActionError {
  readonly _tag = 'DestructiveActionError'
  readonly code = 'destructive-action'
  readonly paths: ReadonlyArray<string>
  readonly problem: string
  readonly fix: string

  constructor(paths: ReadonlyArray<string>) {
    this.paths = paths
    this.problem = `the project wrote its own CI workflow, which mine would replace: ${paths.join(', ')}`
    this.fix = [
      'release-it-config project setup --ci-only',
      ...paths.map((path) => `--allow-destructive ${path}`),
    ].join(' ')
  }
}

export type SetUpCiAloneError = ReleaseOptionError | ProjectReleasedError | DestructiveActionError
