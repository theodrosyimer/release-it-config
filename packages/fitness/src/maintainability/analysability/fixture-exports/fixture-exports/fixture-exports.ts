/**
 * Fixture exports (prd.json fitness/maintainability/analysability/fixture-exports): A *.fixture.ts file exports only create{Type}Fixture functions, so a test's data always comes from a named factory and never from a floating constant.
 */
import * as ts from 'typescript'

import type { AtRisk, CheckResult, RuleBreach } from '#/runner/check/check'
import { createRuleFailure } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const FIXTURE_EXPORTS_RULES = [
  'maintainability/analysability/fixture-exports/export-not-a-factory',
  'maintainability/analysability/fixture-exports/pending-entry-fixed',
  'maintainability/analysability/fixture-exports/no-source-read',
] as const

type FixtureExportsRule = (typeof FIXTURE_EXPORTS_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (fixture-exports.decisions.json, checklist-characteristic).
 */
export const FIXTURE_EXPORTS_CHARACTERISTICS_BY_RULE = {
  'maintainability/analysability/fixture-exports/export-not-a-factory': [
    'maintainability.analysability',
  ],
  'maintainability/analysability/fixture-exports/pending-entry-fixed': [
    'maintainability.analysability',
  ],
  'maintainability/analysability/fixture-exports/no-source-read': ['maintainability.analysability'],
} as const satisfies Record<FixtureExportsRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const FIXTURE_EXPORTS_INPUTS = [
  { input: 'the source files', emptyScenarios: ['A project with no source'] },
  { input: 'the pending list', emptyScenarios: ['Fixture files that export only factories'] },
] as const

/** A source file of the project, its path from the project's root. */
export type FixtureExportsSource = { readonly path: string; readonly text: string }

/** A failure a project lists until it is fixed: matched by its rule and its path, never its text. */
export type PendingEntry = { readonly rule: FixtureExportsRule; readonly path: string }

export type FixtureExportsInput = {
  readonly sources: ReadonlyArray<FixtureExportsSource>
  readonly pending: ReadonlyArray<PendingEntry>
}

// Where each failure sends its reader: the rule that names fixtures
const SEE_RULE = 'rules/naming-conventions.md, Fixtures'

// A fixture file's suffix
const FIXTURE_SUFFIX = '.fixture.ts'

// A fixture factory's name: create{Type}Fixture
const FACTORY_NAME = /^create[A-Z]\w*Fixture$/

// A failure of this check before the characteristics its rule puts at risk are added
type Breach = RuleBreach<FixtureExportsRule>

// Whether a statement is exported
const isExported = (statement: ts.Statement): boolean =>
  ts.canHaveModifiers(statement) &&
  (ts.getModifiers(statement) ?? []).some(({ kind }) => kind === ts.SyntaxKind.ExportKeyword)

// The values a statement exports, each with its name node: a constant's or a function's
const getExportedValues = (statement: ts.Statement): Array<ts.Identifier> => {
  if (!isExported(statement)) return []

  if (ts.isFunctionDeclaration(statement) && statement.name !== undefined) return [statement.name]

  return ts.isVariableStatement(statement)
    ? statement.declarationList.declarations
        .map(({ name }) => name)
        .filter((name): name is ts.Identifier => ts.isIdentifier(name))
    : []
}

// One breach per value a fixture file exports that is no create{Type}Fixture
const getBreaches = ({ path, text }: FixtureExportsSource): Array<Breach> => {
  if (!path.endsWith(FIXTURE_SUFFIX)) return []
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true)

  return file.statements
    .flatMap(getExportedValues)
    .filter(({ text: name }) => !FACTORY_NAME.test(name))
    .map((name) => ({
      rule: 'maintainability/analysability/fixture-exports/export-not-a-factory',
      path,
      problem: `it exports ${name.text}, line ${String(file.getLineAndCharacterOfPosition(name.getStart(file)).line + 1)}, which is no create{Type}Fixture function: a test takes its data from a named factory`,
      fix: 'rename the factory create{Type}Fixture, {Type} the full name of what it builds, or move the constant into the factory that uses it',
      see: SEE_RULE,
    }))
}

// A pending entry matches a failure by its rule and its path, never by the problem's text
const isListed = (breach: Breach, entry: PendingEntry): boolean =>
  breach.rule === entry.rule && breach.path === entry.path

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkFixtureExports = (input: FixtureExportsInput): CheckResult => {
  // A scan that reads no source file has missed the project rather than proven it clean
  if (input.sources.length === 0)
    return {
      failures: [
        createRuleFailure(FIXTURE_EXPORTS_CHARACTERISTICS_BY_RULE, {
          rule: 'maintainability/analysability/fixture-exports/no-source-read',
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
      rule: 'maintainability/analysability/fixture-exports/pending-entry-fixed',
      path,
      problem: 'it is listed as pending and no longer fails',
      fix: 'remove it from the pending list',
      see: 'rules/new-convention-ships-with-its-check.md',
    }))

  return {
    failures: [...unlisted, ...fixed].map((breach) =>
      createRuleFailure(FIXTURE_EXPORTS_CHARACTERISTICS_BY_RULE, breach),
    ),
    // A rule that read nothing leaves a notice, never a failure
    notices: input.sources.some(({ path }) => path.endsWith(FIXTURE_SUFFIX))
      ? []
      : [
          {
            rule: 'maintainability/analysability/fixture-exports/export-not-a-factory',
            path: '.',
            message: 'the rule read nothing: no source is a fixture file',
          },
        ],
  }
}
