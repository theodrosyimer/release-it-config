/**
 * Test data (prd.json fitness/delivery/verification/test-data): A test gives the code under test data a create…Fixture() built, never an object written in its place: a fixture is the one contract of a type's data.
 */
import * as ts from 'typescript'
import { z } from 'zod'

import { collectNodes } from '#/helpers/collect-nodes/collect-nodes'
import { isTestCode } from '#/helpers/is-test-code/is-test-code'
import { judgeFiles } from '#/helpers/judge-files/judge-files'
import type { JudgedFile, JudgedInput, Judgement } from '#/helpers/judge-files/judge-files'
import { listBindings } from '#/helpers/list-bindings/list-bindings'
import { getLine, parseSource } from '#/helpers/parse-source/parse-source'
import type { ParsedSource } from '#/helpers/parse-source/parse-source'
import { resolveConstant } from '#/helpers/resolve-constant/resolve-constant'
import type { AtRisk, CheckResult, PackageManifest } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const TEST_DATA_RULES = [
  'delivery/verification/test-data/literal-given',
  'delivery/verification/test-data/pending-entry-fixed',
  'delivery/verification/test-data/no-source-read',
] as const

type TestDataRule = (typeof TEST_DATA_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (test-data.decisions.json, checklist-characteristic).
 */
export const TEST_DATA_CHARACTERISTICS_BY_RULE = {
  'delivery/verification/test-data/literal-given': [
    'delivery.verification',
    'maintainability.analysability',
  ],
  'delivery/verification/test-data/pending-entry-fixed': ['delivery.verification'],
  'delivery/verification/test-data/no-source-read': ['delivery.verification'],
} as const satisfies Record<TestDataRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const TEST_DATA_INPUTS = [
  { input: 'the files it judges', emptyScenarios: ['A project with no source'] },
  { input: 'the pending list', emptyScenarios: ['Correct code'] },
] as const

export interface TestDataInput extends JudgedInput<TestDataRule> {
  /** The project's packages, each its folder and its package.json. */
  readonly packages: ReadonlyArray<PackageManifest>
}

// Where each failure sends its reader: the note's section that states the rule
const SEE_RULE = 'the global CLAUDE.md, Testing ("Fixtures are contracts … no floating literals")'

// What each rule that read nothing leaves in its notice
const NOTHING_READ = { 'literal-given': 'no source is a test' } as const

type ContentRule = keyof typeof NOTHING_READ

const TEST = /\.test\.tsx?$/

const manifestSchema = z.object({ name: z.string().optional() })

// Whether a module is code of the project under test: its own path or a package of the workspace,
// never a fixture, a fake or a driver
const isUnderTest = (module: string, names: ReadonlyArray<string>): boolean =>
  (/^(?:\.|[#@]\/)/.test(module) || names.some((name) => module.startsWith(`${name}/`))) &&
  !isTestCode(`${module.replace(/\.[cm]?[jt]sx?$/, '')}.ts`)

const LITERAL_KINDS = [
  ts.SyntaxKind.TrueKeyword,
  ts.SyntaxKind.FalseKeyword,
  ts.SyntaxKind.NullKeyword,
]

// Whether a value is data written in the test: a text, a number, a boolean or a null, or a list or an
// object that holds one; a name, a call or a function is none
const holdsData = (node: ts.Node): boolean => {
  if (ts.isArrayLiteralExpression(node)) return node.elements.some(holdsData)

  if (ts.isObjectLiteralExpression(node))
    return node.properties.some(
      (property) => ts.isPropertyAssignment(property) && holdsData(property.initializer),
    )

  return (
    ts.isStringLiteralLike(node) ||
    ts.isTemplateExpression(node) ||
    ts.isNumericLiteral(node) ||
    ts.isBigIntLiteral(node) ||
    ts.isPrefixUnaryExpression(node) ||
    LITERAL_KINDS.includes(node.kind)
  )
}

// The calls of the code under test in a test file: a function it imports, or a method of an instance
// it builds from an imported class
const getCalls = ({ file }: ParsedSource, names: ReadonlyArray<string>) => {
  const imported = listBindings(file)
    .filter(({ module }) => isUnderTest(module, names))
    .map(({ local }) => local)

  const isInstance = (node: ts.Expression): boolean => {
    const built = ts.isIdentifier(node) ? resolveConstant(node) : node

    return ts.isNewExpression(built) && imported.includes(built.expression.getText())
  }

  return collectNodes(file)
    .filter(ts.isCallExpression)
    .filter(({ expression }) =>
      ts.isPropertyAccessExpression(expression)
        ? isInstance(expression.expression)
        : imported.includes(expression.getText()),
    )
}

const judge = (
  sources: ReadonlyArray<JudgedFile>,
  { packages }: TestDataInput,
): Judgement<ContentRule> => {
  const names = packages.flatMap(({ manifest }) => manifestSchema.parse(manifest).name ?? [])
  const tests = sources.filter(({ path }) => TEST.test(path)).map(parseSource)

  return {
    breaches: tests.flatMap((source) =>
      getCalls(source, names).flatMap((call) =>
        call.arguments
          .filter((argument) => {
            const value = resolveConstant(argument)

            return ts.isObjectLiteralExpression(value) && holdsData(value)
          })
          .map((argument) => ({
            rule: 'literal-given',
            path: source.path,
            problem: `line ${String(getLine(source.file, argument))} gives ${call.expression.getText()} an object written in the test: when its type changes, each such object is found and changed by hand`,
            fix: "build it with the type's create…Fixture(), its overrides saying what the test is about",
            see: SEE_RULE,
          })),
      ),
    ),
    unread: tests.length > 0 ? [] : ['literal-given'],
  }
}

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkTestData = (input: TestDataInput): CheckResult =>
  judgeFiles(
    {
      name: 'delivery/verification/test-data',
      characteristicsByRule: TEST_DATA_CHARACTERISTICS_BY_RULE,
      nothingRead: NOTHING_READ,
      empty: {
        rule: 'no-source-read',
        problem: 'the check read no source file: an empty read is a broken read',
      },
    },
    input,
    judge,
  )
