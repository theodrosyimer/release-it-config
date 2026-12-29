/**
 * Property time limit (prd.json fitness/delivery/verification/property-time-limit): every
 * interruptAfterTimeLimit a property test sets is below the timeout Vitest gives its test, so
 * fast-check stops a slow property before Vitest kills the test mid-run.
 */
import { dirname } from 'node:path'

import * as ts from 'typescript'

import { collectNodes } from '#/helpers/collect-nodes/collect-nodes'
import {
  getFastCheckExportNames,
  getFastCheckNames,
} from '#/helpers/fast-check-names/fast-check-names'
import { isInScope } from '#/helpers/is-in-scope/is-in-scope'
import type { VitestProject } from '#/helpers/read-vitest-projects/read-vitest-projects'
import {
  findOptions,
  getOptionValue,
  resolveConstant,
} from '#/helpers/resolve-constant/resolve-constant'
import type { AtRisk, CheckResult, RuleBreach } from '#/runner/check/check'
import { createRuleFailure } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const PROPERTY_TIME_LIMIT_RULES = [
  'delivery/verification/property-time-limit/time-limit-not-below-timeout',
  'delivery/verification/property-time-limit/pending-entry-fixed',
  'delivery/verification/property-time-limit/no-source-read',
] as const

type PropertyTimeLimitRule = (typeof PROPERTY_TIME_LIMIT_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (property-time-limit.decisions.json, checklist-characteristic).
 */
export const PROPERTY_TIME_LIMIT_CHARACTERISTICS_BY_RULE = {
  'delivery/verification/property-time-limit/time-limit-not-below-timeout': [
    'delivery.verification',
  ],
  'delivery/verification/property-time-limit/pending-entry-fixed': ['delivery.verification'],
  'delivery/verification/property-time-limit/no-source-read': ['delivery.verification'],
} as const satisfies Record<PropertyTimeLimitRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const PROPERTY_TIME_LIMIT_INPUTS = [
  { input: 'the source files', emptyScenarios: ['A project with no source'] },
  { input: 'the pending list', emptyScenarios: ['Time limits below their timeout'] },
  { input: 'the Vitest projects', emptyScenarios: ['A project that installs no Vitest'] },
] as const

/** A source file of the project, its path from the project's root. */
export type PropertyTimeLimitSource = { readonly path: string; readonly text: string }

/** A failure a project lists until it is fixed: matched by its rule and its path, never its text. */
export type PendingEntry = { readonly rule: PropertyTimeLimitRule; readonly path: string }

export type PropertyTimeLimitInput = {
  readonly sources: ReadonlyArray<PropertyTimeLimitSource>
  readonly pending: ReadonlyArray<PendingEntry>
  /** The projects the project's own Vitest resolves. */
  readonly projects: ReadonlyArray<VitestProject>
  /** The configurations Vitest cannot load, each from the root. */
  readonly unloaded: ReadonlyArray<string>
  /** A scoped run's folders: only the configurations under them are checked. */
  readonly scope?: ReadonlyArray<string>
}

// Where each failure sends its reader: the note's wiring and the claim it rests on
const SEE_RULE = 'Property-Based Testing in TypeScript, §6.1, Suggested Vitest wiring'

// The timeout Vitest gives a test when nothing sets another
const DEFAULT_TIMEOUT = 5000

// The calls that declare a test, which hold the test's own timeout: their last argument, or the
// timeout of the options they take second
const TEST_CALLS = new Set(['it', 'test'])

// A failure of this check before the characteristics its rule puts at risk are added
type Breach = RuleBreach<PropertyTimeLimitRule>

// A parsed source, its path kept
type ParsedSource = { readonly path: string; readonly file: ts.SourceFile }

// The number a node stands for, a constant's included
const readNumber = (node: ts.Node): number | undefined => {
  const value = resolveConstant(node)

  return ts.isNumericLiteral(value) ? Number(value.text) : undefined
}

// fast-check's name for the limit: an option in version 4, a plugin in version 5
const TIME_LIMIT = 'interruptAfterTimeLimit'

// Whether a node is version 4's option, `interruptAfterTimeLimit: 3_000` or the name alone
const isTimeLimitOption = (node: ts.Node): boolean =>
  (ts.isPropertyAssignment(node) || ts.isShorthandPropertyAssignment(node)) &&
  ts.isIdentifier(node.name) &&
  node.name.text === TIME_LIMIT

// The limits given to version 5's plugin in a file, by the call that holds each:
// `fc.interruptAfterTimeLimit(3_000)`, or the plugin imported by name
const createPluginLimitReader = (file: ts.SourceFile) => {
  const fastCheckNames = getFastCheckNames(file)
  const pluginNames = getFastCheckExportNames(file, TIME_LIMIT)

  return (node: ts.Node): ts.Node | undefined => {
    if (!ts.isCallExpression(node)) return undefined
    const { expression } = node
    const isPlugin = ts.isPropertyAccessExpression(expression)
      ? expression.name.text === TIME_LIMIT &&
        fastCheckNames.includes(expression.expression.getText(file))
      : pluginNames.includes(expression.getText(file))

    return isPlugin ? node.arguments[0] : undefined
  }
}

// The numbers a file gives fast-check's time limit, each with its node, in the file's order
const getTimeLimits = (
  file: ts.SourceFile,
): Array<{ readonly node: ts.Node; readonly value: number }> => {
  const getPluginLimit = createPluginLimitReader(file)

  return collectNodes(file).flatMap((node) => {
    const limit = isTimeLimitOption(node) ? getOptionValue(node) : getPluginLimit(node)
    const value = limit === undefined ? undefined : readNumber(limit)

    return value === undefined ? [] : [{ node, value }]
  })
}

// A source parsed with the TypeScript parser
const parse = ({ path, text }: PropertyTimeLimitSource): ParsedSource => ({
  path,
  file: ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true),
})

// The time limits a file sets, each with its node, its value and its line
const getLimits = ({ file }: ParsedSource) =>
  getTimeLimits(file).map(({ node, value }) => ({
    node,
    value,
    line: file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1,
  }))

// The timeout of the test a node sits in, the one its it(…) or test(…) sets, if any
const getOwnTimeout = (node: ts.Node, file: ts.SourceFile): number | undefined => {
  if (ts.isSourceFile(node)) return undefined
  const timeout =
    ts.isCallExpression(node) && TEST_CALLS.has(node.expression.getText(file))
      ? node.arguments
          .flatMap((argument) => [
            argument,
            ...findOptions(argument, 'timeout').map((option) => getOptionValue(option)),
          ])
          .map(readNumber)
          .find((value) => value !== undefined)
      : undefined

  return timeout ?? getOwnTimeout(node.parent, file)
}

// The timeout of the projects that run a file, the lowest when several do: the shorter one kills it
const getProjectTimeout = (path: string, projects: ReadonlyArray<VitestProject>): number => {
  const timeouts = projects
    .filter(
      ({ testFiles, setupFiles }) =>
        testFiles.includes(path) || setupFiles.some((setup) => setup.path === path),
    )
    .map(({ testTimeout }) => testTimeout)

  return timeouts.length === 0 ? DEFAULT_TIMEOUT : Math.min(...timeouts)
}

// One breach per time limit not below the timeout of the test it runs in
const getBreaches = (
  { path, file }: ParsedSource,
  projects: ReadonlyArray<VitestProject>,
): Array<Breach> =>
  getLimits({ path, file }).flatMap(({ node, value, line }) => {
    const timeout = getOwnTimeout(node, file) ?? getProjectTimeout(path, projects)

    if (value < timeout) return []

    return [
      {
        rule: 'delivery/verification/property-time-limit/time-limit-not-below-timeout',
        path,
        problem: `its interruptAfterTimeLimit, ${String(value)} ms on line ${String(line)}, is not below the test's timeout, ${String(timeout)} ms: Vitest kills the test first, so the limit never fires`,
        fix: `set interruptAfterTimeLimit below ${String(timeout)} ms, or raise the test's own timeout above it`,
        see: SEE_RULE,
      },
    ]
  })

// The limit a project's setup files leave when it comes from a file outside the sources, an installed
// package's: the last one that sets a limit gives it
const getInstalledLimit = (
  { setupFiles }: VitestProject,
  sources: ReadonlyArray<ParsedSource>,
): { readonly path: string; readonly value: number; readonly line: number } | undefined => {
  const limit = setupFiles
    .map(parse)
    .flatMap((setup) =>
      getLimits(setup).map(({ value, line }) => ({ path: setup.path, value, line })),
    )
    .at(-1)

  return sources.some(({ path }) => path === limit?.path) ? undefined : limit
}

// The breach of a configuration whose timeout is not above the limit an installed setup file sets
const getInstalledBreaches = (
  project: VitestProject,
  sources: ReadonlyArray<ParsedSource>,
): Array<Breach> => {
  const limit = getInstalledLimit(project, sources)

  if (limit === undefined || limit.value < project.testTimeout) return []

  return [
    {
      rule: 'delivery/verification/property-time-limit/time-limit-not-below-timeout',
      path: project.configuration,
      problem: `it runs the setup file ${limit.path}, whose interruptAfterTimeLimit, ${String(limit.value)} ms on line ${String(limit.line)}, is not below its testTimeout, ${String(project.testTimeout)} ms: Vitest kills the test first, so the limit never fires`,
      fix: `raise its testTimeout above ${String(limit.value)} ms, or add a setup file that sets a lower interruptAfterTimeLimit`,
      see: SEE_RULE,
    },
  ]
}

// A pending entry matches a failure by its rule and its path, never by the problem's text
const isListed = (breach: Breach, entry: PendingEntry): boolean =>
  breach.rule === entry.rule && breach.path === entry.path

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkPropertyTimeLimit = (input: PropertyTimeLimitInput): CheckResult => {
  // A scan that reads no source file has missed the project rather than proven it clean
  if (input.sources.length === 0)
    return {
      failures: [
        createRuleFailure(PROPERTY_TIME_LIMIT_CHARACTERISTICS_BY_RULE, {
          rule: 'delivery/verification/property-time-limit/no-source-read',
          path: '.',
          problem: 'the check read no source file: an empty read is a broken read',
          see: 'fitness-functions reference, §6.2, silent passes on empty matches',
        }),
      ],
      notices: [],
    }
  // Nothing says which timeout runs a file under a configuration Vitest cannot load
  const unread = input.unloaded.map((configuration) => dirname(configuration))
  const isRead = ({ path }: { readonly path: string }): boolean => !isInScope(unread, path)
  const sources = input.sources.filter(isRead).map(parse)

  const breaches = [
    ...sources.flatMap((source) => getBreaches(source, input.projects)),
    ...input.projects
      .filter(({ configuration }) => isInScope(input.scope, configuration))
      .flatMap((project) => getInstalledBreaches(project, sources)),
  ]
  const unlisted = breaches.filter(
    (breach) => !input.pending.some((entry) => isListed(breach, entry)),
  )
  // Nor that an entry under it is fixed: the rule did not run there
  const fixed = input.pending
    .filter((entry) => isRead(entry) && !breaches.some((breach) => isListed(breach, entry)))
    .map(({ path }): Breach => ({
      rule: 'delivery/verification/property-time-limit/pending-entry-fixed',
      path,
      problem: 'it is listed as pending and no longer fails',
      fix: 'remove it from the pending list',
      see: 'rules/new-convention-ships-with-its-check.md',
    }))

  return {
    failures: [...unlisted, ...fixed].map((breach) =>
      createRuleFailure(PROPERTY_TIME_LIMIT_CHARACTERISTICS_BY_RULE, breach),
    ),
    // A rule that read nothing leaves a notice, never a failure
    notices: [
      ...input.unloaded.map((path) => ({
        rule: 'delivery/verification/property-time-limit/time-limit-not-below-timeout',
        path,
        message: `the rule did not run: ${path}, Vitest cannot load it`,
      })),
      ...(input.unloaded.length > 0 ||
      [...sources, ...input.projects.flatMap(({ setupFiles }) => setupFiles.map(parse))].some(
        (source) => getLimits(source).length > 0,
      )
        ? []
        : [
            {
              rule: 'delivery/verification/property-time-limit/time-limit-not-below-timeout',
              path: '.',
              message: 'the rule read nothing: no source sets interruptAfterTimeLimit',
            },
          ]),
    ],
  }
}
