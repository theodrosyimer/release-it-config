/** The project's CI, run on a change before it reaches `main`. */
export interface CiRunnerPort {
  /** Commits the files given as they stand, and runs the CI on that commit; the commit when it passed. */
  check: (paths: Array<string>, message: string) => string | undefined
  /** Moves `main` to a commit; false when `main` moved since the commit was made. */
  land: (commit: string) => boolean
}
