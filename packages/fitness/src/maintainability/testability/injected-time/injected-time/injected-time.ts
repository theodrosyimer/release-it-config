/**
 * Injected time (prd.json fitness/maintainability/testability/injected-time): Only an adapter of the clock or timer port reads the clock or starts a timer (owner, 2026-12-20: time and timers are always injected at the orchestration or application layer): no Temporal.Now, Date, setTimeout or setInterval in a context home's core, domain or slice code.
 */
import * as ts from 'typescript'

import { collectNodes } from '#/helpers/collect-nodes/collect-nodes'
import type { AtRisk, CheckResult, RuleBreach } from '#/runner/check/check'
import { createRuleFailure } from '#/runner/check/check'
import { findContext, getContextHomes } from '#/runner/project-contexts/project-contexts'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const INJECTED_TIME_RULES = [
  'maintainability/testability/injected-time/time-not-injected',
  'maintainability/testability/injected-time/pending-entry-fixed',
  'maintainability/testability/injected-time/no-source-read',
] as const

type InjectedTimeRule = (typeof INJECTED_TIME_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (injected-time.decisions.json, checklist-characteristic).
 */
export const INJECTED_TIME_CHARACTERISTICS_BY_RULE = {
  'maintainability/testability/injected-time/time-not-injected': [
    'maintainability.testability',
    'delivery.verification',
  ],
  'maintainability/testability/injected-time/pending-entry-fixed': ['maintainability.testability'],
  'maintainability/testability/injected-time/no-source-read': ['maintainability.testability'],
} as const satisfies Record<InjectedTimeRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const INJECTED_TIME_INPUTS = [
  { input: 'the source files', emptyScenarios: ['A project with no source'] },
  { input: 'the pending list', emptyScenarios: ['Code that takes time from its port'] },
] as const

/** A source file of the project, its path from the project's root. */
export type InjectedTimeSource = { readonly path: string; readonly text: string }

/** A failure a project lists until it is fixed: matched by its rule and its path, never its text. */
export type PendingEntry = { readonly rule: InjectedTimeRule; readonly path: string }

export type InjectedTimeInput = {
  readonly sources: ReadonlyArray<InjectedTimeSource>
  readonly pending: ReadonlyArray<PendingEntry>
  /** The project's contexts, each a folder from its root. */
  readonly contexts: ReadonlyArray<string>
}

// Where each failure sends its reader: the clock's port, adapter and fake
const SEE_RULE = 'code-architecture, src/core/clock/ (port, adapter, fake)'

// A failure of this check before the characteristics its rule puts at risk are added
type Breach = RuleBreach<InjectedTimeRule>

// Whether a source is domain or slice code of a context, or core code beside the contexts: the
// clock's adapters, in core/clock/, and the tests read time as they need
const isCovered = (path: string, contexts: ReadonlyArray<string>): boolean => {
  if (path.endsWith('.test.ts')) return false
  const context = findContext(contexts, path)

  if (context !== undefined) return /^(?:domain|slices)\//.test(path.substring(context.length + 1))

  return getContextHomes(contexts).some(
    (home) => path.startsWith(`${home}/core/`) && !path.startsWith(`${home}/core/clock/`),
  )
}

// What a node does with time, as the problem says it; none for another node
const getTimeUse = (node: ts.Node, file: ts.SourceFile): string | undefined => {
  if (ts.isPropertyAccessExpression(node) && node.getText(file) === 'Temporal.Now')
    return 'reads the clock with Temporal.Now'

  if (ts.isIdentifier(node) && node.text === 'Date') return 'uses Date'

  if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
    const callee = node.expression.text

    if (callee === 'setTimeout' || callee === 'setInterval') return `starts a timer with ${callee}`
  }

  return undefined
}

// One breach per clock read or timer in core, domain or slice code
const getBreaches = (
  { path, text: source }: InjectedTimeSource,
  contexts: ReadonlyArray<string>,
): Array<Breach> => {
  if (!isCovered(path, contexts)) return []
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true)

  return collectNodes(file).flatMap((node) => {
    const use = getTimeUse(node, file)

    return use === undefined
      ? []
      : [
          {
            rule: 'maintainability/testability/injected-time/time-not-injected',
            path,
            problem: `it ${use} on line ${String(file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1)}: only an adapter of the clock or timer port reads time, so a test can set it`,
            fix: 'take the time from the clock port (now()), or the timer from its port, injected by the handler',
            see: SEE_RULE,
          },
        ]
  })
}

// A pending entry matches a failure by its rule and its path, never by the problem's text
const isListed = (breach: Breach, entry: PendingEntry): boolean =>
  entry.rule === breach.rule && entry.path === breach.path

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkInjectedTime = (input: InjectedTimeInput): CheckResult => {
  // A scan that reads no source file has missed the project rather than proven it clean
  if (input.sources.length === 0)
    return {
      failures: [
        createRuleFailure(INJECTED_TIME_CHARACTERISTICS_BY_RULE, {
          rule: 'maintainability/testability/injected-time/no-source-read',
          path: '.',
          problem: 'the check read no source file: an empty read is a broken read',
          see: 'fitness-functions reference, §6.2, silent passes on empty matches',
        }),
      ],
      notices: [],
    }
  const breaches = input.sources.flatMap((source) => getBreaches(source, input.contexts))
  const unlisted = breaches.filter(
    (breach) => !input.pending.some((entry) => isListed(breach, entry)),
  )
  const fixed = input.pending
    .filter((entry) => !breaches.some((breach) => isListed(breach, entry)))
    .map(({ path }): Breach => ({
      rule: 'maintainability/testability/injected-time/pending-entry-fixed',
      path,
      problem: 'it is listed as pending and no longer fails',
      fix: 'remove it from the pending list',
      see: 'rules/new-convention-ships-with-its-check.md',
    }))

  return {
    failures: [...unlisted, ...fixed].map((breach) =>
      createRuleFailure(INJECTED_TIME_CHARACTERISTICS_BY_RULE, breach),
    ),
    // A rule that read nothing leaves a notice, never a failure
    notices: input.sources.some(({ path }) => isCovered(path, input.contexts))
      ? []
      : [
          {
            rule: 'maintainability/testability/injected-time/time-not-injected',
            path: '.',
            message: 'the rule read nothing: no source is core, domain or slice code',
          },
        ],
  }
}
