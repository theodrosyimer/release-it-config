/**
 * A run of the project's functions as `fitness project check` answers it (prd.json
 * fitness/runner/command-line, scoped-run and pending-alert): its result when it passes, the error
 * `fitness-broken`, holding its failures and its notices, when it does not. Either way, what the
 * pending alert says comes before every other notice.
 */
import { getFailureLine, getNoticeLine } from '@thyi/command-line'

import { compareCodeUnits } from '#/helpers/compare-code-units/compare-code-units'
import type { Notice } from '#/runner/check/check'
import type { FitnessAnswer } from '#/runner/command-line/command-line-answer'
import type { RunResult } from '#/runner/run-checks/run-checks'

type Scope = NonNullable<RunResult['scope']>

// What a scoped run left unchecked, and the run that gives the verdict
const getScopeText = ({ folders, function: only }: Scope): string => {
  const names = [...(folders ?? []), only].filter((value) => value !== undefined).join(' ')
  const unchecked = folders === undefined ? '' : ': what depends on these folders was not checked'

  return `${names}: a scoped run is not the verdict${unchecked}; run fitness project check without --scope, --changed and --function before committing`
}

// A run that fails answers an error, which holds no scope: a notice says what a scoped one read
const getScopeNotices = (scope: Scope | undefined): Array<Notice> =>
  scope === undefined
    ? []
    : [{ rule: 'runner/scoped-run/not-the-verdict', path: '.', message: getScopeText(scope) }]

// The text for a person of a run that passes: in a scoped run, that it is not the verdict; then
// each notice, then each failure, a relevant function's, one line each
const toText = ({ failures, notices, scope }: RunResult): Array<string> => [
  ...(scope === undefined ? [] : [`scope: ${getScopeText(scope)}`]),
  ...notices.map(getNoticeLine),
  ...failures.map(getFailureLine),
]

const byRuleThenPath = (first: Notice, second: Notice): number =>
  compareCodeUnits(first.rule, second.rule) || compareCodeUnits(first.path, second.path)

/**
 * The answer of a run.
 *
 * @param run - Its result.
 * @param alert - The notices of the listed failures, in the order they are read.
 */
export const answerRun = (run: RunResult, alert: ReadonlyArray<Notice>): FitnessAnswer => {
  const { failures, notices, scope } = run

  if (run.passed) {
    const result = { ...run, notices: [...alert, ...notices] }

    return { _tag: 'Done', value: result, text: toText(result) }
  }
  const error = {
    code: 'fitness-broken',
    problem: `the run does not pass, its failures: ${failures.length}`,
    fix: 'do the fix of each failure, or what its see says',
    failures,
    notices: [...alert, ...[...getScopeNotices(scope), ...notices].toSorted(byRuleThenPath)],
  } as const

  // Stopped, never Refused: a command line sorts the notices of a fault it refuses with, which would
  // put the count of the listed failures among the others
  return {
    _tag: 'Stopped',
    value: { error },
    text: [
      `${error.code}: ${error.problem}. Fix: ${error.fix}.`,
      ...error.failures.map(getFailureLine),
      ...error.notices.map(getNoticeLine),
    ],
  }
}
