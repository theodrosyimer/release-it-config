/**
 * Arbitrary filter (prd.json fitness/delivery/verification/arbitrary-filter; candidates row PBT-2): no
 * fast-check arbitrary is filtered (owner, 2026-12-17: never, with no list), since an unsatisfiable
 * .filter hangs with no error (claim-verification property-based-testing, ledger L6), and distinct
 * values come from fc.uniqueArray (L44).
 */
import * as ts from 'typescript'

import { collectNodes } from '#/helpers/collect-nodes/collect-nodes'
import { getFastCheckNames } from '#/helpers/fast-check-names/fast-check-names'
import type { AtRisk, CheckResult, RuleBreach } from '#/runner/check/check'
import { createRuleFailure } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const ARBITRARY_FILTER_RULES = [
  'delivery/verification/arbitrary-filter/filtered-arbitrary',
  'delivery/verification/arbitrary-filter/pending-entry-fixed',
  'delivery/verification/arbitrary-filter/no-source-read',
] as const

type ArbitraryFilterRule = (typeof ARBITRARY_FILTER_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (arbitrary-filter.decisions.json, checklist-characteristic).
 */
export const ARBITRARY_FILTER_CHARACTERISTICS_BY_RULE = {
  'delivery/verification/arbitrary-filter/filtered-arbitrary': ['delivery.verification'],
  'delivery/verification/arbitrary-filter/pending-entry-fixed': ['delivery.verification'],
  'delivery/verification/arbitrary-filter/no-source-read': ['delivery.verification'],
} as const satisfies Record<ArbitraryFilterRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const ARBITRARY_FILTER_INPUTS = [
  { input: 'the source files', emptyScenarios: ['A project with no source'] },
  { input: 'the pending list', emptyScenarios: ['Arbitraries built without a filter'] },
] as const

/** A source file of the project, its path from the project's root. */
export type ArbitraryFilterSource = { readonly path: string; readonly text: string }

/** A failure a project lists until it is fixed: matched by its rule and its path, never its text. */
export type PendingEntry = { readonly rule: ArbitraryFilterRule; readonly path: string }

export type ArbitraryFilterInput = {
  readonly sources: ReadonlyArray<ArbitraryFilterSource>
  readonly pending: ReadonlyArray<PendingEntry>
}

// Where each failure sends its reader: the note's section and the probe that settled the claim
const SEE_RULE =
  'Property-Based Testing in TypeScript, §4.2; claim-verification property-based-testing/probes/04-filter-hang.mjs'

// A failure of this check before the characteristics its rule puts at risk are added
type Breach = RuleBreach<ArbitraryFilterRule>

// The name a chain of calls and members starts from: fc in fc.string().map(trim)
const getRoot = (expression: ts.Expression): ts.Expression => {
  if (ts.isCallExpression(expression)) return getRoot(expression.expression)

  return ts.isPropertyAccessExpression(expression) ? getRoot(expression.expression) : expression
}

// An arbitrary: a chain from fast-check, or a value named as one (bookingStateArbitrary)
const isArbitrary = (expression: ts.Expression, fastCheck: ReadonlyArray<string>): boolean => {
  const root = getRoot(expression)

  if (ts.isIdentifier(root) && fastCheck.includes(root.text)) return true

  return ts.isIdentifier(expression) && expression.text.endsWith('Arbitrary')
}

// A source file parsed once, with the names it gives fast-check
type ParsedSource = {
  readonly path: string
  readonly file: ts.SourceFile
  readonly fastCheck: ReadonlyArray<string>
}

const parseSource = ({ path, text }: ArbitraryFilterSource): ParsedSource => {
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true)

  return { path, file, fastCheck: getFastCheckNames(file) }
}

// One breach per .filter called on an arbitrary
const getBreaches = ({ path, file, fastCheck }: ParsedSource): Array<Breach> =>
  collectNodes(file)
    .filter(
      (node): node is ts.CallExpression & { expression: ts.PropertyAccessExpression } =>
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === 'filter' &&
        isArbitrary(node.expression.expression, fastCheck),
    )
    .map((call) => ({
      rule: 'delivery/verification/arbitrary-filter/filtered-arbitrary',
      path,
      problem: `the arbitrary filtered on line ${String(file.getLineAndCharacterOfPosition(call.getStart(file)).line + 1)} hangs with no error when its filter keeps nothing`,
      fix: 'build the values the filter kept from a constrained arbitrary, or draw distinct values with fc.uniqueArray',
      see: SEE_RULE,
    }))

// A pending entry matches a failure by its rule and its path, never by the problem's text
const isListed = (breach: Breach, entry: PendingEntry): boolean =>
  breach.rule === entry.rule && breach.path === entry.path

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkArbitraryFilter = (input: ArbitraryFilterInput): CheckResult => {
  // A scan that reads no source file has missed the project rather than proven it clean
  if (input.sources.length === 0)
    return {
      failures: [
        createRuleFailure(ARBITRARY_FILTER_CHARACTERISTICS_BY_RULE, {
          rule: 'delivery/verification/arbitrary-filter/no-source-read',
          path: '.',
          problem: 'the check read no source file: an empty read is a broken read',
          see: 'fitness-functions reference, §6.2, silent passes on empty matches',
        }),
      ],
      notices: [],
    }
  const sources = input.sources.map(parseSource)
  const breaches = sources.flatMap(getBreaches)
  const unlisted = breaches.filter(
    (breach) => !input.pending.some((entry) => isListed(breach, entry)),
  )
  const fixed = input.pending
    .filter((entry) => !breaches.some((breach) => isListed(breach, entry)))
    .map(({ path }): Breach => ({
      rule: 'delivery/verification/arbitrary-filter/pending-entry-fixed',
      path,
      problem: 'it is listed as pending and no longer fails',
      fix: 'remove it from the pending list',
      see: 'rules/new-convention-ships-with-its-check.md',
    }))

  return {
    failures: [...unlisted, ...fixed].map((breach) =>
      createRuleFailure(ARBITRARY_FILTER_CHARACTERISTICS_BY_RULE, breach),
    ),
    // A rule that read nothing leaves a notice, never a failure
    notices: sources.some(({ fastCheck }) => fastCheck.length > 0)
      ? []
      : [
          {
            rule: 'delivery/verification/arbitrary-filter/filtered-arbitrary',
            path: '.',
            message: 'the rule read nothing: no source imports fast-check',
          },
        ],
  }
}
