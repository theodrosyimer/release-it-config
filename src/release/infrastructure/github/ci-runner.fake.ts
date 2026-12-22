/** The CI for the scenarios: its verdicts are set by the test, the files of each commit are kept. */
import type { CiRunnerPort } from '#/release/domain/ci-runner.port'
import type { ProjectPort } from '#/release/domain/project.port'

export class CiRunnerFake implements CiRunnerPort {
  readonly project: ProjectPort
  /** What each run answers, in order; true once there is none left. */
  verdictsToReturn: Array<boolean> = []
  landToReturn = true
  /** Each commit's files, by path; the commit is its place in the list. */
  commits: Array<Record<string, string | undefined>> = []
  /** The files of the commit `main` was moved to. */
  landed: Record<string, string | undefined> | undefined

  constructor(project: ProjectPort) {
    this.project = project
  }

  check(paths: Array<string>): string | undefined {
    this.commits.push(Object.fromEntries(paths.map((path) => [path, this.project.readText(path)])))

    return (this.verdictsToReturn.shift() ?? true) ? String(this.commits.length - 1) : undefined
  }

  land(commit: string): boolean {
    this.landed = this.landToReturn ? this.commits[Number(commit)] : undefined

    return this.landToReturn
  }
}
