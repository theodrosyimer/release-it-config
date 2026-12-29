/**
 * A function's failures with its pending list applied (prd.json fitness/helpers/apply-pending-list;
 * AGENTS.md, "A pending list matches a failure's rule and path, never its text"): a listed failure
 * is skipped, an entry that matches no failure is reported, so the list only shrinks, and a rule a
 * failure stopped says so on every run, so a list never hides a rule that did not run.
 */
import { basename, dirname } from 'node:path'

import { isInScope } from '#/helpers/is-in-scope/is-in-scope'
import type { CheckResult, Failure, Notice } from '#/runner/check/check'

/** A failure a project lists until it is fixed: matched by its rule and its path, never its text. */
export type ListedEntry = { readonly rule: string; readonly path: string }

/**
 * A rule a failure kept from running, the folder it did not run for, `.` for the project, or the Vitest
 * configuration that runs that folder's tests.
 */
export type StoppedRule = {
  readonly rule: string
  readonly path: string
  readonly by: Pick<Failure, 'path' | 'problem'>
}

// How the notice of a stopped rule starts, which no other notice does
const DID_NOT_RUN = 'the rule did not run: '

// Whether an entry is where a rule did not run: a Vitest configuration stands for its folder
const isWhereStopped = (path: string, entry: ListedEntry): boolean =>
  isInScope([basename(path).startsWith('vitest.config.') ? dirname(path) : path], entry.path)

/**
 * Whether a function's notices say that the rule of an entry did not run where the entry is, so
 * nothing says it is fixed.
 *
 * @param notices - What the function reports.
 * @param entry - An entry of its pending list.
 */
export const isRuleStopped = (notices: ReadonlyArray<Notice>, entry: ListedEntry): boolean =>
  notices.some(
    ({ rule, path, message }) =>
      rule === entry.rule && message.startsWith(DID_NOT_RUN) && isWhereStopped(path, entry),
  )

/**
 * What a run reports once a function's pending list is applied.
 *
 * @param failures - Every failure the function found.
 * @param pending - The entries of its pending list.
 * @param createFixedFailure - The function's failure for an entry that no longer fails, by path.
 * @param stopped - The rules one of these failures kept from running.
 */
export const applyPendingList = (
  failures: ReadonlyArray<Failure>,
  pending: ReadonlyArray<ListedEntry>,
  createFixedFailure: (path: string) => Failure,
  stopped: ReadonlyArray<StoppedRule> = [],
): CheckResult => {
  const isListed = (failure: Failure, entry: ListedEntry): boolean =>
    failure.rule === entry.rule && failure.path === entry.path
  const unlisted = failures.filter((failure) => !pending.some((entry) => isListed(failure, entry)))
  // A rule that did not run says of no entry that it is fixed
  const isUnread = (entry: ListedEntry): boolean =>
    stopped.some(({ rule, path }) => rule === entry.rule && isWhereStopped(path, entry))
  const fixed = pending
    .filter((entry) => !isUnread(entry) && !failures.some((failure) => isListed(failure, entry)))
    .map(({ path }) => createFixedFailure(path))
  const notices = stopped.map(({ rule, path, by }) => ({
    rule,
    path,
    message: `${DID_NOT_RUN}${by.path}, ${by.problem}`,
  }))

  return { failures: [...unlisted, ...fixed], notices }
}
