/**
 * Pre-commit reach (prd.json fitness/delivery/continuous-integration/pre-commit-reach): verify:pre-commit reaches no end-to-end suite, no integration suite and no full mutation run, which CI runs: a commit gate that takes minutes is one people skip.
 */
import { z } from 'zod'

import { GATES, listNames } from '#/helpers/gate-scripts/gate-scripts'
import { judgeFiles } from '#/helpers/judge-files/judge-files'
import type { JudgedFile, JudgedInput, Judgement } from '#/helpers/judge-files/judge-files'
import { parseJson } from '#/helpers/parse-json/parse-json'
import type { AtRisk, CheckResult } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const PRE_COMMIT_REACH_RULES = [
  'delivery/continuous-integration/pre-commit-reach/slow-suite-reached',
  'delivery/continuous-integration/pre-commit-reach/pending-entry-fixed',
  'delivery/continuous-integration/pre-commit-reach/no-package-read',
] as const

type PreCommitReachRule = (typeof PRE_COMMIT_REACH_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (pre-commit-reach.decisions.json, checklist-characteristic).
 */
export const PRE_COMMIT_REACH_CHARACTERISTICS_BY_RULE = {
  'delivery/continuous-integration/pre-commit-reach/slow-suite-reached': [
    'delivery.continuous-integration',
  ],
  'delivery/continuous-integration/pre-commit-reach/pending-entry-fixed': [
    'delivery.continuous-integration',
  ],
  'delivery/continuous-integration/pre-commit-reach/no-package-read': [
    'delivery.continuous-integration',
  ],
} as const satisfies Record<PreCommitReachRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const PRE_COMMIT_REACH_INPUTS = [
  { input: 'the files it judges', emptyScenarios: ['A project with no package.json'] },
  { input: 'the pending list', emptyScenarios: ['Correct code'] },
] as const

export type PreCommitReachInput = JudgedInput<PreCommitReachRule>

// Where each failure sends its reader: the gate the rule comes from
const SEE_RULE =
  'packages/fitness/src/delivery/continuous-integration/pre-commit-reach/pre-commit-reach/pre-commit-reach.decisions.json, rule-source; When Mutation Testing Runs, "The two cadences"'

// What each rule that read nothing leaves in its notice
const NOTHING_READ = {
  'slow-suite-reached': 'the root declares no verify:pre-commit script',
} as const

type ContentRule = keyof typeof NOTHING_READ

const SLOW_SUITES = ['test:e2e', 'test:integration', 'test:mutation']

const manifestSchema = z.object({ scripts: z.record(z.string(), z.string()).default({}) })

type Reach = { readonly suite: string; readonly chain: string }

// The slow suites a script reaches, each with the scripts that lead to it
const findReached = (
  scripts: Readonly<Record<string, string>>,
  chain: ReadonlyArray<string>,
): Array<Reach> => {
  const command = scripts[chain.at(-1) ?? '']

  if (command === undefined) return []
  const names = listNames(command, [...new Set([...Object.keys(scripts), ...SLOW_SUITES])])

  return names.flatMap((name) => {
    if (SLOW_SUITES.includes(name)) return [{ suite: name, chain: chain.join(' → ') }]

    return chain.includes(name) || GATES.includes(name)
      ? []
      : findReached(scripts, [...chain, name])
  })
}

const judge = (sources: ReadonlyArray<JudgedFile>): Judgement<ContentRule> => {
  const gates = sources.flatMap(({ path, text }) => {
    const { scripts } = manifestSchema.parse(parseJson(text))

    return GATES.filter((gate) => scripts[gate] !== undefined).map((gate) => ({
      path,
      reached: findReached(scripts, [gate]),
    }))
  })

  return {
    breaches: gates.flatMap(({ path, reached }) =>
      reached.map(({ suite, chain }) => ({
        rule: 'slow-suite-reached',
        path,
        problem: `its commit gate reaches ${suite}, through ${chain}: each commit waits for a suite CI runs`,
        fix: `leave ${suite} to CI${suite === 'test:mutation' ? ', and run test:mutation:incremental' : ''}`,
        see: SEE_RULE,
      })),
    ),
    unread: gates.length > 0 ? [] : ['slow-suite-reached'],
  }
}

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkPreCommitReach = (input: PreCommitReachInput): CheckResult =>
  judgeFiles(
    {
      name: 'delivery/continuous-integration/pre-commit-reach',
      characteristicsByRule: PRE_COMMIT_REACH_CHARACTERISTICS_BY_RULE,
      nothingRead: NOTHING_READ,
      empty: {
        rule: 'no-package-read',
        problem: 'the check read no package.json: an empty read is a broken read',
      },
    },
    input,
    judge,
  )
