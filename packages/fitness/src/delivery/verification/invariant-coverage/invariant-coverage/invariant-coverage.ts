/**
 * Invariant coverage (prd.json fitness/delivery/verification/invariant-coverage): every
 * declared-invariant property test, the {fold}.property.test.ts beside a fold in a context's
 * domain/, calls fast-check's statistics, so a decide that refuses everything, which passes the
 * property without testing anything, shows in its numbers.
 */
import { basename, dirname } from 'node:path'

import * as ts from 'typescript'

import { collectNodes } from '#/helpers/collect-nodes/collect-nodes'
import type { AtRisk, CheckResult, RuleBreach } from '#/runner/check/check'
import { createRuleFailure } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const INVARIANT_COVERAGE_RULES = [
  'delivery/verification/invariant-coverage/invariant-coverage-unshown',
  'delivery/verification/invariant-coverage/pending-entry-fixed',
  'delivery/verification/invariant-coverage/no-source-read',
] as const

type InvariantCoverageRule = (typeof INVARIANT_COVERAGE_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (invariant-coverage.decisions.json, checklist-characteristic).
 */
export const INVARIANT_COVERAGE_CHARACTERISTICS_BY_RULE = {
  'delivery/verification/invariant-coverage/invariant-coverage-unshown': ['delivery.verification'],
  'delivery/verification/invariant-coverage/pending-entry-fixed': ['delivery.verification'],
  'delivery/verification/invariant-coverage/no-source-read': ['delivery.verification'],
} as const satisfies Record<InvariantCoverageRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const INVARIANT_COVERAGE_INPUTS = [
  { input: 'the source files', emptyScenarios: ['A project with no source'] },
  { input: 'the pending list', emptyScenarios: ['Invariant properties that show their coverage'] },
] as const

/** A source file of the project, its path from the project's root. */
export type InvariantCoverageSource = { readonly path: string; readonly text: string }

/** A failure a project lists until it is fixed: matched by its rule and its path, never its text. */
export type PendingEntry = { readonly rule: InvariantCoverageRule; readonly path: string }

export type InvariantCoverageInput = {
  readonly sources: ReadonlyArray<InvariantCoverageSource>
  readonly pending: ReadonlyArray<PendingEntry>
}

// Where each failure sends its reader: the note's rules and the claim they rest on
const SEE_RULE =
  'Property-Based Testing in TypeScript, §5.13, Declared invariants — the property behind each prd.json invariant'

// A failure of this check before the characteristics its rule puts at risk are added
type Breach = RuleBreach<InvariantCoverageRule>

// Whether a source is a declared-invariant property test: a property test directly in domain/
const isInvariantProperty = (path: string): boolean =>
  path.endsWith('.property.test.ts') && basename(dirname(path)) === 'domain'

// Whether a source calls fast-check's statistics
const callsStatistics = ({ path, text }: InvariantCoverageSource): boolean =>
  collectNodes(ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true)).some(
    (node) => ts.isCallExpression(node) && node.expression.getText() === 'fc.statistics',
  )

// The breach of a declared-invariant property test that shows no statistics
const getBreaches = (source: InvariantCoverageSource): Array<Breach> =>
  isInvariantProperty(source.path) && !callsStatistics(source)
    ? [
        {
          rule: 'delivery/verification/invariant-coverage/invariant-coverage-unshown',
          path: source.path,
          problem:
            'it tests a declared invariant and shows no statistics of what it drew: a decide that refuses everything passes it without testing anything',
          fix: 'call fc.statistics on the drawn states, so the guarded case, and the second request on it, show as common',
          see: SEE_RULE,
        },
      ]
    : []

// A pending entry matches a failure by its rule and its path, never by the problem's text
const isListed = (breach: Breach, entry: PendingEntry): boolean =>
  breach.rule === entry.rule && breach.path === entry.path

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkInvariantCoverage = (input: InvariantCoverageInput): CheckResult => {
  // A function that read nothing at all fails: an empty read is a broken read (§6.2)
  if (input.sources.length === 0)
    return {
      failures: [
        createRuleFailure(INVARIANT_COVERAGE_CHARACTERISTICS_BY_RULE, {
          rule: 'delivery/verification/invariant-coverage/no-source-read',
          path: '.',
          problem: 'the check read no source file: an empty read is a broken read',
          see: 'fitness-functions reference, §6.2, silent passes on empty matches',
        }),
      ],
      notices: [],
    }

  const breaches = input.sources.flatMap(getBreaches)
  const unlisted = breaches.filter(
    (breach) => !input.pending.some((entry) => isListed(breach, entry)),
  )
  const fixed = input.pending
    .filter((entry) => !breaches.some((breach) => isListed(breach, entry)))
    .map(({ path }): Breach => ({
      rule: 'delivery/verification/invariant-coverage/pending-entry-fixed',
      path,
      problem: 'it is listed as pending and no longer fails',
      fix: 'remove it from the pending list',
      see: 'rules/new-convention-ships-with-its-check.md',
    }))

  return {
    failures: [...unlisted, ...fixed].map((breach) =>
      createRuleFailure(INVARIANT_COVERAGE_CHARACTERISTICS_BY_RULE, breach),
    ),
    // A rule that read nothing leaves a notice, never a failure
    notices: input.sources.some(({ path }) => isInvariantProperty(path))
      ? []
      : [
          {
            rule: 'delivery/verification/invariant-coverage/invariant-coverage-unshown',
            path: '.',
            message: 'the rule read nothing: no source is a declared-invariant property test',
          },
        ],
  }
}
