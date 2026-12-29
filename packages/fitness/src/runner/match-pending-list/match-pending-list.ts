/**
 * The one place that matches a function's failures with its pending list (prd.json
 * fitness/runner/pending-alert, its first guarantee), and leaves out what it finds in a third-party
 * folder (third-party-folders). It hands the listed failures on to the run, which tells them. The function is run without its list, so it reports every failure it
 * finds and can hide none the list names; it is asked again, with the list, only when an entry matches
 * no failure, since it alone knows which of its rules did not run.
 */
import type { ListedEntry } from '#/helpers/apply-pending-list/apply-pending-list'
import { isRuleStopped } from '#/helpers/apply-pending-list/apply-pending-list'
import { isInScope } from '#/helpers/is-in-scope/is-in-scope'
import { isLeftOut } from '#/helpers/left-out-folders/left-out-folders'
import { resolveFrom } from '#/helpers/resolve-modules/resolve-modules'
import type { Check, CheckResult, Failure } from '#/runner/check/check'
import { getPendingListPath } from '#/runner/fitness-config/fitness-config'
import type { FunctionName } from '#/runner/fitness-config/fitness-config'
import { readPendingList } from '#/runner/read-pending-list/read-pending-list'
import type { PendingEntry } from '#/runner/read-pending-list/read-pending-list'

/** What a function is run with. */
export type FunctionInput<Rule extends string> = {
  readonly root: string
  /** The entries it leaves out of its failures: none, but when it is asked which of them are fixed. */
  readonly pending: ReadonlyArray<PendingEntry<Rule>>
  /** Every entry of its list, for a function that reads more when a failure is not known yet. */
  readonly known: ReadonlyArray<PendingEntry<Rule>>
  /** The packages it applies to, when the run computed them. */
  readonly packages?: ReadonlyArray<string>
}

/** A function loaded: its rules, which its list's entries name, and its check. */
export type LoadedFunction<Rule extends string> = {
  readonly rules: ReadonlyArray<Rule>
  readonly check: (input: FunctionInput<Rule>) => CheckResult | Promise<CheckResult>
}

/** The run of a function whose failures are matched with its list: only `matchPendingList` makes one. */
export type MatchedRun = { readonly _tag: 'MatchedRun'; readonly run: Check['run'] }

/** The run of a function a scoped run leaves to the full one: it reads nothing, its list included. */
export const LEFT_TO_THE_FULL_RUN: MatchedRun = {
  _tag: 'MatchedRun',
  run: () => Promise.resolve({ failures: [], notices: [] }),
}

const isListed = (failure: Failure, entry: ListedEntry): boolean =>
  failure.rule === entry.rule && failure.path === entry.path

/**
 * The run of a function, its failures matched with its pending list.
 *
 * @param name - The function.
 * @param scope - A scoped run's folders: an entry outside them names a file it does not read.
 * @param load - Loads the function when it runs: a copy may hold only the ones its project needs.
 */
export const matchPendingList = <Name extends FunctionName, Rule extends `${Name}/${string}`>(
  name: Name,
  scope: ReadonlyArray<string> | undefined,
  load: () => Promise<LoadedFunction<Rule>>,
): MatchedRun => ({
  _tag: 'MatchedRun',
  run: async (root, packages) => {
    const { rules, check } = await load()
    const { entries, failures: listFailures } = readPendingList(
      root,
      getPendingListPath(name),
      name,
      rules,
    )

    const runWith = async (pending: ReadonlyArray<PendingEntry<Rule>>): Promise<CheckResult> => {
      const { failures, notices } = await resolveFrom(root, async () =>
        check({ root, pending, known: entries, ...(packages !== undefined && { packages }) }),
      )
      const isKept = ({ rule, path }: { readonly rule: string; readonly path: string }): boolean =>
        rule === `${name}/pending-entry-fixed` || !isLeftOut(root, path)

      return { failures: failures.filter(isKept), notices: notices.filter(isKept) }
    }
    const found = await runWith([])
    // An entry outside the scope names a file the run did not read
    const isMatched = (entry: ListedEntry): boolean =>
      !isInScope(scope, entry.path) || found.failures.some((failure) => isListed(failure, entry))
    const { failures, notices } = entries.every(isMatched)
      ? {
          failures: found.failures.filter(
            (failure) => !entries.some((entry) => isListed(failure, entry)),
          ),
          notices: found.notices,
        }
      : await runWith(entries)

    // A list that cannot be read is reported beside the function's own failures
    if (listFailures.length > 0) return { failures: [...listFailures, ...failures], notices }

    // The function says which paths hold a fixed entry; its own failures, which entry of a path it is
    const fixedPaths = new Set(
      failures.filter(({ rule }) => rule === `${name}/pending-entry-fixed`).map(({ path }) => path),
    )

    const unmatched = entries.filter((entry) => !isMatched(entry))
    const list = {
      listed: found.failures.filter((failure) => entries.some((entry) => isListed(failure, entry))),
      fixed: unmatched.filter(
        (entry) => fixedPaths.has(entry.path) && !isRuleStopped(notices, entry),
      ),
      stopped: unmatched.filter((entry) => isRuleStopped(notices, entry)),
    }

    return { failures, notices, list }
  },
})
