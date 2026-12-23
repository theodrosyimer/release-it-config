/**
 * Error class names (prd.json fitness/maintainability/analysability/error-class-names): every
 * class that reaches BaseError is named for what it is, …Error, and …Exception for one that is or
 * reaches ApplicationException, so a reader tells an error class from any other by its name.
 */
import * as ts from 'typescript'

import type { AtRisk, CheckResult, RuleBreach } from '#/runner/check/check'
import { createRuleFailure } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const ERROR_CLASS_NAMES_RULES = [
  'maintainability/analysability/error-class-names/error-class-misnamed',
  'maintainability/analysability/error-class-names/pending-entry-fixed',
  'maintainability/analysability/error-class-names/no-source-read',
] as const

type ErrorClassNamesRule = (typeof ERROR_CLASS_NAMES_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (error-class-names.decisions.json, checklist-characteristic).
 */
export const ERROR_CLASS_NAMES_CHARACTERISTICS_BY_RULE = {
  'maintainability/analysability/error-class-names/error-class-misnamed': [
    'maintainability.analysability',
  ],
  'maintainability/analysability/error-class-names/pending-entry-fixed': [
    'maintainability.analysability',
  ],
  'maintainability/analysability/error-class-names/no-source-read': [
    'maintainability.analysability',
  ],
} as const satisfies Record<ErrorClassNamesRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const ERROR_CLASS_NAMES_INPUTS = [
  { input: 'the source files', emptyScenarios: ['A project with no source'] },
  { input: 'the pending list', emptyScenarios: ['Error classes named for errors'] },
] as const

/** A source file of the project, its path from the project's root. */
export type ErrorClassNamesSource = { readonly path: string; readonly text: string }

/** A failure a project lists until it is fixed: matched by its rule and its path, never its text. */
export type PendingEntry = { readonly rule: ErrorClassNamesRule; readonly path: string }

export type ErrorClassNamesInput = {
  readonly sources: ReadonlyArray<ErrorClassNamesSource>
  readonly pending: ReadonlyArray<PendingEntry>
}

// Where each failure sends its reader: the rule's owner
const SEE_RULE = 'the global CLAUDE.md, Error Architecture'

// The base every error class reaches, and the one class whose line is named …Exception
const BASE_ERROR = 'BaseError'
const APPLICATION_EXCEPTION = 'ApplicationException'

// A class a source declares: where, its name, the class it extends by name, and its line
type DeclaredClass = {
  readonly path: string
  readonly name: string
  readonly parent: string | undefined
  readonly line: number
}

// A failure of this check before the characteristics its rule puts at risk are added
type Breach = RuleBreach<ErrorClassNamesRule>

// The classes a source declares; a test declares the classes it needs, outside the rule
const getClasses = ({ path, text }: ErrorClassNamesSource): Array<DeclaredClass> => {
  if (path.endsWith('.test.ts')) return []
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true)

  return file.statements.filter(ts.isClassDeclaration).flatMap((statement) => {
    if (statement.name === undefined) return []
    const extended = statement.heritageClauses?.find(
      ({ token }) => token === ts.SyntaxKind.ExtendsKeyword,
    )?.types[0]?.expression

    return [
      {
        path,
        name: statement.name.text,
        parent: extended !== undefined && ts.isIdentifier(extended) ? extended.text : undefined,
        line: file.getLineAndCharacterOfPosition(statement.name.getStart(file)).line + 1,
      },
    ]
  })
}

// The classes a class extends, nearest first, up to BaseError; matched across files by name
const getChain = (
  parent: string | undefined,
  parents: ReadonlyMap<string, string | undefined>,
): Array<string> => {
  if (parent === undefined) return []

  if (parent === BASE_ERROR) return [BASE_ERROR]

  return [parent, ...getChain(parents.get(parent), parents)]
}

// One breach per class that reaches BaseError and is not named for what it is
const getBreach = (
  declared: DeclaredClass,
  parents: ReadonlyMap<string, string | undefined>,
): Array<Breach> => {
  const chain = getChain(declared.parent, parents)

  if (!chain.includes(BASE_ERROR)) return []
  const suffix =
    declared.name === APPLICATION_EXCEPTION || chain.includes(APPLICATION_EXCEPTION)
      ? 'Exception'
      : 'Error'

  if (declared.name.endsWith(suffix)) return []

  return [
    {
      rule: 'maintainability/analysability/error-class-names/error-class-misnamed',
      path: declared.path,
      problem: `the class ${declared.name}, line ${String(declared.line)}, reaches BaseError through ${chain.join(' → ')} and is not named …${suffix}: an error class is named for what it is`,
      fix: `rename it ${declared.name.replace(/(?:Error|Exception)$/, '')}${suffix}`,
      see: SEE_RULE,
    },
  ]
}

// A pending entry matches a failure by its rule and its path, never by the problem's text
const isListed = (breach: Breach, entry: PendingEntry): boolean =>
  breach.rule === entry.rule && breach.path === entry.path

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkErrorClassNames = (input: ErrorClassNamesInput): CheckResult => {
  // A scan that reads no source file has missed the project rather than proven it clean
  if (input.sources.length === 0)
    return {
      failures: [
        createRuleFailure(ERROR_CLASS_NAMES_CHARACTERISTICS_BY_RULE, {
          rule: 'maintainability/analysability/error-class-names/no-source-read',
          path: '.',
          problem: 'the check read no source file: an empty read is a broken read',
          see: 'fitness-functions reference, §6.2, silent passes on empty matches',
        }),
      ],
      notices: [],
    }
  const classes = input.sources.flatMap(getClasses)
  const parents = new Map(classes.map(({ name, parent }) => [name, parent]))

  const breaches = classes.flatMap((declared) => getBreach(declared, parents))
  const unlisted = breaches.filter(
    (breach) => !input.pending.some((entry) => isListed(breach, entry)),
  )
  const fixed = input.pending
    .filter((entry) => !breaches.some((breach) => isListed(breach, entry)))
    .map(({ path }): Breach => ({
      rule: 'maintainability/analysability/error-class-names/pending-entry-fixed',
      path,
      problem: 'it is listed as pending and no longer fails',
      fix: 'remove it from the pending list',
      see: 'rules/new-convention-ships-with-its-check.md',
    }))

  return {
    failures: [...unlisted, ...fixed].map((breach) =>
      createRuleFailure(ERROR_CLASS_NAMES_CHARACTERISTICS_BY_RULE, breach),
    ),
    // A rule that read nothing leaves a notice, never a failure
    notices: classes.some(({ parent }) => getChain(parent, parents).includes(BASE_ERROR))
      ? []
      : [
          {
            rule: 'maintainability/analysability/error-class-names/error-class-misnamed',
            path: '.',
            message: 'the rule read nothing: no class reaches BaseError',
          },
        ],
  }
}
