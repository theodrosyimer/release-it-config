import * as ts from 'typescript'

import type { AtRisk, CheckResult, Notice, RuleBreach } from '#/runner/check/check'
import { createRuleFailure } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const NAMING_RULES = [
  'maintainability/analysability/naming/function-of-the-form-xxx-of',
  'maintainability/analysability/naming/constant-not-in-upper-snake',
  'maintainability/analysability/naming/exported-object-not-in-pascal-case',
  'maintainability/analysability/naming/pending-entry-fixed',
  'maintainability/analysability/naming/no-source-read',
] as const

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (naming-rules.decisions.json, checklist-characteristic).
 */
export const NAMING_CHARACTERISTICS_BY_RULE = {
  'maintainability/analysability/naming/function-of-the-form-xxx-of': [
    'maintainability.analysability',
  ],
  'maintainability/analysability/naming/constant-not-in-upper-snake': [
    'maintainability.analysability',
  ],
  'maintainability/analysability/naming/exported-object-not-in-pascal-case': [
    'maintainability.analysability',
  ],
  'maintainability/analysability/naming/pending-entry-fixed': ['maintainability.analysability'],
  'maintainability/analysability/naming/no-source-read': ['maintainability.analysability'],
} as const satisfies Record<NamingRule, AtRisk>

type NamingRule = (typeof NAMING_RULES)[number]

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const NAMING_INPUTS = [
  { input: 'the source files', emptyScenarios: ['Workspace with no source file'] },
  { input: 'the pending list', emptyScenarios: ['Names that follow the rules'] },
] as const

export type NamingSource = { path: string; text: string }

/** A failure a project lists until it is fixed: matched by its rule and its path, never its text. */
export type PendingEntry = { readonly rule: NamingRule; readonly path: string }

export type NamingInput = {
  sources: ReadonlyArray<NamingSource>
  pending: ReadonlyArray<PendingEntry>
}

// The rule that reads a kind of declaration's name: whether a name follows it, the problem and the
// fix it gives a misnamed name on its line, and what it found none of when it read nothing
type NameRule = {
  readonly rule: NamingRule
  readonly follows: (name: string) => boolean
  readonly describe: (name: string, line: number) => string
  readonly fix: (name: string) => string
  readonly nothingRead: string
}

// A declaration's name, read by the rule its kind gives
type Reading = { identifier: ts.Identifier; nameRule: NameRule }

/** `Of` as a word of its own: after a lowercase letter or a digit, and not the start of a longer word. */
const OF_WORD = /[a-z0-9]Of(?![a-z])/

// Where each failure sends its reader: the note's section, or the file, that states the rule
const SEE_NAMING = 'rules/naming-conventions.md, "Universal"'

const SEE_PENDING = 'rules/new-convention-ships-with-its-check.md'

const SEE_EMPTY = 'fitness-functions reference, §6.2, silent passes on empty matches'

const PASCAL_CASE = /^[A-Z][A-Za-z0-9]*$/

// A word boundary inside a camelCase name: a lowercase letter or a digit, then an uppercase one
const CAMEL_BOUNDARY = /([a-z0-9])([A-Z])/g

// A name in UPPER_SNAKE: its camelCase words joined by underscores, in uppercase
const toUpperSnake = (name: string): string =>
  name.replaceAll(CAMEL_BOUNDARY, '$1_$2').toUpperCase()

// A name in PascalCase: its words, from UPPER_SNAKE or camelCase, each capitalised and joined
const toPascalCase = (name: string): string =>
  name
    .replaceAll(CAMEL_BOUNDARY, '$1_$2')
    .split('_')
    .filter((word) => word !== '')
    .map((word) => `${word.charAt(0).toUpperCase()}${word.substring(1).toLowerCase()}`)
    .join('')

// A function's new name depends on its intent, which no rule computes: the fix is the rule's words
const FUNCTION_RULE: NameRule = {
  rule: 'maintainability/analysability/naming/function-of-the-form-xxx-of',
  follows: (name) => !OF_WORD.test(name),
  nothingRead: 'no source declares a function',
  describe: (name, line) => `the function ${name}, line ${String(line)}, is of the form xxxOf`,
  fix: () =>
    'rename it led by a verb, never the form xxxOf, keeping every word that carries its intent (outcomeOf → getOutcome)',
}

const CONSTANT_RULE: NameRule = {
  rule: 'maintainability/analysability/naming/constant-not-in-upper-snake',
  follows: (name) => name === name.toUpperCase(),
  nothingRead: 'no source declares a true constant',
  describe: (name, line) =>
    `the true constant ${name}, line ${String(line)}, is not in UPPER_SNAKE`,
  fix: (name) => `rename it ${toUpperSnake(name)}`,
}

const EXPORTED_OBJECT_RULE: NameRule = {
  rule: 'maintainability/analysability/naming/exported-object-not-in-pascal-case',
  follows: (name) => PASCAL_CASE.test(name) || name === toUpperSnake(name),
  nothingRead: 'no source exports a constant object',
  describe: (name, line) =>
    `the exported constant object ${name}, line ${String(line)}, is in neither PascalCase nor UPPER_SNAKE`,
  fix: (name) =>
    `rename it ${toPascalCase(name)} when its members are read by name, ${toUpperSnake(name)} when it is a true constant`,
}

// A failure of this check before the characteristics its rule puts at risk are added
type Breach = RuleBreach<NamingRule>

const getChildNodes = (node: ts.Node): Array<ts.Node> => {
  const children: Array<ts.Node> = []

  ts.forEachChild(node, (child) => {
    children.push(child)
  })

  return children
}

const getFunctionName = (node: ts.Node): ts.Identifier | undefined => {
  if (ts.isFunctionDeclaration(node)) return node.name

  if (
    ts.isVariableDeclaration(node) &&
    ts.isIdentifier(node.name) &&
    node.initializer !== undefined &&
    ts.isArrowFunction(node.initializer)
  )
    return node.name

  if (ts.isMethodDeclaration(node) && ts.isIdentifier(node.name)) return node.name

  if (
    ts.isPropertySignature(node) &&
    node.type !== undefined &&
    ts.isFunctionTypeNode(node.type) &&
    ts.isIdentifier(node.name)
  )
    return node.name

  return undefined
}

const unwrapAssertions = (expression: ts.Expression): ts.Expression => {
  const unsatisfied = ts.isSatisfiesExpression(expression) ? expression.expression : expression

  return ts.isAsExpression(unsatisfied) ? unsatisfied.expression : unsatisfied
}

const FIXED_COLLECTIONS = ['Set', 'Map']

const FIXED_CALLEES = ['Object.freeze', 'Object.fromEntries']

/** Whether the value is fixed when it is written: a literal, or a collection built only from literals. */
const isFixedValue = (expression: ts.Expression): boolean => {
  const value = unwrapAssertions(expression)

  return (
    (ts.isObjectLiteralExpression(value) &&
      value.properties.every(
        (property) => ts.isPropertyAssignment(property) && isFixedValue(property.initializer),
      )) ||
    ts.isStringLiteral(value) ||
    ts.isNumericLiteral(value) ||
    ts.isRegularExpressionLiteral(value) ||
    (ts.isTemplateExpression(value) &&
      value.templateSpans.every((span) => isFixedValue(span.expression))) ||
    (ts.isArrayLiteralExpression(value) && value.elements.every(isFixedValue)) ||
    (ts.isNewExpression(value) &&
      FIXED_COLLECTIONS.includes(value.expression.getText()) &&
      (value.arguments ?? []).every(isFixedValue)) ||
    (ts.isCallExpression(value) &&
      FIXED_CALLEES.includes(value.expression.getText()) &&
      value.arguments.every(isFixedValue))
  )
}

// The rules of the names, in the order the notices give them
const NAME_RULES = [FUNCTION_RULE, CONSTANT_RULE, EXPORTED_OBJECT_RULE]

// A module's true constant, read by the exported-object rule when it is an exported object literal,
// by the constant rule otherwise; none for any other node
const getConstantReading = (node: ts.Node): Reading | undefined => {
  if (
    !ts.isVariableDeclaration(node) ||
    !ts.isSourceFile(node.parent.parent.parent) ||
    (node.parent.flags & ts.NodeFlags.Const) === 0 ||
    !ts.isIdentifier(node.name) ||
    node.initializer === undefined ||
    !isFixedValue(node.initializer)
  )
    return undefined
  const exported = (ts.getCombinedModifierFlags(node) & ts.ModifierFlags.Export) !== 0

  if (exported && ts.isObjectLiteralExpression(unwrapAssertions(node.initializer)))
    return { identifier: node.name, nameRule: EXPORTED_OBJECT_RULE }

  return { identifier: node.name, nameRule: CONSTANT_RULE }
}

// Every name a node and its descendants declare, each with the rule that reads it
const getReadings = (node: ts.Node): Array<Reading> => {
  const functionName = getFunctionName(node)
  const constantReading = getConstantReading(node)

  return [
    ...(functionName !== undefined ? [{ identifier: functionName, nameRule: FUNCTION_RULE }] : []),
    ...(constantReading !== undefined ? [constantReading] : []),
    ...getChildNodes(node).flatMap(getReadings),
  ]
}

// A source file's readings, and one breach per misnamed declaration, with its line
const readSource = (
  source: NamingSource,
): { readings: Array<Reading>; misnamed: Array<Breach> } => {
  const file = ts.createSourceFile(source.path, source.text, ts.ScriptTarget.Latest, true)
  const readings = getReadings(file)

  return {
    readings,
    misnamed: readings
      .filter(({ identifier, nameRule }) => !nameRule.follows(identifier.text))
      .map(({ identifier, nameRule }) => ({
        rule: nameRule.rule,
        path: source.path,
        problem: nameRule.describe(
          identifier.text,
          file.getLineAndCharacterOfPosition(identifier.getStart(file)).line + 1,
        ),
        fix: nameRule.fix(identifier.text),
        see: SEE_NAMING,
      })),
  }
}

// A pending entry matches a failure by its rule and its path, never by the problem's text
const isListed = (breach: Breach, entry: PendingEntry): boolean =>
  breach.rule === entry.rule && breach.path === entry.path

/**
 * The naming check.
 *
 * @param input - The project's source files and its pending list.
 * @returns One failure per misnamed declaration and per pending entry that no longer fails, each its
 *   characteristic, rule, path, problem, fix when one is known, and where to look; none when every
 *   name follows the rules but the listed ones. And one notice per rule that read no name, none
 *   beside the empty read of no source file.
 */
export const checkNaming = (input: NamingInput): CheckResult => {
  // A scan that reads no source file has missed the project rather than proven it clean
  if (input.sources.length === 0)
    return {
      failures: [
        createRuleFailure(NAMING_CHARACTERISTICS_BY_RULE, {
          rule: 'maintainability/analysability/naming/no-source-read',
          path: '.',
          problem: 'the check read no source file: an empty read is a broken read',
          see: SEE_EMPTY,
        }),
      ],
      notices: [],
    }
  const reads = input.sources.map(readSource)
  const found = reads.flatMap(({ misnamed }) => misnamed)
  const unlisted = found.filter((breach) => !input.pending.some((entry) => isListed(breach, entry)))
  const fixed = input.pending
    .filter((entry) => !found.some((breach) => isListed(breach, entry)))
    .map(({ path }): Breach => ({
      rule: 'maintainability/analysability/naming/pending-entry-fixed',
      path,
      problem: 'it is listed as pending and no longer fails',
      fix: 'remove it from the pending list',
      see: SEE_PENDING,
    }))
  // A rule that read no name leaves a notice, never a failure
  const notices: Array<Notice> = NAME_RULES.filter(
    (nameRule) =>
      !reads.some(({ readings }) => readings.some((reading) => reading.nameRule === nameRule)),
  ).map(({ rule, nothingRead }) => ({
    rule,
    path: '.',
    message: `the rule read nothing: ${nothingRead}`,
  }))

  return {
    failures: [...unlisted, ...fixed].map((breach) =>
      createRuleFailure(NAMING_CHARACTERISTICS_BY_RULE, breach),
    ),
    notices,
  }
}
