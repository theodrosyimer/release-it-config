/**
 * A function's failures with its pending list applied (AGENTS.md, "A pending list matches a
 * failure's rule and path, never its text"): a listed failure is skipped, and an entry that matches
 * no failure is reported, so the list only shrinks.
 */
import type { Failure } from '#/runner/check/check'

/** A failure a project lists until it is fixed: matched by its rule and its path, never its text. */
export type ListedEntry = { readonly rule: string; readonly path: string }

/**
 * The failures a run reports once its pending list is applied.
 *
 * @param failures - Every failure the function found.
 * @param pending - The entries of its pending list.
 * @param createFixedFailure - The function's failure for an entry that no longer fails, by path.
 */
export const applyPendingList = (
  failures: ReadonlyArray<Failure>,
  pending: ReadonlyArray<ListedEntry>,
  createFixedFailure: (path: string) => Failure,
): Array<Failure> => {
  const isListed = (failure: Failure, entry: ListedEntry): boolean =>
    failure.rule === entry.rule && failure.path === entry.path
  const unlisted = failures.filter((failure) => !pending.some((entry) => isListed(failure, entry)))
  const fixed = pending
    .filter((entry) => !failures.some((failure) => isListed(failure, entry)))
    .map(({ path }) => createFixedFailure(path))

  return [...unlisted, ...fixed]
}
